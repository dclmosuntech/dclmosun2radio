package org.dclmosun2.app.ui

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.dclmosun2.app.data.BannerItem
import org.dclmosun2.app.data.BibleBookInfo
import org.dclmosun2.app.data.BibleVerse
import org.dclmosun2.app.data.CellLocation
import org.dclmosun2.app.data.ChatMessage
import org.dclmosun2.app.data.DepartmentItem
import org.dclmosun2.app.data.DeptApplicationItem
import org.dclmosun2.app.data.DeptMessage
import org.dclmosun2.app.data.DoctrineItem
import org.dclmosun2.app.data.DoctrineRef
import org.dclmosun2.app.data.HymnItem
import org.dclmosun2.app.data.LiveAudioSettings
import org.dclmosun2.app.data.LiveChatConfig
import org.dclmosun2.app.data.LiveVideoSettings
import org.dclmosun2.app.data.LocalPrefsStore
import org.dclmosun2.app.data.OfflineRepositories
import org.dclmosun2.app.data.OutlineItem
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.data.PlayerUiState
import org.dclmosun2.app.data.RadioTrack
import org.dclmosun2.app.data.RealtimeEvent
import org.dclmosun2.app.data.RecentlyPlayedItem
import org.dclmosun2.app.data.SupabaseRepository
import org.dclmosun2.app.data.SupportTicket
import org.dclmosun2.app.data.UserProfile
import org.dclmosun2.app.data.VideoTrack
import org.dclmosun2.app.media.RadioController
import java.util.Calendar
import java.util.UUID

enum class AppScreen(val title: String) {
    HOME("DCLM OSUN II"),
    SEARCH("Search"),
    BIBLE("KJV Holy Bible"),
    PLAYLIST("Playlist & Queue"),
    ACCOUNT("Member Account"),
    RADIO("24/7 Digital Radio"),
    WATCH_LIVE("Watch Live HQ"),
    LIBRARY("Media Library"),
    DOCTRINE("22 Bible Doctrines"),
    GIVING("Tithes & Offerings"),
    HYMNS("Gospel Hymns & Songs")
}

data class FloatingReaction(
    val id: String = UUID.randomUUID().toString(),
    val emoji: String,
    val createdAt: Long = System.currentTimeMillis()
)

data class DclmUiState(
    val currentScreen: AppScreen = AppScreen.HOME,
    val backStack: List<AppScreen> = emptyList(),
    val profile: UserProfile = UserProfile(),
    val banners: List<BannerItem> = emptyList(),
    val radioTracks: List<RadioTrack> = emptyList(),
    val videoTracks: List<VideoTrack> = emptyList(),
    val outlines: List<OutlineItem> = emptyList(),
    val hymns: List<HymnItem> = emptyList(),
    val doctrines: List<DoctrineItem> = emptyList(),
    val bibleBooks: List<BibleBookInfo> = emptyList(),
    val selectedBibleBook: String = "Genesis",
    val selectedBibleChapter: Int = 1,
    val selectedBibleHighlightVerse: Int? = null,
    val bibleChapters: Map<Int, List<BibleVerse>> = emptyMap(),
    val bibleInChapterView: Boolean = false,
    val bibleFontSizeSp: Int = 17,
    val liveAudio: LiveAudioSettings = LiveAudioSettings(),
    val liveVideo: LiveVideoSettings = LiveVideoSettings(),
    val liveChatConfig: LiveChatConfig = LiveChatConfig(),
    val liveChat: List<ChatMessage> = emptyList(),
    val liveReactions: List<FloatingReaction> = emptyList(),
    val radioListenerCount: Int = 1,
    val videoViewerCount: Int = 1,
    val departments: List<DepartmentItem> = emptyList(),
    val deptApplications: List<DeptApplicationItem> = emptyList(),
    val activeDeptChatId: String? = null,
    val deptMessages: List<DeptMessage> = emptyList(),
    val cellLocations: List<CellLocation> = emptyList(),
    val supportTickets: List<SupportTicket> = emptyList(),
    val recentlyPlayed: List<RecentlyPlayedItem> = emptyList(),
    val isLoadingHome: Boolean = true,
    val isLoadingMedia: Boolean = false,
    val isLoadingAuth: Boolean = false,
    val authError: String? = null,
    val authSheetOpen: Boolean = false,
    val authInitialSignup: Boolean = false,
    val gatedFeatureTitle: String? = null,
    val toastMessage: String? = null,
    val keepAliveMinimized: Boolean = true,
    val lockscreenDockEnabled: Boolean = true,
    val notificationsGranted: Boolean = false,
    val batteryOptimizationIgnored: Boolean = false,
    val availableUpdate: org.dclmosun2.app.update.AppReleaseInfo? = null,
    val showUpdateDialog: Boolean = false,
    val updateBannerDismissed: Boolean = false,
    val updateDownloading: Boolean = false,
    val updateDownloadProgress: Float = 0f,
    val updateError: String? = null,
    val downloadedApkPath: String? = null
)

