package org.dclmosun2.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class RadioPlaybackService extends Service {

    public static final String CHANNEL_ID = "dclm_radio_playback_v1";
    public static final int NOTIF_ID = 20261;

    public static final String ACTION_UPDATE = "org.dclmosun2.app.ACTION_UPDATE";
    public static final String ACTION_TOGGLE = "org.dclmosun2.app.ACTION_TOGGLE";
    public static final String ACTION_PLAY = "org.dclmosun2.app.ACTION_PLAY";
    public static final String ACTION_PAUSE = "org.dclmosun2.app.ACTION_PAUSE";
    public static final String ACTION_STOP = "org.dclmosun2.app.ACTION_STOP";

    public static final String EXTRA_PLAYING = "isPlaying";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_SPEAKER = "speaker";

    private static volatile boolean sServiceActive = false;
    private static volatile boolean sCurrentlyPlaying = false;

    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;

    private String currentTitle = "DCLM OSUN II RADIO";
    private String currentSpeaker = "Deeper Life Bible Church";
    private boolean isPlaying = false;
    private Bitmap cachedLargeLogo;

    public static boolean isServiceActive() {
        return sServiceActive;
    }

    public static boolean isCurrentlyPlaying() {
        return sCurrentlyPlaying;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        mediaSession = new MediaSession(this, "DclmOsun2RadioSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                RadioBridgePlugin.dispatchMediaCommand("play");
            }

            @Override
            public void onPause() {
                RadioBridgePlugin.dispatchMediaCommand("pause");
            }

            @Override
            public void onStop() {
                RadioBridgePlugin.dispatchMediaCommand("stop");
                stopPlaybackService();
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();

        if (ACTION_STOP.equals(action)) {
            RadioBridgePlugin.dispatchMediaCommand("stop");
            stopPlaybackService();
            return START_NOT_STICKY;
        } else if (ACTION_TOGGLE.equals(action)) {
            RadioBridgePlugin.dispatchMediaCommand("toggle");
            return START_STICKY;
        } else if (ACTION_PLAY.equals(action)) {
            RadioBridgePlugin.dispatchMediaCommand("play");
            return START_STICKY;
        } else if (ACTION_PAUSE.equals(action)) {
            RadioBridgePlugin.dispatchMediaCommand("pause");
            return START_STICKY;
        }

        isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
        String newTitle = intent.getStringExtra(EXTRA_TITLE);
        String newSpeaker = intent.getStringExtra(EXTRA_SPEAKER);
        if (newTitle != null && !newTitle.trim().isEmpty()) {
            currentTitle = newTitle.trim();
        }
        if (newSpeaker != null && !newSpeaker.trim().isEmpty()) {
            currentSpeaker = newSpeaker.trim();
        }

        sServiceActive = true;
        sCurrentlyPlaying = isPlaying;

        if (isPlaying) {
            acquireLocksAndFocus();
        } else {
            releaseLocksOnly();
        }

        updateMediaSessionState();
        promoteOrUpdateForegroundNotification();

        return START_STICKY;
    }

    private void promoteOrUpdateForegroundNotification() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private Bitmap getLargeLogo() {
        if (cachedLargeLogo == null || cachedLargeLogo.isRecycled()) {
            cachedLargeLogo = BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);
        }
        return cachedLargeLogo;
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent toggleIntent = new Intent(this, RadioPlaybackService.class).setAction(ACTION_TOGGLE);
        PendingIntent togglePending = PendingIntent.getService(
            this,
            1,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, RadioPlaybackService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this,
            2,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int toggleIcon = isPlaying ? R.drawable.ic_notif_pause : R.drawable.ic_notif_play;
        String toggleLabel = isPlaying ? "Pause" : "Play";

        Bitmap largeLogo = getLargeLogo();

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
            .setMediaSession(mediaSession.getSessionToken())
            .setShowActionsInCompactView(0, 1);

        return new Notification.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle)
            .setContentText(currentSpeaker)
            .setSubText(isPlaying ? "Playing in background" : "Paused")
            .setSmallIcon(R.drawable.ic_stat_radio)
            .setLargeIcon(largeLogo)
            .setContentIntent(contentIntent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(toggleIcon, toggleLabel, togglePending).build())
            .addAction(new Notification.Action.Builder(R.drawable.ic_notif_stop, "Stop", stopPending).build())
            .setStyle(mediaStyle)
            .build();
    }

    private void updateMediaSessionState() {
        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_STOP;
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        mediaSession.setPlaybackState(
            new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, isPlaying ? 1.0f : 0.0f)
                .build()
        );
        mediaSession.setMetadata(
            new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentSpeaker)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, "DCLM OSUN II Radio")
                .build()
        );
    }

    private void acquireLocksAndFocus() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DclmOsun2:RadioWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire();
            }
        } catch (Exception ignored) {}

        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                        : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "DclmOsun2:RadioWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Exception ignored) {}

        try {
            if (audioManager != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (audioFocusRequest == null) {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build();
                        audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attrs)
                            .setAcceptsDelayedFocusGain(true)
                            .setOnAudioFocusChangeListener(focusChange -> {
                                if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                                    RadioBridgePlugin.dispatchMediaCommand("pause");
                                }
                            })
                            .build();
                    }
                    audioManager.requestAudioFocus(audioFocusRequest);
                }
            }
        } catch (Exception ignored) {}
    }

    private void releaseLocksOnly() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {}
    }

    private void stopPlaybackService() {
        sServiceActive = false;
        sCurrentlyPlaying = false;
        releaseLocksOnly();
        try {
            if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } catch (Exception ignored) {}
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "DCLM Radio & Background Audio",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Lock-screen controls and background playback for DCLM OSUN II Radio");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopPlaybackService();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        sServiceActive = false;
        sCurrentlyPlaying = false;
        releaseLocksOnly();
        if (cachedLargeLogo != null && !cachedLargeLogo.isRecycled()) {
            cachedLargeLogo.recycle();
            cachedLargeLogo = null;
        }
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
