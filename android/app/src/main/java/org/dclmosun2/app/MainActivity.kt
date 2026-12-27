package org.dclmosun2.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.dclmosun2.app.data.PlaybackMode
import org.dclmosun2.app.ui.AppScreen
import org.dclmosun2.app.ui.DclmViewModel
import org.dclmosun2.app.ui.components.AuthBottomSheet
import org.dclmosun2.app.ui.components.DclmBottomNavBar
import org.dclmosun2.app.ui.components.DclmHeaderBar
import org.dclmosun2.app.ui.components.GuestGatedDialog
import org.dclmosun2.app.ui.components.MiniAudioPlayerBar
import org.dclmosun2.app.ui.screens.AccountScreen
import org.dclmosun2.app.ui.screens.BibleScreen
import org.dclmosun2.app.ui.screens.DoctrineScreen
import org.dclmosun2.app.ui.screens.GivingScreen
import org.dclmosun2.app.ui.screens.HomeScreen
import org.dclmosun2.app.ui.screens.HymnsScreen
import org.dclmosun2.app.ui.screens.LibraryScreen
import org.dclmosun2.app.ui.screens.PlaylistScreen
import org.dclmosun2.app.ui.screens.RadioScreen
import org.dclmosun2.app.ui.screens.SearchScreen
import org.dclmosun2.app.ui.screens.WatchLiveScreen
import org.dclmosun2.app.ui.theme.DclmColors
import org.dclmosun2.app.ui.theme.DclmTheme

class MainActivity : ComponentActivity() {

