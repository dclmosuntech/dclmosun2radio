package org.dclmosun2.app.media

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingDeque
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Low-latency Media3 DataSource for /ws-live WebSocket MP3 streams.
 * Silently reconnects across Wi-Fi/cellular handoffs without interrupting
 * ExoPlayer's active decode buffer and caps drift at MP3 frame boundaries.
 */
@OptIn(UnstableApi::class)
class LiveWebSocketDataSource(
    private val okHttpClient: OkHttpClient
) : BaseDataSource(/* isNetwork = */ true) {

    class Factory(private val okHttpClient: OkHttpClient) : DataSource.Factory {
        override fun createDataSource(): DataSource = LiveWebSocketDataSource(okHttpClient)
    }

    companion object {
        private const val AUDIO_CONNECT_TIMEOUT_MS = 5000L
        private const val VIDEO_CONNECT_TIMEOUT_MS = 9000L
        private const val AUDIO_SILENCE_FAILOVER_MS = 12000L
        private const val VIDEO_SILENCE_FAILOVER_MS = 16000L
        private const val SILENT_CYCLE_MS = 5000L
        private const val AUDIO_MAX_QUEUE_BYTES = 44000 // ~7.3s @ 48kbps
        private const val AUDIO_TRIM_TARGET_BYTES = 14000 // ~2.3s @ 48kbps
        private const val VIDEO_MAX_QUEUE_BYTES = 1_572_864 // ~1.5MB fMP4 cushion
        private const val VIDEO_TRIM_TARGET_BYTES = 524_288 // ~512KB
    }

    private val chunks = LinkedBlockingDeque<ByteArray>()
    private val queuedBytes = AtomicInteger(0)
    private val closed = AtomicBoolean(false)
    private val reconnectPending = AtomicBoolean(false)
    private val waitLock = Object()

    private var dataSpecUri: Uri? = null
    private var currentChunk: ByteArray? = null
    private var currentOffset = 0
    private var transferActive = false
    private var isVideoStream = false

    @Volatile private var activeWs: WebSocket? = null
    @Volatile private var hasReceivedAudio = false
    @Volatile private var hasStartedReading = false
    @Volatile private var remoteEnded = false
    @Volatile private var initialFailureReason: String? = null
    @Volatile private var lastAudioAtMs = 0L
    @Volatile private var reconnectAttempt = 0
    @Volatile private var videoSessionId: String = ""

    private var scheduler: ScheduledExecutorService? = null

    private fun wakeWaiters() {
        synchronized(waitLock) {
            waitLock.notifyAll()
        }
    }

    private fun buildConnectUrl(isReconnect: Boolean): String {
        val base = dataSpecUri?.toString() ?: return ""
        if (!isReconnect || !isVideoStream || videoSessionId.isBlank()) return base
        val sep = if (base.contains('?')) '&' else '?'
        return "${base}${sep}resumeSession=${Uri.encode(videoSessionId)}"
    }

    private fun openSocket(isReconnect: Boolean = false) {
        if (closed.get()) return
        val uriStr = buildConnectUrl(isReconnect)
        if (uriStr.isBlank()) return
        val req = Request.Builder().url(uriStr).build()
        var thisWs: WebSocket? = null
        thisWs = okHttpClient.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                if (closed.get() || activeWs !== webSocket) return
                if (isVideoStream) {
                    runCatching {
                        val obj = org.json.JSONObject(text)
                        val sid = obj.optString("sessionId")
                        if (sid.isNotBlank()) videoSessionId = sid
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (closed.get() || activeWs !== webSocket) return
                val arr = bytes.toByteArray()
                if (arr.isEmpty()) return

                lastAudioAtMs = System.currentTimeMillis()
                reconnectAttempt = 0
                reconnectPending.set(false)
                val firstFrame = !hasReceivedAudio
                hasReceivedAudio = true

                chunks.offerLast(arr)
                queuedBytes.addAndGet(arr.size)

                val maxQ = if (isVideoStream) VIDEO_MAX_QUEUE_BYTES else AUDIO_MAX_QUEUE_BYTES
                val trimTarget = if (isVideoStream) VIDEO_TRIM_TARGET_BYTES else AUDIO_TRIM_TARGET_BYTES
                // Never evict unconsumed init header on first video chunk before extractor reads it
                if ((!isVideoStream || hasStartedReading) && queuedBytes.get() > maxQ && chunks.size > 1) {
                    while (queuedBytes.get() > trimTarget && chunks.size > 1) {
                        val dropped = chunks.pollFirst() ?: break
                        queuedBytes.addAndGet(-dropped.size)
                    }
                }

                if (firstFrame) {
                    wakeWaiters()
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(code, reason)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (closed.get() || activeWs !== webSocket) return
                activeWs = null
                if (!hasReceivedAudio) {
                    initialFailureReason = reason.ifBlank { "WebSocket closed ($code)" }
                    wakeWaiters()
                    return
                }
                if (code == 1000 || code == 1001) {
                    remoteEnded = true
                    wakeWaiters()
                    return
                }
                scheduleSilentReconnect()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (closed.get() || activeWs !== webSocket) return
                activeWs = null
                if (!hasReceivedAudio) {
                    initialFailureReason = t.message ?: "WebSocket failure"
                    wakeWaiters()
                    return
                }
                scheduleSilentReconnect()
            }
        })
        activeWs = thisWs
    }

    private fun scheduleSilentReconnect() {
        if (closed.get() || remoteEnded || !reconnectPending.compareAndSet(false, true)) return
        val delayMs = when (reconnectAttempt) {
            0 -> 350L
            1 -> 850L
            else -> 1500L
        }
        reconnectAttempt = (reconnectAttempt + 1).coerceAtMost(8)
        val exec = scheduler ?: return
        runCatching {
            exec.schedule({
                reconnectPending.set(false)
                if (!closed.get() && !remoteEnded) {
                    openSocket(isReconnect = hasStartedReading)
                }
            }, delayMs, TimeUnit.MILLISECONDS)
        }.onFailure {
            reconnectPending.set(false)
        }
    }

    override fun open(dataSpec: DataSpec): Long {
        closed.set(false)
        remoteEnded = false
        hasReceivedAudio = false
        hasStartedReading = false
        videoSessionId = ""
        initialFailureReason = null
        currentChunk = null
        currentOffset = 0
        queuedBytes.set(0)
        chunks.clear()
        dataSpecUri = dataSpec.uri
        isVideoStream = (dataSpecUri?.toString() ?: "").contains("ws-video-live", ignoreCase = true)
        lastAudioAtMs = System.currentTimeMillis()
        scheduler = Executors.newSingleThreadScheduledExecutor()

        transferInitializing(dataSpec)
        openSocket(isReconnect = false)

        val connectTimeout = if (isVideoStream) VIDEO_CONNECT_TIMEOUT_MS else AUDIO_CONNECT_TIMEOUT_MS
        val deadline = System.currentTimeMillis() + connectTimeout
        synchronized(waitLock) {
            while (!closed.get() && !hasReceivedAudio && initialFailureReason == null && !remoteEnded) {
                val remaining = deadline - System.currentTimeMillis()
                if (remaining <= 0) break
                waitLock.wait(remaining.coerceAtMost(100L))
            }
        }

        if (closed.get()) {
            cleanupSocket()
            throw IOException("Live WebSocket open cancelled")
        }
        if (!hasReceivedAudio) {
            val reason = initialFailureReason ?: "Live WebSocket timed out awaiting initial data"
            cleanupSocket()
            throw IOException(reason)
        }

        transferActive = true
        transferStarted(dataSpec)
        return C.LENGTH_UNSET.toLong()
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (closed.get()) return C.RESULT_END_OF_INPUT
        if (length == 0) return 0
        val failoverMs = if (isVideoStream) VIDEO_SILENCE_FAILOVER_MS else AUDIO_SILENCE_FAILOVER_MS

        while (!closed.get()) {
            val chunk = currentChunk
            if (chunk != null && currentOffset < chunk.size) {
                hasStartedReading = true
                val avail = chunk.size - currentOffset
                val toCopy = avail.coerceAtMost(length)
                System.arraycopy(chunk, currentOffset, buffer, offset, toCopy)
                currentOffset += toCopy
                if (currentOffset >= chunk.size) {
                    currentChunk = null
                    currentOffset = 0
                }
                bytesTransferred(toCopy)
                return toCopy
            }

            val next = chunks.pollFirst(200, TimeUnit.MILLISECONDS)
            if (next != null) {
                queuedBytes.addAndGet(-next.size)
                currentChunk = next
                currentOffset = 0
                continue
            }

            if (remoteEnded && chunks.isEmpty()) {
                return C.RESULT_END_OF_INPUT
            }

            val silentMs = System.currentTimeMillis() - lastAudioAtMs
            if (silentMs > failoverMs) {
                return C.RESULT_END_OF_INPUT
            }
            if (silentMs > SILENT_CYCLE_MS && !reconnectPending.get()) {
                runCatching { activeWs?.cancel() }
                activeWs = null
                scheduleSilentReconnect()
            }
        }
        return C.RESULT_END_OF_INPUT
    }

    override fun getUri(): Uri? = dataSpecUri

    private fun cleanupSocket() {
        runCatching { activeWs?.close(1000, "Client closed") }
        activeWs = null
        scheduler?.shutdownNow()
        scheduler = null
        chunks.clear()
        queuedBytes.set(0)
        currentChunk = null
        currentOffset = 0
    }

    override fun close() {
        closed.set(true)
        wakeWaiters()
        cleanupSocket()
        if (transferActive) {
            transferActive = false
            transferEnded()
        }
    }
}
