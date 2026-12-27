package org.dclmosun2.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AccountTree
import androidx.compose.material.icons.rounded.BatteryFull
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.ManageAccounts
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MarkEmailRead
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.dclmosun2.app.data.CellLocation
import org.dclmosun2.app.data.DepartmentItem
import org.dclmosun2.app.data.DeptApplicationItem
import org.dclmosun2.app.data.DeptMessage
import org.dclmosun2.app.data.SupportTicket
import org.dclmosun2.app.data.UserProfile
import org.dclmosun2.app.ui.components.DclmSmartImage
import org.dclmosun2.app.ui.theme.DclmColors

@Composable
fun AccountScreen(
    profile: UserProfile,
    departments: List<DepartmentItem>,
    deptApplications: List<DeptApplicationItem>,
    activeDeptChatId: String?,
    deptMessages: List<DeptMessage>,
    cellLocations: List<CellLocation>,
    supportTickets: List<SupportTicket>,
    keepAliveMinimized: Boolean,
    lockscreenDockEnabled: Boolean,
    notificationsGranted: Boolean,
    batteryOptimizationIgnored: Boolean,
    onOpenAuth: (signup: Boolean) -> Unit,
    onSignOut: () -> Unit,
    onApplyDept: (String) -> Unit,
    onOpenDeptChat: (String) -> Unit,
    onCloseDeptChat: () -> Unit,
    onSendDeptMessage: (String, String) -> Unit,
    onSubmitSupport: (issueType: String, details: String) -> Unit,
    onToggleKeepAlive: (Boolean) -> Unit,
    onToggleLockscreenDock: (Boolean) -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onRequestBatteryOptimizationExemption: () -> Unit,
    availableUpdateVersion: String? = null,
    onCheckForUpdates: () -> Unit = {}
) {
    val context = LocalContext.current
    var showProfileDialog by remember { mutableStateOf(false) }
    var showCellLocator by remember { mutableStateOf(false) }
    var showWorkforce by remember { mutableStateOf(false) }
    var showSupport by remember { mutableStateOf(false) }
    var showPrivacy by remember { mutableStateOf(false) }
    var showTerms by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(DclmColors.BackgroundRadialTop, DclmColors.BackgroundDeep)
                )
            )
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Website .profile-summary-card
        Surface(
            color = Color.Transparent,
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)),
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .background(
                        Brush.linearGradient(
                            colors = listOf(Color(0xFF162F4C), Color(0xFF0A1B2D))
                        )
                    )
                    .padding(20.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .size(65.dp)
                        .clip(CircleShape)
                        .background(Color(0xFF0A1628))
                        .border(3.dp, DclmColors.EmeraldAccent, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    DclmSmartImage(
                        source = if (profile.isLoggedIn) profile.profileImage else "",
                        contentDescription = "Avatar",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize(),
                        fallback = {
                            Icon(Icons.Rounded.Person, contentDescription = null, tint = DclmColors.TextSecondary, modifier = Modifier.size(34.dp))
                        }
                    )
                }
                Spacer(modifier = Modifier.width(18.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (profile.isLoggedIn) "${profile.firstName} ${profile.lastName}".trim() else "Guest User",
                        color = Color.White,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(modifier = Modifier.height(5.dp))
                    Surface(
                        color = DclmColors.EmeraldAccent.copy(alpha = 0.15f),
                        shape = RoundedCornerShape(20.dp)
                    ) {
                        Text(
                            text = if (profile.isLoggedIn) (if (profile.isAdmin) "Admin Member" else "Verified Member") else "Visitor",
                            color = DclmColors.EmeraldAccent,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.LocationOn, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(13.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (profile.isLoggedIn && profile.region.isNotBlank()) "DCLM ${profile.region}" else "DCLM Osun State II",
                            color = DclmColors.TextSecondary,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        // Website .options-menu-list
        Surface(
            color = DclmColors.CardDark,
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.05f)),
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                WebsiteMenuRow(
                    icon = Icons.Rounded.ManageAccounts,
                    iconColor = DclmColors.EmeraldAccent,
                    title = "Basic Profile Details",
                    onClick = {
                        if (profile.isLoggedIn) showProfileDialog = true else onOpenAuth(false)
                    }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.LocationOn,
                    iconColor = DclmColors.CyanAccent,
                    title = "Cell Fellowship Locator",
                    onClick = { showCellLocator = true }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.AccountTree,
                    iconColor = DclmColors.CyanAccent,
                    title = "Workforce Departments",
                    onClick = { showWorkforce = true }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.Security,
                    iconColor = DclmColors.CyanAccent,
                    title = "Privacy Policy",
                    onClick = { showPrivacy = true }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.Description,
                    iconColor = DclmColors.PurpleAccent,
                    title = "Terms & Conditions",
                    onClick = { showTerms = true }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.MarkEmailRead,
                    iconColor = Color(0xFFFB923C),
                    title = "Contact Support Desk",
                    onClick = { showSupport = true }
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.NotificationsActive,
                    iconColor = Color(0xFF00D2FF),
                    title = "Background Radio & Lock-Screen Notifications",
                    statusPillText = if (notificationsGranted) "Active" else "Enable",
                    statusPillGranted = notificationsGranted,
                    onClick = onRequestNotificationPermission
                )
                MenuDivider()
                WebsiteMenuRow(
                    icon = Icons.Rounded.BatteryFull,
                    iconColor = DclmColors.EmeraldAccent,
                    title = "Allow App to Run in Background",
                    statusPillText = if (batteryOptimizationIgnored) "Unrestricted" else "Allow",
                    statusPillGranted = batteryOptimizationIgnored,
                    onClick = onRequestBatteryOptimizationExemption
                )
                MenuDivider()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Radio, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(19.dp))
                    Spacer(modifier = Modifier.width(12.dp))
                    Text("Keep Playing Radio on Back Press", color = DclmColors.TextLight, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Switch(
                        checked = keepAliveMinimized,
                        onCheckedChange = onToggleKeepAlive,
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = DclmColors.CyanAccent)
                    )
                }
            }
        }

        // Website Auth / Sign Out button matching #account-signup-btn and #account-logout-btn
        if (profile.isLoggedIn) {
            Surface(
                color = DclmColors.CoralAccent.copy(alpha = 0.08f),
                border = BorderStroke(1.dp, DclmColors.CoralAccent.copy(alpha = 0.22f)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(onClick = onSignOut)
            ) {
                Row(
                    modifier = Modifier.padding(13.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, tint = DclmColors.CoralLight, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Sign Out from Account", color = DclmColors.CoralLight, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
            }
        } else {
            Surface(
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable { onOpenAuth(true) }
            ) {
                Row(
                    modifier = Modifier
                        .background(
                            Brush.linearGradient(
                                colors = listOf(DclmColors.PurpleAccent, DclmColors.PurpleDeep)
                            )
                        )
                        .padding(13.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.PersonAdd, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Join Community (Sign Up / Log In)", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        // Website .app-version-container + Check Updates
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 6.dp, bottom = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Surface(
                color = if (availableUpdateVersion != null) {
                    DclmColors.EmeraldAccent.copy(alpha = 0.16f)
                } else {
                    DclmColors.CyanAccent.copy(alpha = 0.08f)
                },
                border = BorderStroke(
                    1.dp,
                    if (availableUpdateVersion != null) DclmColors.EmeraldAccent.copy(alpha = 0.55f)
                    else DclmColors.CyanAccent.copy(alpha = 0.20f)
                ),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(20.dp))
                    .clickable { onCheckForUpdates() }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Code, contentDescription = null, tint = if (availableUpdateVersion != null) DclmColors.EmeraldAccent else DclmColors.CyanAccent, modifier = Modifier.size(13.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (availableUpdateVersion != null) {
                            "Update v$availableUpdateVersion Ready • Tap to Install"
                        } else {
                            "App v${org.dclmosun2.app.BuildConfig.VERSION_NAME} • Check for Updates"
                        },
                        color = if (availableUpdateVersion != null) DclmColors.EmeraldAccent else DclmColors.CyanAccent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }

    if (showProfileDialog) {
        AlertDialog(
            onDismissRequest = { showProfileDialog = false },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = Color.White,
            textContentColor = DclmColors.TextSecondary,
            title = { Text("Member Profile", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .size(80.dp)
                            .align(Alignment.CenterHorizontally)
                            .clip(CircleShape)
                            .background(Color(0xFF0A1628))
                            .border(3.dp, DclmColors.EmeraldAccent, CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        DclmSmartImage(
                            source = if (profile.isLoggedIn) profile.profileImage else "",
                            contentDescription = "Member Avatar",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.matchParentSize(),
                            fallback = {
                                Icon(Icons.Rounded.Person, contentDescription = null, tint = DclmColors.TextSecondary, modifier = Modifier.size(40.dp))
                            }
                        )
                    }
                    Text("Name: ${profile.firstName} ${profile.lastName}", color = Color.White)
                    Text("Phone: ${profile.phone}", color = Color.White)
                    Text("Region: ${profile.region.ifBlank { "Osun State II" }}", color = Color.White)
                    Text("District / Group: ${profile.group.ifBlank { "Not specified" }}", color = Color.White)
                }
            },
            confirmButton = {
                TextButton(onClick = { showProfileDialog = false }) {
                    Text("Done", color = DclmColors.CyanAccent, fontWeight = FontWeight.Bold)
                }
            }
        )
    }

    if (showCellLocator) {
        var cellQuery by remember { mutableStateOf("") }
        val filteredCells = remember(cellLocations, cellQuery) {
            val q = cellQuery.trim()
            if (q.isEmpty()) cellLocations
            else cellLocations.filter {
                it.name.contains(q, true) || it.address.contains(q, true) || it.region.contains(q, true)
            }
        }
        AlertDialog(
            onDismissRequest = { showCellLocator = false },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = Color.White,
            title = { Text("Osun II Cell Locator", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(modifier = Modifier.height(380.dp)) {
                    OutlinedTextField(
                        value = cellQuery,
                        onValueChange = { cellQuery = it },
                        placeholder = { Text("Search area or region...", color = DclmColors.TextMuted) },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = DclmColors.CyanAccent,
                            unfocusedBorderColor = Color.White.copy(alpha = 0.08f),
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    if (filteredCells.isEmpty()) {
                        Box(modifier = Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                            Text("No cell locations found for this search.", color = DclmColors.TextMuted)
                        }
                    } else {
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(filteredCells, key = { it.id }) { cell ->
                                Surface(
                                    color = DclmColors.CardDark,
                                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(cell.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text(cell.address, color = DclmColors.TextSecondary, fontSize = 12.sp)
                                        Text("${cell.region} • ${cell.meetingSchedule}", color = DclmColors.CyanAccent, fontSize = 11.sp)
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (cell.leaderPhone.isNotBlank()) {
                                                TextButton(onClick = {
                                                    runCatching {
                                                        context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${cell.leaderPhone}")))
                                                    }
                                                }) {
                                                    Icon(Icons.Rounded.Call, contentDescription = null, modifier = Modifier.size(14.dp), tint = DclmColors.EmeraldAccent)
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text("Call Leader", color = DclmColors.EmeraldAccent, fontSize = 12.sp)
                                                }
                                            }
                                            TextButton(onClick = {
                                                val geoUri = if (cell.latitude != null && cell.longitude != null) {
                                                    Uri.parse("geo:${cell.latitude},${cell.longitude}?q=${Uri.encode(cell.address)}")
                                                } else {
                                                    Uri.parse("geo:0,0?q=${Uri.encode("${cell.name} ${cell.address} Osun")}")
                                                }
                                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, geoUri)) }
                                            }) {
                                                Icon(Icons.Rounded.Map, contentDescription = null, modifier = Modifier.size(14.dp), tint = DclmColors.CyanAccent)
                                                Spacer(modifier = Modifier.width(4.dp))
                                                Text("Directions", color = DclmColors.CyanAccent, fontSize = 12.sp)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showCellLocator = false }) {
                    Text("Close", color = DclmColors.CyanAccent)
                }
            }
        )
    }

    if (showWorkforce) {
        AlertDialog(
            onDismissRequest = {
                onCloseDeptChat()
                showWorkforce = false
            },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = Color.White,
            title = {
                Text(
                    text = if (activeDeptChatId != null) "Unit Discussion Desk" else "Workforce Departments",
                    fontWeight = FontWeight.ExtraBold
                )
            },
            text = {
                if (activeDeptChatId != null) {
                    var msgInput by remember { mutableStateOf("") }
                    Column(modifier = Modifier.height(380.dp)) {
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            items(deptMessages, key = { it.id }) { m ->
                                Surface(
                                    color = if (m.isAdmin) DclmColors.CyanAccent.copy(alpha = 0.14f) else DclmColors.CardDark,
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(8.dp)) {
                                        Text(m.senderName, color = DclmColors.CyanAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        Text(m.text, color = Color.White, fontSize = 13.sp)
                                    }
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = msgInput,
                                onValueChange = { msgInput = it },
                                placeholder = { Text("Message unit leader...", fontSize = 12.sp) },
                                singleLine = true,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = DclmColors.CyanAccent,
                                    unfocusedBorderColor = Color.White.copy(alpha = 0.08f),
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White
                                ),
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = {
                                if (msgInput.isNotBlank()) {
                                    onSendDeptMessage(activeDeptChatId, msgInput)
                                    msgInput = ""
                                }
                            }) {
                                Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = DclmColors.CyanAccent)
                            }
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.height(380.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (departments.isEmpty()) {
                            item { Text("No workforce units configured yet.", color = DclmColors.TextMuted) }
                        } else {
                            items(departments, key = { it.id }) { dept ->
                                val appStatus = deptApplications.firstOrNull { it.departmentId == dept.id }?.status
                                Surface(
                                    color = DclmColors.CardDark,
                                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.06f)),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(dept.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                        Text(dept.description, color = DclmColors.TextSecondary, fontSize = 12.sp)
                                        if (dept.leaderName.isNotBlank() || dept.meetingSchedule.isNotBlank()) {
                                            Text("${dept.leaderName} • ${dept.meetingSchedule}", color = DclmColors.CyanAccent, fontSize = 11.sp)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                                            if (appStatus == null) {
                                                Button(
                                                    onClick = { onApplyDept(dept.id) },
                                                    colors = ButtonDefaults.buttonColors(containerColor = DclmColors.PurpleAccent, contentColor = Color.White),
                                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                                ) {
                                                    Text("Apply to Join", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                                }
                                            } else {
                                                Surface(color = DclmColors.EmeraldAccent.copy(alpha = 0.18f), shape = RoundedCornerShape(8.dp)) {
                                                    Text(
                                                        text = "Status: ${appStatus.uppercase()}",
                                                        color = DclmColors.EmeraldAccent,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                                    )
                                                }
                                            }
                                            if (profile.isLoggedIn) {
                                                TextButton(onClick = { onOpenDeptChat(dept.id) }) {
                                                    Icon(Icons.AutoMirrored.Rounded.Chat, contentDescription = null, modifier = Modifier.size(14.dp), tint = DclmColors.CyanAccent)
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text("Unit Chat", color = DclmColors.CyanAccent, fontSize = 12.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (activeDeptChatId != null) onCloseDeptChat() else showWorkforce = false
                }) {
                    Text(if (activeDeptChatId != null) "Back to Units" else "Close", color = DclmColors.CyanAccent)
                }
            }
        )
    }

    if (showSupport) {
        var issueType by remember { mutableStateOf("Technical Issue") }
        var details by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showSupport = false },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = Color.White,
            title = { Text("Support & Prayer Desk", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Technical Issue", "Prayer Request", "Feedback").forEach { kind ->
                            val selected = issueType == kind
                            Surface(
                                color = if (selected) DclmColors.CyanAccent.copy(alpha = 0.2f) else DclmColors.CardDark,
                                border = BorderStroke(1.dp, if (selected) DclmColors.CyanAccent else Color.White.copy(alpha = 0.08f)),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.clickable { issueType = kind }
                            ) {
                                Text(
                                    text = kind,
                                    color = if (selected) DclmColors.CyanAccent else DclmColors.TextSecondary,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = details,
                        onValueChange = { details = it },
                        placeholder = { Text("Describe your request or issue...", color = DclmColors.TextMuted) },
                        minLines = 3,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = DclmColors.CyanAccent,
                            unfocusedBorderColor = Color.White.copy(alpha = 0.08f),
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = {
                            onSubmitSupport(issueType, details)
                            details = ""
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = DclmColors.CyanAccent, contentColor = Color(0xFF02101F)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Submit Request", fontWeight = FontWeight.Bold)
                    }

                    if (supportTickets.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("YOUR PREVIOUS TICKETS", color = DclmColors.TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        supportTickets.forEach { t ->
                            Surface(color = DclmColors.CardDark, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(8.dp)) {
                                    Text("${t.issueType} (${t.status})", color = DclmColors.CyanAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    Text(t.details, color = Color.White, fontSize = 12.sp)
                                    if (t.reply.isNotBlank()) {
                                        Text("Reply: ${t.reply}", color = DclmColors.EmeraldAccent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSupport = false }) {
                    Text("Close", color = DclmColors.TextSecondary)
                }
            }
        )
    }

    if (showPrivacy) {
        SimpleInfoDialog(
            title = "Privacy Policy",
            body = "DCLM Osun State II stores only your chosen profile details (name, phone number, region, district/group) in Supabase solely for member identification, workforce applications, fellowship chat, and listening history. Audio permissions and notification services operate strictly to maintain uninterrupted radio playback.",
            onDismiss = { showPrivacy = false }
        )
    }

    if (showTerms) {
        SimpleInfoDialog(
            title = "Terms & Conditions",
            body = "This digital sanctuary application is provided by Deeper Life Bible Church, Osun State II, for spiritual edification, live broadcasts, offline KJV Bible study, Gospel Hymns, and Bible Doctrine teachings.",
            onDismiss = { showTerms = false }
        )
    }
}

@Composable
private fun MenuDivider() {
    HorizontalDivider(color = Color.White.copy(alpha = 0.05f), thickness = 1.dp)
}

@Composable
private fun WebsiteMenuRow(
    icon: ImageVector,
    iconColor: Color,
    title: String,
    statusPillText: String? = null,
    statusPillGranted: Boolean = false,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = iconColor, modifier = Modifier.size(19.dp))
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = title,
            color = DclmColors.TextLight,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f)
        )
        if (statusPillText != null) {
            Surface(
                color = if (statusPillGranted) DclmColors.EmeraldAccent.copy(alpha = 0.16f) else Color.White.copy(alpha = 0.08f),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.padding(end = 8.dp)
            ) {
                Text(
                    text = statusPillText,
                    color = if (statusPillGranted) DclmColors.EmeraldAccent else Color.White.copy(alpha = 0.78f),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp)
                )
            }
        }
        Icon(
            Icons.AutoMirrored.Rounded.KeyboardArrowRight,
            contentDescription = null,
            tint = Color(0xFF475569),
            modifier = Modifier.size(16.dp)
        )
    }
}

@Composable
private fun SimpleInfoDialog(title: String, body: String, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = DclmColors.SurfaceDark,
        titleContentColor = Color.White,
        textContentColor = DclmColors.TextSecondary,
        title = { Text(title, fontWeight = FontWeight.ExtraBold) },
        text = { Text(body, fontSize = 13.sp, lineHeight = 20.sp) },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("OK", color = DclmColors.CyanAccent, fontWeight = FontWeight.Bold)
            }
        }
    )
}
