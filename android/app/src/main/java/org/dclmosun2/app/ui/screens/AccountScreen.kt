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
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.SupportAgent
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import org.dclmosun2.app.data.CellLocation
import org.dclmosun2.app.data.DepartmentItem
import org.dclmosun2.app.data.DeptApplicationItem
import org.dclmosun2.app.data.DeptMessage
import org.dclmosun2.app.data.SupportTicket
import org.dclmosun2.app.data.UserProfile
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
    onRequestBatteryOptimizationExemption: () -> Unit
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
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Profile Header Card
        Surface(
            color = DclmColors.CardDark,
            border = BorderStroke(1.dp, DclmColors.CyanAccent.copy(alpha = 0.25f)),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .clip(CircleShape)
                            .background(DclmColors.SurfaceDark)
                            .border(1.5.dp, DclmColors.CyanAccent.copy(alpha = 0.5f), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        if (profile.isLoggedIn && profile.profileImage.isNotBlank()) {
                            AsyncImage(
                                model = profile.profileImage,
                                contentDescription = "Avatar",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.matchParentSize()
                            )
                        } else {
                            Icon(Icons.Rounded.Person, contentDescription = null, tint = DclmColors.CyanAccent, modifier = Modifier.size(30.dp))
                        }
                    }
                    Spacer(modifier = Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (profile.isLoggedIn) "${profile.firstName} ${profile.lastName}".trim() else "Guest Worshipper",
                            color = DclmColors.TextPrimary,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Text(
                            text = if (profile.isLoggedIn) "${profile.phone} • ${profile.region.ifBlank { "Osun State II" }}"
                            else "Sign in to unlock Library, Playlist & Member services",
                            color = DclmColors.TextSecondary,
                            fontSize = 12.sp
                        )
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))

                if (!profile.isLoggedIn) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = { onOpenAuth(false) },
                            colors = ButtonDefaults.buttonColors(containerColor = DclmColors.CyanAccent, contentColor = Color(0xFF02101F)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Sign In", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { onOpenAuth(true) },
                            border = BorderStroke(1.dp, DclmColors.EmeraldAccent),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Create Account", color = DclmColors.EmeraldAccent, fontWeight = FontWeight.Bold)
                        }
                    }
                } else {
                    OutlinedButton(
                        onClick = { showProfileDialog = true },
                        border = BorderStroke(1.dp, DclmColors.CyanAccent.copy(alpha = 0.5f)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("View Member Profile Details", color = DclmColors.CyanAccent, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // Background & Notification Controls (CRITICAL FOR ANDROID RELIABILITY)
        Text(
            text = "BACKGROUND RADIO & PERMISSIONS",
            color = DclmColors.TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.8.sp
        )
        Surface(
            color = DclmColors.CardDark,
            border = BorderStroke(1.dp, DclmColors.CardBorder),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                AccountPermissionRow(
                    icon = Icons.Rounded.NotificationsActive,
                    accent = DclmColors.CyanAccent,
                    title = "Lock-Screen & Notification Controls",
                    subtitle = "Show live radio player on lock screen even when screen is off",
                    granted = notificationsGranted,
                    actionLabel = if (notificationsGranted) "Active" else "Enable",
                    onClick = onRequestNotificationPermission
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountPermissionRow(
                    icon = Icons.Rounded.BatteryChargingFull,
                    accent = DclmColors.EmeraldAccent,
                    title = "Allow App to Run in Background",
                    subtitle = "Prevent Android battery saver from closing audio when minimized",
                    granted = batteryOptimizationIgnored,
                    actionLabel = if (batteryOptimizationIgnored) "Unrestricted" else "Allow",
                    onClick = onRequestBatteryOptimizationExemption
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountSwitchRow(
                    icon = Icons.Rounded.Radio,
                    accent = DclmColors.TealAccent,
                    title = "Keep Playing on Minimize / Back",
                    subtitle = "Continue live stream seamlessly when switching apps",
                    checked = keepAliveMinimized,
                    onCheckedChange = onToggleKeepAlive
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountSwitchRow(
                    icon = Icons.Rounded.CheckCircle,
                    accent = DclmColors.PurpleAccent,
                    title = "Media Session Dock",
                    subtitle = "Sync play/pause controls with Bluetooth headsets & car audio",
                    checked = lockscreenDockEnabled,
                    onCheckedChange = onToggleLockscreenDock
                )
            }
        }

        // Church Community Services
        Text(
            text = "CHURCH SERVICES & COMMUNITY",
            color = DclmColors.TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.8.sp
        )
        Surface(
            color = DclmColors.CardDark,
            border = BorderStroke(1.dp, DclmColors.CardBorder),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                AccountActionRow(
                    icon = Icons.Rounded.LocationOn,
                    accent = DclmColors.CoralAccent,
                    title = "House Fellowship / Cell Locator",
                    subtitle = "Find the nearest DCLM cell in Osun State II",
                    onClick = { showCellLocator = true }
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountActionRow(
                    icon = Icons.Rounded.Groups,
                    accent = DclmColors.PurpleAccent,
                    title = "Church Workforce & Units",
                    subtitle = "Join Choir, Ushering, Media, Evangelism & Unit chat",
                    onClick = { showWorkforce = true }
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountActionRow(
                    icon = Icons.Rounded.SupportAgent,
                    accent = DclmColors.CyanAccent,
                    title = "Support & Prayer Desk",
                    subtitle = "Contact Media Desk or submit a prayer request",
                    onClick = { showSupport = true }
                )
            }
        }

        // Legal & Sign out
        Surface(
            color = DclmColors.CardDark,
            border = BorderStroke(1.dp, DclmColors.CardBorder),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                AccountActionRow(
                    icon = Icons.Rounded.PrivacyTip,
                    accent = DclmColors.TextSecondary,
                    title = "Privacy Policy",
                    subtitle = "How your phone & member records are protected",
                    onClick = { showPrivacy = true }
                )
                HorizontalDivider(color = DclmColors.CardBorder)
                AccountActionRow(
                    icon = Icons.Rounded.Gavel,
                    accent = DclmColors.TextSecondary,
                    title = "Terms of Service",
                    subtitle = "Digital sanctuary guidelines",
                    onClick = { showTerms = true }
                )
                if (profile.isLoggedIn) {
                    HorizontalDivider(color = DclmColors.CardBorder)
                    AccountActionRow(
                        icon = Icons.AutoMirrored.Rounded.Logout,
                        accent = DclmColors.CoralAccent,
                        title = "Sign Out",
                        subtitle = "Log out of your member profile on this device",
                        onClick = onSignOut
                    )
                }
            }
        }
    }

    if (showProfileDialog) {
        AlertDialog(
            onDismissRequest = { showProfileDialog = false },
            containerColor = DclmColors.SurfaceDark,
            titleContentColor = DclmColors.TextPrimary,
            textContentColor = DclmColors.TextSecondary,
            title = { Text("Member Profile", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Name: ${profile.firstName} ${profile.lastName}", color = DclmColors.TextPrimary)
                    Text("Phone: ${profile.phone}", color = DclmColors.TextPrimary)
                    Text("Region: ${profile.region.ifBlank { "Osun State II" }}", color = DclmColors.TextPrimary)
                    Text("District / Group: ${profile.group.ifBlank { "Not specified" }}", color = DclmColors.TextPrimary)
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
            titleContentColor = DclmColors.TextPrimary,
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
                            unfocusedBorderColor = DclmColors.CardBorder,
                            focusedTextColor = DclmColors.TextPrimary,
                            unfocusedTextColor = DclmColors.TextPrimary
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
                                    border = BorderStroke(1.dp, DclmColors.CardBorder),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(cell.name, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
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
                                                runCatching {
                                                    context.startActivity(Intent(Intent.ACTION_VIEW, geoUri))
                                                }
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
            titleContentColor = DclmColors.TextPrimary,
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
                                        Text(m.text, color = DclmColors.TextPrimary, fontSize = 13.sp)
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
                                    unfocusedBorderColor = DclmColors.CardBorder,
                                    focusedTextColor = DclmColors.TextPrimary,
                                    unfocusedTextColor = DclmColors.TextPrimary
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
                            item {
                                Text("No workforce units configured yet.", color = DclmColors.TextMuted)
                            }
                        } else {
                            items(departments, key = { it.id }) { dept ->
                                val appStatus = deptApplications.firstOrNull { it.departmentId == dept.id }?.status
                                Surface(
                                    color = DclmColors.CardDark,
                                    border = BorderStroke(1.dp, DclmColors.CardBorder),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(dept.name, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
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
                                                Surface(
                                                    color = DclmColors.EmeraldAccent.copy(alpha = 0.18f),
                                                    shape = RoundedCornerShape(8.dp)
                                                ) {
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
            titleContentColor = DclmColors.TextPrimary,
            title = { Text("Support & Prayer Desk", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Technical Issue", "Prayer Request", "Feedback").forEach { kind ->
                            val selected = issueType == kind
                            Surface(
                                color = if (selected) DclmColors.CyanAccent.copy(alpha = 0.2f) else DclmColors.CardDark,
                                border = BorderStroke(1.dp, if (selected) DclmColors.CyanAccent else DclmColors.CardBorder),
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
                            unfocusedBorderColor = DclmColors.CardBorder,
                            focusedTextColor = DclmColors.TextPrimary,
                            unfocusedTextColor = DclmColors.TextPrimary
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
                                    Text(t.details, color = DclmColors.TextPrimary, fontSize = 12.sp)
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
            title = "Terms of Service",
            body = "This digital sanctuary application is provided by Deeper Life Bible Church, Osun State II, for spiritual edification, live broadcasts, offline KJV Bible study, Gospel Hymns, and Bible Doctrine teachings.",
            onDismiss = { showTerms = false }
        )
    }
}

@Composable
private fun AccountPermissionRow(
    icon: ImageVector,
    accent: Color,
    title: String,
    subtitle: String,
    granted: Boolean,
    actionLabel: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text(subtitle, color = DclmColors.TextSecondary, fontSize = 11.sp)
        }
        Spacer(modifier = Modifier.width(8.dp))
        Surface(
            color = if (granted) DclmColors.EmeraldAccent.copy(alpha = 0.18f) else accent.copy(alpha = 0.2f),
            shape = RoundedCornerShape(10.dp)
        ) {
            Text(
                text = actionLabel,
                color = if (granted) DclmColors.EmeraldAccent else accent,
                fontSize = 11.sp,
                fontWeight = FontWeight.ExtraBold,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
            )
        }
    }
}

@Composable
private fun AccountSwitchRow(
    icon: ImageVector,
    accent: Color,
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text(subtitle, color = DclmColors.TextSecondary, fontSize = 11.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = accent
            )
        )
    }
}

@Composable
private fun AccountActionRow(
    icon: ImageVector,
    accent: Color,
    title: String,
    subtitle: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = DclmColors.TextPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text(subtitle, color = DclmColors.TextSecondary, fontSize = 11.sp)
        }
    }
}

@Composable
private fun SimpleInfoDialog(title: String, body: String, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = DclmColors.SurfaceDark,
        titleContentColor = DclmColors.TextPrimary,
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