class DclmViewModel(application: Application) : AndroidViewModel(application) {

    private val prefs = LocalPrefsStore(application)
    private val offlineRepo = OfflineRepositories(application)
    private val supabaseRepo = SupabaseRepository(application, prefs)
    val radioController = RadioController(
        context = application,
        repo = supabaseRepo,
        prefs = prefs,
        onRecentlyPlayedUpdated = { updated ->
            _uiState.update { it.copy(recentlyPlayed = updated) }
        }
    )

    private val _uiState = MutableStateFlow(
        DclmUiState(
            profile = prefs.getCachedProfile() ?: UserProfile(),
            radioTracks = prefs.getCachedRadioTracks().ifEmpty { supabaseRepo.getDefaultRadioTracks() },
            bibleBooks = offlineRepo.allBibleBooks,
            recentlyPlayed = prefs.getRecentlyPlayed(),
            keepAliveMinimized = prefs.isKeepAliveMinimized(),
            lockscreenDockEnabled = prefs.isLockscreenDockEnabled()
        )
    )
    val uiState: StateFlow<DclmUiState> = _uiState.asStateFlow()
    val playerState: StateFlow<PlayerUiState> = radioController.playerState

    init {
        radioController.connect()
        radioController.updateCatalog(_uiState.value.radioTracks)
        supabaseRepo.startRealtime()
        observeRealtimeEvents()
        observeAppReleaseUpdates()
        loadInitialData()
        checkForAppUpdates(manual = false)
        startLivePollLoop()
    }

    fun getGreetingText(): String {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        return when {
            hour < 12 -> "Good morning"
            hour < 17 -> "Good afternoon"
            else -> "Good evening"
        }
    }

    private fun loadInitialData() {
        viewModelScope.launch {
            // 1. Offline assets first (instantaneous)
            val hymnsDeferred = offlineRepo.getHymns()
            val doctrinesDeferred = offlineRepo.getDoctrines()
            val genesisChapters = offlineRepo.getBookChapters("Genesis")
            _uiState.update {
                it.copy(
                    hymns = hymnsDeferred,
                    doctrines = doctrinesDeferred,
                    bibleChapters = genesisChapters
                )
            }
        }

        viewModelScope.launch {
            // 2. Network data asynchronously without blocking UI
            val banners = supabaseRepo.fetchBanners()
            val liveAudio = supabaseRepo.fetchLiveAudioSettings(forceFull = true)
            val liveVideo = supabaseRepo.fetchLiveVideoSettings()
            val liveChatConfig = supabaseRepo.fetchLiveChatConfig()
            val tracks = supabaseRepo.fetchRadioTracksMetadata()
            val videos = supabaseRepo.fetchVideoTracks()
            val outlines = supabaseRepo.fetchOutlines()
            val depts = supabaseRepo.fetchDepartments()
            val cells = supabaseRepo.fetchCellLocations()

            if (liveAudio != null) {
                radioController.updateLiveAudioSettings(liveAudio, autoSwitchIfListening = false)
            }
            if (tracks.isNotEmpty()) {
                radioController.updateCatalog(tracks)
            }

            _uiState.update { state ->
                state.copy(
                    banners = banners.ifEmpty { state.banners },
                    radioTracks = tracks.ifEmpty { state.radioTracks },
                    videoTracks = videos,
                    outlines = outlines,
                    liveAudio = liveAudio ?: state.liveAudio,
                    liveVideo = liveVideo ?: state.liveVideo,
                    liveChatConfig = liveChatConfig ?: state.liveChatConfig,
                    departments = depts,
                    cellLocations = cells,
                    isLoadingHome = false
                )
            }

            val uid = _uiState.value.profile.uid
            if (_uiState.value.profile.isLoggedIn && uid.isNotBlank()) {
                refreshMemberAccountData(uid)
            }
        }
    }

