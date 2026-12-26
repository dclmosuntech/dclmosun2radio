# Keep application models, Media3 components, and reflection-sensitive classes
-keep class org.dclmosun2.app.data.** { *; }
-keep class org.dclmosun2.app.media.** { *; }

# Media3 / ExoPlayer HLS & MediaSession
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# OkHttp / Okio
-dontwarn okhttp3.**
-dontwarn okio.**
-keepattributes Signature
-keepattributes *Annotation*

# Kotlin Coroutines
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-dontwarn kotlinx.coroutines.**