    private val viewModel: DclmViewModel by viewModels()
    private var isVideoFullscreenState by mutableStateOf(false)

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            refreshPermissionStates()
            viewModel.showToast(
                if (granted) "Lock-screen & radio notifications enabled!"
                else "Enable notifications in App Settings to control radio on your lock screen."
            )
        }

    private val batteryOptimizationLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            refreshPermissionStates()
            if (isIgnoringBatteryOptimizations()) {
                viewModel.showToast("Background radio execution is now unrestricted!")
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#FF081324")),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#FF040A18"))
        )
        super.onCreate(savedInstanceState)

        refreshPermissionStates()

        // Request Android 13+ notification permission politely on initial launch if not yet granted
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            val prefs = getSharedPreferences("dclm_perm_prompts", MODE_PRIVATE)
            if (!prefs.getBoolean("asked_notif_once", false)) {
                prefs.edit().putBoolean("asked_notif_once", true).apply()
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (isVideoFullscreenState) {
                        isVideoFullscreenState = false
                        return
                    }
                    val state = viewModel.uiState.value
                    when {
                        state.authSheetOpen -> viewModel.closeAuthSheet()
                        state.gatedFeatureTitle != null -> viewModel.dismissGuestGate()
                        state.currentScreen == AppScreen.BIBLE && state.bibleInChapterView -> {
                            viewModel.exitBibleChapterView()
                        }
                        viewModel.navigateBackOrHome() -> Unit
                        viewModel.shouldKeepAliveOnRootBack() -> {
                            moveTaskToBack(true)
                        }
                        else -> {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        )

        setContent {
            DclmTheme {
                val uiState by viewModel.uiState.collectAsState()
                val playerState by viewModel.playerState.collectAsState()
                val snackbarHostState = remember { SnackbarHostState() }

                LaunchedEffect(uiState.currentScreen) {
                    if (uiState.currentScreen != AppScreen.WATCH_LIVE && isVideoFullscreenState) {
                        isVideoFullscreenState = false
                    }
                }

                DisposableEffect(isVideoFullscreenState) {
                    val controller = WindowCompat.getInsetsController(window, window.decorView)
                    controller.systemBarsBehavior =
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    if (isVideoFullscreenState) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            val lp = window.attributes
                            lp.layoutInDisplayCutoutMode =
                                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                            window.attributes = lp
                        }
                        controller.hide(WindowInsetsCompat.Type.systemBars())
                        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    } else {
                        controller.show(WindowInsetsCompat.Type.systemBars())
                        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                    }
                    onDispose { }
                }

                LaunchedEffect(uiState.toastMessage) {
                    val msg = uiState.toastMessage
                    if (!msg.isNullOrBlank()) {
                        snackbarHostState.showSnackbar(msg)
                        viewModel.clearToast()
                    }
                }

                Scaffold(
                    containerColor = DclmColors.BackgroundDark,
                    contentWindowInsets = WindowInsets(0, 0, 0, 0),
                    snackbarHost = { SnackbarHost(snackbarHostState) },
                    topBar = {
                        if (!isVideoFullscreenState) {
                            DclmHeaderBar(
                                currentScreen = uiState.currentScreen,
                                greeting = viewModel.getGreetingText(),
                                profile = uiState.profile,
                                liveAudio = uiState.liveAudio,
                                onBackClick = { viewModel.navigateBackOrHome() },
                                onAvatarClick = { viewModel.navigateTo(AppScreen.ACCOUNT, checkGuestGate = false) },
                                onLogoClick = { viewModel.openRadio(autoStart = true) }
                            )
                        }
                    },
                    bottomBar = {
                        if (!isVideoFullscreenState) {
                            Column {
                                if (playerState.activeSession && uiState.currentScreen != AppScreen.RADIO) {
                                    MiniAudioPlayerBar(
                                        player = playerState,
                                        onOpenRadio = {
                                            if (playerState.mode == PlaybackMode.HYMN) {
                                                viewModel.navigateTo(AppScreen.HYMNS, checkGuestGate = false)
                                            } else {
                                                viewModel.openRadio(autoStart = false)
                                            }
                                        },
                                        onTogglePlayPause = { viewModel.radioController.togglePlayPause() },
                                        onStop = { viewModel.radioController.stopSession() }
                                    )
                                }
                                DclmBottomNavBar(
                                    currentScreen = uiState.currentScreen,
                                    onSelect = { screen ->
                                        if (screen == AppScreen.RADIO) viewModel.openRadio(autoStart = true)
                                        else viewModel.navigateTo(screen)
                                    }
                                )
                            }
                        }
                    }
                ) { innerPadding ->
                    Column(
                        modifier = if (isVideoFullscreenState) {
                            Modifier.fillMaxSize()
                        } else {
                            Modifier
                                .fillMaxSize()
                                .padding(innerPadding)
                        }
                    ) {
                        val homeUpdate = uiState.availableUpdate
                        if (uiState.currentScreen == AppScreen.HOME && homeUpdate != null && !uiState.updateBannerDismissed) {
                            org.dclmosun2.app.ui.components.HomeAppUpdateBanner(
                                release = homeUpdate,
                                downloading = uiState.updateDownloading,
                                progress = uiState.updateDownloadProgress,
                                onUpdateClick = { viewModel.openUpdateDialog() },
                                onDismiss = { viewModel.dismissUpdateBanner() }
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize()
                        ) {
                            when (uiState.currentScreen) {
                            AppScreen.HOME -> HomeScreen(
                                banners = uiState.banners,
                                liveAudio = uiState.liveAudio,
                                onNavigate = { screen ->
                                    if (screen == AppScreen.RADIO) viewModel.openRadio(autoStart = true)
                                    else viewModel.navigateTo(screen)
                                }
                            )
                            AppScreen.RADIO -> RadioScreen(
                                player = playerState,
                                liveAudio = uiState.liveAudio,
                                radioTracks = uiState.radioTracks,
                                listenerCount = uiState.radioListenerCount,
                                onPlayRadioOrLive = { force -> viewModel.playRadioOrLive(force) },
                                onTogglePlayPause = { viewModel.radioController.togglePlayPause() },
                                onPlaySpecificTrack = { track ->
                                    viewModel.playOnDemandTrack(track, PlaybackMode.RADIO)
                                },
                                onVolumeChange = { vol -> viewModel.radioController.setVolume(vol) },
                                onToggleMute = { viewModel.radioController.toggleMute() },
                                onBackHome = { viewModel.navigateTo(AppScreen.HOME, checkGuestGate = false) },
                                onOpenPlaylist = { viewModel.navigateTo(AppScreen.PLAYLIST) }
                            )
                            AppScreen.WATCH_LIVE -> WatchLiveScreen(
                                liveVideo = uiState.liveVideo,
                                liveChatConfig = uiState.liveChatConfig,
                                viewerCount = uiState.videoViewerCount,
                                chatMessages = uiState.liveChat,
                                reactions = uiState.liveReactions,
                                isLoggedIn = uiState.profile.isLoggedIn,
                                isFullscreen = isVideoFullscreenState,
                                onFullscreenChanged = { isVideoFullscreenState = it },
                                onPresenceChanged = { active -> viewModel.setVideoWatchingPresence(active) },
                                onPauseAudioForVideo = { viewModel.pauseAudioForVideo() },
                                onSendMessage = { txt -> viewModel.sendLiveChatMessage(txt) },
                                onSendReaction = { emoji -> viewModel.sendLiveReaction(emoji) },
                                onOpenAuth = { viewModel.openAuthSheet(isSignup = false) },
                                onNavigateToRadio = {
                                    viewModel.playRadioOrLive(false)
                                    viewModel.navigateTo(AppScreen.RADIO, checkGuestGate = false)
                                },
                                onBackHome = { viewModel.navigateTo(AppScreen.HOME, checkGuestGate = false) }
                            )
                            AppScreen.LIBRARY -> LibraryScreen(
                                radioTracks = uiState.radioTracks,
                                videoTracks = uiState.videoTracks,
                                outlines = uiState.outlines,
                                isLoading = uiState.isLoadingMedia,
                                player = playerState,
                                onRefresh = { viewModel.refreshMediaLibrary() },
                                onPlayAudio = { track -> viewModel.playOnDemandTrack(track, PlaybackMode.LIBRARY) },
                                onPauseAudioForVideo = { viewModel.pauseAudioForVideo() }
                            )
                            AppScreen.DOCTRINE -> DoctrineScreen(
                                doctrines = uiState.doctrines,
                                onOpenBibleRef = { ref -> viewModel.openBibleReference(ref) },
                                onBackHome = { viewModel.navigateTo(AppScreen.HOME, checkGuestGate = false) }
                            )
                            AppScreen.GIVING -> GivingScreen(
                                onBackHome = { viewModel.navigateTo(AppScreen.HOME, checkGuestGate = false) }
                            )
                            AppScreen.HYMNS -> HymnsScreen(
                                hymns = uiState.hymns,
                                player = playerState,
                                onPlayHymn = { hymn -> viewModel.playHymn(hymn) },
                                onTogglePlayPause = { viewModel.radioController.togglePlayPause() },
                                onBackHome = { viewModel.navigateTo(AppScreen.HOME, checkGuestGate = false) }
                            )
                            AppScreen.SEARCH -> SearchScreen(
                                radioTracks = uiState.radioTracks,
                                videoTracks = uiState.videoTracks,
                                hymns = uiState.hymns,
                                onPlayAudio = { track -> viewModel.playOnDemandTrack(track, PlaybackMode.LIBRARY) },
                                onPlayHymn = { hymn -> viewModel.playHymn(hymn) },
                                onPauseAudioForVideo = { viewModel.pauseAudioForVideo() }
                            )
                            AppScreen.BIBLE -> BibleScreen(
                                books = uiState.bibleBooks,
                                selectedBook = uiState.selectedBibleBook,
                                selectedChapter = uiState.selectedBibleChapter,
                                highlightVerse = uiState.selectedBibleHighlightVerse,
                                chaptersMap = uiState.bibleChapters,
                                inChapterView = uiState.bibleInChapterView,
                                fontSizeSp = uiState.bibleFontSizeSp,
                                onSelectBook = { b -> viewModel.selectBibleBook(b) },
                                onSelectChapter = { ch -> viewModel.selectBibleChapter(ch) },
                                onExitChapterView = { viewModel.exitBibleChapterView() },
                                onAdjustFontSize = { delta -> viewModel.adjustBibleFontSize(delta) },
                                onShowToast = { msg -> viewModel.showToast(msg) }
                            )
                            AppScreen.PLAYLIST -> PlaylistScreen(
                                radioTracks = uiState.radioTracks,
                                recentlyPlayed = uiState.recentlyPlayed,
                                player = playerState,
                                onPlayTrack = { track -> viewModel.playOnDemandTrack(track, PlaybackMode.PLAYLIST) },
                                onOpenHymns = { viewModel.navigateTo(AppScreen.HYMNS, checkGuestGate = false) }
                            )
                            AppScreen.ACCOUNT -> AccountScreen(
                                profile = uiState.profile,
                                departments = uiState.departments,
                                deptApplications = uiState.deptApplications,
                                activeDeptChatId = uiState.activeDeptChatId,
                                deptMessages = uiState.deptMessages,
                                cellLocations = uiState.cellLocations,
                                supportTickets = uiState.supportTickets,
                                keepAliveMinimized = uiState.keepAliveMinimized,
                                lockscreenDockEnabled = uiState.lockscreenDockEnabled,
                                notificationsGranted = uiState.notificationsGranted,
                                batteryOptimizationIgnored = uiState.batteryOptimizationIgnored,
                                onOpenAuth = { signup -> viewModel.openAuthSheet(signup) },
                                onSignOut = { viewModel.signOut() },
                                onApplyDept = { id -> viewModel.applyForDepartment(id) },
                                onOpenDeptChat = { id -> viewModel.openDeptChat(id) },
                                onCloseDeptChat = { viewModel.closeDeptChat() },
                                onSendDeptMessage = { id, txt -> viewModel.sendDeptMessage(id, txt) },
                                onSubmitSupport = { kind, details -> viewModel.submitSupportTicket(kind, details) },
                                onToggleKeepAlive = { enabled -> viewModel.setKeepAliveMinimized(enabled) },
                                onToggleLockscreenDock = { enabled -> viewModel.setLockscreenDockEnabled(enabled) },
                                onRequestNotificationPermission = { requestNotificationsOrOpenSettings() },
                                onRequestBatteryOptimizationExemption = { requestBatteryOptimizationExemption() },
                                availableUpdateVersion = uiState.availableUpdate?.versionName,
                                onCheckForUpdates = { viewModel.checkForAppUpdates(manual = true) }
                            )
                        }
                        }
                    }
                }

                val dialogUpdate = uiState.availableUpdate
                if (uiState.showUpdateDialog && dialogUpdate != null) {
                    org.dclmosun2.app.ui.components.AppUpdateDialog(
                        release = dialogUpdate,
                        downloading = uiState.updateDownloading,
                        progress = uiState.updateDownloadProgress,
                        downloadedReady = !uiState.downloadedApkPath.isNullOrBlank(),
                        errorMessage = uiState.updateError,
                        onStartUpdate = {
                            viewModel.startApkDownloadAndInstall { apkFile ->
                                handleApkInstallReady(apkFile)
                            }
                        },
                        onDismiss = { viewModel.dismissUpdateDialog() }
                    )
                }

                val gated = uiState.gatedFeatureTitle
                if (gated != null) {
                    GuestGatedDialog(
                        featureTitle = gated,
                        onSignInClick = { viewModel.openAuthSheet(isSignup = false) },
                        onDismiss = { viewModel.dismissGuestGate() }
                    )
                }

                if (uiState.authSheetOpen) {
                    AuthBottomSheet(
                        initialSignup = uiState.authInitialSignup,
                        isLoading = uiState.isLoadingAuth,
                        errorMessage = uiState.authError,
                        onSignIn = { phone -> viewModel.signInByPhone(phone) },
                        onSignUp = { fn, ln, ph, reg, grp, avatar ->
                            viewModel.signUpMember(fn, ln, ph, reg, grp, avatar)
                        },
                        onDismiss = { viewModel.closeAuthSheet() }
                    )
                }
            }
        }
    }

    private var pendingInstallApkFile: java.io.File? = null

    override fun onResume() {
        super.onResume()
        refreshPermissionStates()
        val pendingFile = pendingInstallApkFile
        if (pendingFile != null && org.dclmosun2.app.update.AppUpdater.canRequestPackageInstalls(this)) {
            pendingInstallApkFile = null
            handleApkInstallReady(pendingFile)
        }
    }

    private fun handleApkInstallReady(apkFile: java.io.File) {
        if (!apkFile.exists()) {
            viewModel.showToast("Update file not found. Please tap Update Now again.")
            return
        }
        if (!org.dclmosun2.app.update.AppUpdater.canRequestPackageInstalls(this)) {
            pendingInstallApkFile = apkFile
            viewModel.showToast("Allow 'Install unknown apps' once, then return to install v${uiStateVersionLabel()}.")
            runCatching {
                startActivity(org.dclmosun2.app.update.AppUpdater.buildInstallPermissionIntent(this))
            }.onFailure {
                pendingInstallApkFile = null
                viewModel.showToast("Unable to open Android install permission settings.")
            }
            return
        }
        org.dclmosun2.app.update.AppUpdater.launchApkInstall(this, apkFile).onFailure { err ->
            viewModel.showToast(err.message ?: "Could not launch APK installer.")
        }
    }

    private fun uiStateVersionLabel(): String =
        viewModel.uiState.value.availableUpdate?.versionName ?: org.dclmosun2.app.BuildConfig.VERSION_NAME

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations && !viewModel.uiState.value.keepAliveMinimized) {
            viewModel.radioController.stopSession()
        }
    }

    private fun refreshPermissionStates() {
        viewModel.updateSystemPermissionsStatus(
            notificationsGranted = hasNotificationPermission(),
            batteryIgnored = isIgnoringBatteryOptimizations()
        )
    }

    private fun hasNotificationPermission(): Boolean {
        val channelAllowed = NotificationManagerCompat.from(this).areNotificationsEnabled()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            channelAllowed && ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            channelAllowed
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        val pm = getSystemService(POWER_SERVICE) as? PowerManager ?: return true
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    private fun requestNotificationsOrOpenSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            if (shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                // Could be first check or user picked Don't ask again; try launcher, and provide settings fallback
                runCatching {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }.onFailure {
                    viewModel.openNotificationSettings()
                }
            }
        } else {
            viewModel.openNotificationSettings()
        }
    }

    @SuppressLint("BatteryLife")
    private fun requestBatteryOptimizationExemption() {
        if (isIgnoringBatteryOptimizations()) {
            viewModel.showToast("Background radio permission is already active.")
            return
        }
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:$packageName")
        }
        runCatching {
            batteryOptimizationLauncher.launch(intent)
        }.onFailure {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            runCatching { startActivity(fallback) }
        }
    }
}