    private fun refreshMemberAccountData(uid: String) {
        viewModelScope.launch {
            val freshProfile = supabaseRepo.refreshLoggedInProfile(uid)
            val apps = supabaseRepo.fetchMyDeptApplications(uid)
            val tickets = supabaseRepo.fetchSupportTickets(uid)
            _uiState.update {
                it.copy(
                    profile = freshProfile ?: it.profile,
                    deptApplications = apps,
                    supportTickets = tickets
                )
            }
        }
    }

    private fun observeRealtimeEvents() {
        viewModelScope.launch {
            supabaseRepo.events.collect { ev ->
                when (ev) {
                    is RealtimeEvent.LiveAudioUpdated -> {
                        _uiState.update { it.copy(liveAudio = ev.settings) }
                        radioController.updateLiveAudioSettings(ev.settings, autoSwitchIfListening = true)
                    }
                    is RealtimeEvent.ForceEndLiveStream -> {
                        _uiState.update {
                            it.copy(
                                liveAudio = it.liveAudio.copy(isLive = false),
                                toastMessage = "Live broadcast ended by Studio Admin."
                            )
                        }
                        radioController.handleForceEndLive()
                    }
                    is RealtimeEvent.LiveVideoUpdated -> {
                        _uiState.update { it.copy(liveVideo = ev.settings) }
                    }
                    is RealtimeEvent.LiveChatConfigUpdated -> {
                        _uiState.update { it.copy(liveChatConfig = ev.config) }
                    }
                    is RealtimeEvent.RefreshBanners -> {
                        val banners = supabaseRepo.fetchBanners()
                        _uiState.update { it.copy(banners = banners) }
                    }
                    is RealtimeEvent.RadioTracksChanged -> {
                        val tracks = supabaseRepo.fetchRadioTracksMetadata()
                        if (tracks.isNotEmpty()) {
                            radioController.updateCatalog(tracks)
                            _uiState.update { it.copy(radioTracks = tracks) }
                        }
                    }
                    is RealtimeEvent.RadioListenerCountChanged -> {
                        _uiState.update { it.copy(radioListenerCount = ev.count.coerceAtLeast(1)) }
                    }
                    is RealtimeEvent.VideoViewerCountChanged -> {
                        _uiState.update { it.copy(videoViewerCount = ev.count.coerceAtLeast(1)) }
                    }
                    is RealtimeEvent.LiveChatInserted -> {
                        _uiState.update { state ->
                            val exists = state.liveChat.any { it.id == ev.msg.id }
                            if (exists) state else state.copy(liveChat = (state.liveChat + ev.msg).takeLast(120))
                        }
                    }
                    is RealtimeEvent.LiveChatDeleted -> {
                        if (ev.messageId.isBlank()) {
                            loadWatchLiveChat()
                        } else {
                            _uiState.update { state ->
                                state.copy(liveChat = state.liveChat.filterNot { it.id == ev.messageId })
                            }
                        }
                    }
                    is RealtimeEvent.LiveReactionInserted -> {
                        val reaction = FloatingReaction(emoji = ev.emoji)
                        _uiState.update { state ->
                            state.copy(liveReactions = (state.liveReactions + reaction).takeLast(16))
                        }
                    }
                }
            }
        }
    }

