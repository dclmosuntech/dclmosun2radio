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
        private const val INITIAL_CONNECT_TIMEOUT_MS = 5000L
        private const val SILENCE_FAILOVER_MS = 12000L
        private const val SILENT_CYCLE_MS = 5000L
        private const val MAX_QUEUE_BYTES = 44000 // ~7.3s @ 48kbps
        private const val TRIM_TARGET_BYTES = 14000 // ~2.3s @ 48kbps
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

    @Volatile private var activeWs: WebSocket? = null
    @Volatile private var hasReceivedAudio = false
    @Volatile private var remoteEnded = false
    @Volatile private var initialFailureReason: String? = null
    @Volatile private var lastAudioAtMs = 0L
    @Volatile private var reconnectAttempt = 0

    private var scheduler: ScheduledExecutorService? = null

    private fun wakeWaiters() {
        synchronized(waitLock) {
            waitLock.notifyAll()
        }
    }

    private fun openSocket() {
        if (closed.get()) return
        val uriStr = dataSpecUri?.toString() ?: return
        val req = Request.Builder().url(uriStr).build()
        var thisWs: WebSocket? = null
        thisWs = okHttpClient.newWebSocket(req, object : WebSocketListener() {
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

                // Keep stream near live edge if cellular burst causes excess queue buildup
                if (queuedBytes.get() > MAX_QUEUE_BYTES && chunks.size > 1) {
                    while (queuedBytes.get() > TRIM_TARGET_BYTES && chunks.size > 1) {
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
                    openSocket()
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
        initialFailureReason = null
        currentChunk = null
        currentOffset = 0
        queuedBytes.set(0)
        chunks.clear()
        dataSpecUri = dataSpec.uri
        lastAudioAtMs = System.currentTimeMillis()
        scheduler = Executors.newSingleThreadScheduledExecutor()

        transferInitializing(dataSpec)
        openSocket()

        val deadline = System.currentTimeMillis() + INITIAL_CONNECT_TIMEOUT_MS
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
            val reason = initialFailureReason ?: "Live WebSocket timed out awaiting initial audio"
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

        while (!closed.get()) {
            val chunk = currentChunk
            if (chunk != null && currentOffset < chunk.size) {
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
            if (silentMs > SILENCE_FAILOVER_MS) {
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
