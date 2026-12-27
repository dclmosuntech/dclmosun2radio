package org.dclmosun2.app.data

data class UserProfile(
    val uid: String = "",
    val firstName: String = "",
    val lastName: String = "",
    val phone: String = "",
    val region: String = "",
    val group: String = "",
    val profileImage: String = "",
    val isAdmin: Boolean = false,
    val isLoggedIn: Boolean = false
)

data class BannerItem(
    val id: String,
    val imageUrl: String,
    val createdAt: String = ""
)

data class RadioTrack(
    val id: String,
    val title: String,
    val speaker: String,
    val durationSec: Long,
    val audioUrl: String = "",
    val createdAt: String = ""
)

data class LiveAudioSettings(
    val audioUrl: String = "",
    val wsUrl: String = "",
    val isLive: Boolean = false,
    val title: String = "",
    val speaker: String = "",
    val bannerUrl: String = "",
    val lastUpdated: String = ""
)

data class LiveVideoSettings(
    val videoUrl: String = "",
    val wsVideoUrl: String = "",
    val hlsVideoUrl: String = "",
    val title: String = "",
    val mimeType: String = "",
    val sourceMode: String = "",
    val isLive: Boolean = false,
    val announcement: String = "Check back later or join Radio to listen to soul-inspiring sermons and music."
)

data class LiveChatConfig(
    val locked: Boolean = false,
    val lockedMessage: String = "Live comments are currently locked by Admin."
)

data class VideoTrack(
    val id: String,
    val title: String,
    val speaker: String,
    val videoUrl: String,
    val category: String = "Sermon Video",
    val createdAt: String = ""
)

data class OutlineItem(
    val id: String,
    val title: String,
    val speaker: String,
    val content: String = "",
    val pdfUrl: String = "",
    val createdAt: String = ""
)

data class BibleBookInfo(
    val name: String,
    val totalChapters: Int,
    val testament: String,
    val category: String
)

data class BibleVerse(
    val verse: Int,
    val text: String
)

data class HymnItem(
    val number: String,
    val title: String,
    val chorus: String,
    val verses: List<String>,
    val soundUrl: String,
    val category: String
) {
    val audioFallbackUrl: String
        get() = "https://dclmosun2.vercel.app/audio/$number.mp3"
}

data class DoctrineRef(
    val label: String,
    val book: String,
    val chapter: Int,
    val start: Int,
    val end: Int
)

data class DoctrineItem(
    val id: Int,
    val title: String,
    val summary: String,
    val focalScripture: String,
    val focalText: String,
    val introduction: String,
    val point1Title: String,
    val point1Paragraphs: List<String>,
    val point2Title: String,
    val point2Paragraphs: List<String>,
    val point3Title: String,
    val point3Paragraphs: List<String>,
    val applicationParagraphs: List<String>,
    val refs: List<DoctrineRef>
)

data class DepartmentItem(
    val id: String,
    val name: String,
    val icon: String,
    val description: String,
    val meetingSchedule: String,
    val leaderName: String,
    val duties: List<String>,
    val announcements: String
)

data class DeptApplicationItem(
    val id: String,
    val departmentId: String,
    val departmentName: String,
    val status: String
)

data class DeptMessage(
    val id: String,
    val senderName: String,
    val text: String,
    val isAdmin: Boolean,
    val createdAt: String
)

data class CellLocation(
    val id: String,
    val name: String,
    val address: String,
    val leaderName: String,
    val leaderPhone: String,
    val meetingSchedule: String,
    val region: String,
    val latitude: Double?,
    val longitude: Double?
)

data class SupportTicket(
    val id: String,
    val issueType: String,
    val details: String,
    val status: String,
    val reply: String,
    val createdAt: String
)

data class ChatMessage(
    val id: String,
    val senderName: String,
    val text: String,
    val location: String,
    val isAdmin: Boolean
)

data class RecentlyPlayedItem(
    val id: String,
    val title: String,
    val speaker: String,
    val type: String,
    val url: String
)

enum class PlaybackMode {
    LIVE,
    RADIO,
    LIBRARY,
    PLAYLIST,
    HYMN
}

data class PlayerUiState(
    val activeSession: Boolean = false,
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val mode: PlaybackMode = PlaybackMode.RADIO,
    val trackId: String = "",
    val title: String = "DCLM OSUN II RADIO",
    val speaker: String = "Deeper Life Bible Church",
    val audioUrl: String = "",
    val bannerUrl: String = "",
    val isLiveActive: Boolean = false,
    val currentPositionMs: Long = 0L,
    val durationMs: Long = 0L,
    val volume: Float = 1f,
    val isMuted: Boolean = false,
    val statusNote: String = ""
)