    private fun startLivePollLoop() {
        viewModelScope.launch {
            while (isActive) {
                delay(15_000L)
                val settings = supabaseRepo.fetchLiveAudioSettings(forceFull = false)
                if (settings != null) {
                    _uiState.update { it.copy(liveAudio = settings) }
                    radioController.updateLiveAudioSettings(settings, autoSwitchIfListening = true)
                }
            }
        }
    }

    fun navigateTo(screen: AppScreen, checkGuestGate: Boolean = true) {
        val state = _uiState.value
        if (checkGuestGate && !state.profile.isLoggedIn) {
            if (screen == AppScreen.LIBRARY) {
                _uiState.update { it.copy(gatedFeatureTitle = "Audio, Video & Study Outlines Library") }
                return
            }
            if (screen == AppScreen.PLAYLIST) {
                _uiState.update { it.copy(gatedFeatureTitle = "Personal Playlist & Recently Played") }
                return
            }
        }

        if (screen == AppScreen.WATCH_LIVE) {
            supabaseRepo.enableWatchLiveRealtime()
            loadWatchLiveChat()
        }

        if (screen == AppScreen.LIBRARY) {
            refreshMediaLibrary()
        }

        _uiState.update { cur ->
            if (cur.currentScreen == screen) cur
            else {
                val rootTabs = setOf(AppScreen.HOME, AppScreen.SEARCH, AppScreen.BIBLE, AppScreen.PLAYLIST, AppScreen.ACCOUNT)
                val nextStack = if (screen in rootTabs) emptyList() else (cur.backStack + cur.currentScreen).takeLast(5)
                cur.copy(currentScreen = screen, backStack = nextStack)
            }
        }
    }

    fun navigateBackOrHome(): Boolean {
        val cur = _uiState.value
        if (cur.backStack.isNotEmpty()) {
            val prev = cur.backStack.last()
            _uiState.update {
                it.copy(
                    currentScreen = prev,
                    backStack = cur.backStack.dropLast(1)
                )
            }
            return true
        }
        if (cur.currentScreen != AppScreen.HOME) {
            _uiState.update { it.copy(currentScreen = AppScreen.HOME, backStack = emptyList()) }
            return true
        }
        return false
    }

    fun shouldKeepAliveOnRootBack(): Boolean {
        val player = playerState.value
        return _uiState.value.keepAliveMinimized && player.isPlaying
    }

    fun openBibleReference(ref: DoctrineRef) {
        viewModelScope.launch {
            val chapters = offlineRepo.getBookChapters(ref.book)
            _uiState.update {
                it.copy(
                    selectedBibleBook = ref.book,
                    selectedBibleChapter = ref.chapter,
                    selectedBibleHighlightVerse = ref.start,
                    bibleChapters = chapters,
                    bibleInChapterView = true
                )
            }
            navigateTo(AppScreen.BIBLE, checkGuestGate = false)
        }
    }

    fun selectBibleBook(bookName: String) {
        viewModelScope.launch {
            val chapters = offlineRepo.getBookChapters(bookName)
            _uiState.update {
                it.copy(
                    selectedBibleBook = bookName,
                    selectedBibleChapter = 1,
                    selectedBibleHighlightVerse = null,
                    bibleChapters = chapters,
                    bibleInChapterView = false
                )
            }
        }
    }

    fun selectBibleChapter(chapter: Int, highlightVerse: Int? = null) {
        _uiState.update {
            it.copy(
                selectedBibleChapter = chapter,
                selectedBibleHighlightVerse = highlightVerse,
                bibleInChapterView = true
            )
        }
    }

    fun exitBibleChapterView() {
        _uiState.update { it.copy(bibleInChapterView = false, selectedBibleHighlightVerse = null) }
    }

    fun adjustBibleFontSize(delta: Int) {
        _uiState.update {
            it.copy(bibleFontSizeSp = (it.bibleFontSizeSp + delta).coerceIn(13, 28))
        }
    }

    fun refreshMediaLibrary() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMedia = true) }
            val tracks = supabaseRepo.fetchRadioTracksMetadata()
            val videos = supabaseRepo.fetchVideoTracks()
            val outlines = supabaseRepo.fetchOutlines()
            if (tracks.isNotEmpty()) radioController.updateCatalog(tracks)
            _uiState.update {
                it.copy(
                    radioTracks = tracks.ifEmpty { it.radioTracks },
                    videoTracks = videos,
                    outlines = outlines,
                    isLoadingMedia = false
                )
            }
        }
    }

    private fun loadWatchLiveChat() {
        viewModelScope.launch {
            val msgs = supabaseRepo.fetchLiveChatMessages()
            val cfg = supabaseRepo.fetchLiveChatConfig()
            _uiState.update {
                it.copy(
                    liveChat = msgs,
                    liveChatConfig = cfg ?: it.liveChatConfig
                )
            }
        }
    }

    fun setVideoWatchingPresence(active: Boolean) {
        supabaseRepo.setVideoWatchingPresence(active)
    }

    fun sendLiveChatMessage(text: String) {
        if (_uiState.value.liveChatConfig.locked) {
            showToast(_uiState.value.liveChatConfig.lockedMessage)
            return
        }
        val profile = _uiState.value.profile
        if (!profile.isLoggedIn) {
            openAuthSheet(isSignup = false)
            return
        }
        val clean = text.trim()
        if (clean.isEmpty()) return
        val sender = "${profile.firstName} ${profile.lastName}".trim().ifBlank { "Member" }
        val loc = profile.region.ifBlank { "Osun II" }
        viewModelScope.launch {
            val ok = supabaseRepo.sendLiveChatMessage(sender, loc, clean)
            if (!ok) {
                showToast("Could not send message. Check your connection.")
            }
        }
    }

    fun sendLiveReaction(emoji: String) {
        val reaction = FloatingReaction(emoji = emoji)
        _uiState.update { it.copy(liveReactions = (it.liveReactions + reaction).takeLast(16)) }
        viewModelScope.launch {
            supabaseRepo.sendLiveReaction(emoji)
        }
    }

    fun openRadio(autoStart: Boolean = true) {
        navigateTo(AppScreen.RADIO, checkGuestGate = false)
        if (!autoStart) return

        val cur = playerState.value
        val alreadyPlayingBroadcast = cur.activeSession && cur.isPlaying &&
            (cur.mode == PlaybackMode.LIVE || cur.mode == PlaybackMode.RADIO)
        if (!alreadyPlayingBroadcast) {
            radioController.playRadioOrLive(forceLiveReconnect = false)
        }
    }

    fun playRadioOrLive(forceLiveReconnect: Boolean = false) {
        radioController.playRadioOrLive(forceLiveReconnect)
    }

    fun playOnDemandTrack(track: RadioTrack, mode: PlaybackMode = PlaybackMode.LIBRARY) {
        radioController.playOnDemandTrack(track, mode)
    }

    fun playHymn(hymn: HymnItem) {
        radioController.playHymn(hymn)
    }

    fun pauseAudioForVideo() {
        radioController.pauseForExternalMedia()
    }

    fun openAuthSheet(isSignup: Boolean = false) {
        _uiState.update {
            it.copy(
                authSheetOpen = true,
                authInitialSignup = isSignup,
                authError = null,
                gatedFeatureTitle = null
            )
        }
    }

    fun closeAuthSheet() {
        _uiState.update { it.copy(authSheetOpen = false, authError = null) }
    }

    fun dismissGuestGate() {
        _uiState.update { it.copy(gatedFeatureTitle = null) }
    }

    fun signInByPhone(rawPhone: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingAuth = true, authError = null) }
            val result = supabaseRepo.signInByPhone(rawPhone)
            result.onSuccess { user ->
                _uiState.update {
                    it.copy(
                        profile = user,
                        isLoadingAuth = false,
                        authSheetOpen = false,
                        toastMessage = "Welcome back, ${user.firstName}!"
                    )
                }
                refreshMemberAccountData(user.uid)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoadingAuth = false,
                        authError = err.message ?: "Sign in failed"
                    )
                }
            }
        }
    }

    fun signUpMember(
        firstName: String,
        lastName: String,
        rawPhone: String,
        region: String,
        group: String,
        profileImageBase64: String = ""
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingAuth = true, authError = null) }
            val result = supabaseRepo.signUpMember(firstName, lastName, rawPhone, region, group, profileImageBase64)
            result.onSuccess { user ->
                _uiState.update {
                    it.copy(
                        profile = user,
                        isLoadingAuth = false,
                        authSheetOpen = false,
                        toastMessage = "Account created! Welcome, ${user.firstName}."
                    )
                }
                refreshMemberAccountData(user.uid)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoadingAuth = false,
                        authError = err.message ?: "Registration failed"
                    )
                }
            }
        }
    }

    fun signOut() {
        prefs.clearSession()
        _uiState.update {
            it.copy(
                profile = UserProfile(),
                deptApplications = emptyList(),
                supportTickets = emptyList(),
                toastMessage = "Signed out safely."
            )
        }
    }

    fun applyForDepartment(deptId: String) {
        val uid = _uiState.value.profile.uid
        if (!_uiState.value.profile.isLoggedIn || uid.isBlank()) {
            openAuthSheet(isSignup = false)
            return
        }
        viewModelScope.launch {
            val ok = supabaseRepo.submitDeptApplication(uid, deptId)
            if (ok) {
                val updated = supabaseRepo.fetchMyDeptApplications(uid)
                _uiState.update {
                    it.copy(
                        deptApplications = updated,
                        toastMessage = "Workforce application submitted!"
                    )
                }
            } else {
                showToast("Unable to submit application right now.")
            }
        }
    }

    fun openDeptChat(deptId: String) {
        _uiState.update { it.copy(activeDeptChatId = deptId, deptMessages = emptyList()) }
        viewModelScope.launch {
            val msgs = supabaseRepo.fetchUnitMessages(deptId)
            _uiState.update { it.copy(deptMessages = msgs) }
        }
    }

    fun closeDeptChat() {
        _uiState.update { it.copy(activeDeptChatId = null, deptMessages = emptyList()) }
    }

    fun sendDeptMessage(deptId: String, text: String) {
        val profile = _uiState.value.profile
        val clean = text.trim()
        if (!profile.isLoggedIn || profile.uid.isBlank() || clean.isEmpty()) return
        val name = "${profile.firstName} ${profile.lastName}".trim().ifBlank { "Member" }
        viewModelScope.launch {
            val ok = supabaseRepo.sendUnitMessage(deptId, profile.uid, name, clean)
            if (ok) {
                val msgs = supabaseRepo.fetchUnitMessages(deptId)
                _uiState.update { it.copy(deptMessages = msgs) }
            } else {
                showToast("Could not send unit message.")
            }
        }
    }

    fun submitSupportTicket(issueType: String, details: String) {
        val uid = _uiState.value.profile.uid
        if (!_uiState.value.profile.isLoggedIn || uid.isBlank()) {
            openAuthSheet(isSignup = false)
            return
        }
        if (details.isBlank()) {
            showToast("Please describe your issue or request.")
            return
        }
        viewModelScope.launch {
            val ok = supabaseRepo.submitSupportTicket(uid, issueType, details.trim())
            if (ok) {
                val tickets = supabaseRepo.fetchSupportTickets(uid)
                _uiState.update {
                    it.copy(
                        supportTickets = tickets,
                        toastMessage = "Support ticket sent to Media Desk."
                    )
                }
            } else {
                showToast("Could not submit ticket right now.")
            }
        }
    }

    fun setKeepAliveMinimized(enabled: Boolean) {
        prefs.setKeepAliveMinimized(enabled)
        _uiState.update { it.copy(keepAliveMinimized = enabled) }
    }

    fun setLockscreenDockEnabled(enabled: Boolean) {
        prefs.setLockscreenDockEnabled(enabled)
        _uiState.update { it.copy(lockscreenDockEnabled = enabled) }
    }

    fun updateSystemPermissionsStatus(notificationsGranted: Boolean, batteryIgnored: Boolean) {
        _uiState.update {
            it.copy(
                notificationsGranted = notificationsGranted,
                batteryOptimizationIgnored = batteryIgnored
            )
        }
    }

    fun openNotificationSettings() {
        val app = getApplication<Application>()
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, app.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { app.startActivity(intent) }.onFailure {
            val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${app.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { app.startActivity(fallback) }
        }
    }

    fun showToast(message: String) {
        _uiState.update { it.copy(toastMessage = message) }
    }

    fun clearToast() {
        _uiState.update { it.copy(toastMessage = null) }
    }

    private fun observeAppReleaseUpdates() {
        viewModelScope.launch {
            org.dclmosun2.app.update.AppUpdater.realtimeReleases.collect { release ->
                _uiState.update { cur ->
                    val alreadyHasNewer = cur.availableUpdate != null && cur.availableUpdate.versionCode >= release.versionCode
                    if (alreadyHasNewer) cur
                    else cur.copy(
                        availableUpdate = release,
                        showUpdateDialog = true,
                        updateBannerDismissed = false,
                        updateError = null
                    )
                }
            }
        }
    }

    fun checkForAppUpdates(manual: Boolean = false) {
        viewModelScope.launch {
            if (manual) {
                _uiState.update { it.copy(toastMessage = "Checking for app updates...") }
            }
            val latest = supabaseRepo.fetchLatestAppRelease()
            if (latest != null) {
                _uiState.update {
                    it.copy(
                        availableUpdate = latest,
                        showUpdateDialog = true,
                        updateBannerDismissed = false,
                        updateError = null
                    )
                }
            } else if (manual) {
                _uiState.update {
                    it.copy(
                        availableUpdate = null,
                        showUpdateDialog = false,
                        toastMessage = "You are already on the latest version (v${org.dclmosun2.app.BuildConfig.VERSION_NAME})."
                    )
                }
            }
        }
    }

    fun openUpdateDialog() {
        if (_uiState.value.availableUpdate != null) {
            _uiState.update { it.copy(showUpdateDialog = true, updateError = null) }
        }
    }

    fun dismissUpdateDialog() {
        if (_uiState.value.updateDownloading) return
        _uiState.update { it.copy(showUpdateDialog = false, updateError = null) }
    }

    fun dismissUpdateBanner() {
        _uiState.update { it.copy(updateBannerDismissed = true) }
    }

    fun startApkDownloadAndInstall(onApkReady: (java.io.File) -> Unit) {
        val rel = _uiState.value.availableUpdate ?: return
        if (_uiState.value.updateDownloading) return

        val existingPath = _uiState.value.downloadedApkPath
        if (!existingPath.isNullOrBlank()) {
            val cached = java.io.File(existingPath)
            if (cached.exists() && cached.length() >= 1_000_000L) {
                onApkReady(cached)
                return
            }
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    updateDownloading = true,
                    updateDownloadProgress = 0.02f,
                    updateError = null
                )
            }
            val result = org.dclmosun2.app.update.AppUpdater.downloadApkUpdate(
                context = getApplication(),
                httpClient = supabaseRepo.httpClient,
                apkUrl = rel.apkUrl,
                onProgress = { pct ->
                    _uiState.update { cur -> cur.copy(updateDownloadProgress = pct) }
                }
            )
            result.onSuccess { file ->
                _uiState.update {
                    it.copy(
                        updateDownloading = false,
                        updateDownloadProgress = 1f,
                        downloadedApkPath = file.absolutePath,
                        updateError = null
                    )
                }
                onApkReady(file)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        updateDownloading = false,
                        updateDownloadProgress = 0f,
                        updateError = err.message ?: "Unable to download update."
                    )
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        radioController.release()
    }
}
