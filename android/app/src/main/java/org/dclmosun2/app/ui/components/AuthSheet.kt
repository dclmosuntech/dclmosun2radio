package org.dclmosun2.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.dclmosun2.app.ui.theme.DclmColors

private val OSUN_II_REGIONS = listOf(
    "Osogbo",
    "Ede",
    "Iwo",
    "Ejigbo",
    "Ifon",
    "Ikirun",
    "Iragbiji",
    "Okuku",
    "Otan Ayegbaju",
    "Ila Orangun",
    "Inisa",
    "Gbongan",
    "Other / Guest"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthBottomSheet(
    initialSignup: Boolean,
    isLoading: Boolean,
    errorMessage: String?,
    onSignIn: (phone: String) -> Unit,
    onSignUp: (firstName: String, lastName: String, phone: String, region: String, group: String) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var isSignup by remember(initialSignup) { mutableStateOf(initialSignup) }
    var phone by remember { mutableStateOf("") }
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var region by remember { mutableStateOf("Osogbo") }
    var group by remember { mutableStateOf("") }
    var regionMenuOpen by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = DclmColors.SurfaceDark,
        contentColor = DclmColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp)
                .padding(bottom = 24.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = if (isSignup) "Join DCLM Osun II" else "Member Sign In",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = DclmColors.TextPrimary
                    )
                    Text(
                        text = if (isSignup) "Create your member profile with your phone number" else "Enter your registered phone number to continue",
                        fontSize = 12.sp,
                        color = DclmColors.TextSecondary
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = DclmColors.TextSecondary)
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val activeShape = RoundedCornerShape(12.dp)
                Surface(
                    color = if (!isSignup) DclmColors.CyanAccent.copy(alpha = 0.2f) else DclmColors.CardDark,
                    border = BorderStroke(
                        1.dp,
                        if (!isSignup) DclmColors.CyanAccent else DclmColors.CardBorder
                    ),
                    shape = activeShape,
                    modifier = Modifier.weight(1f),
                    onClick = { isSignup = false }
                ) {
                    Box(
                        modifier = Modifier.padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "Sign In",
                            color = if (!isSignup) DclmColors.CyanAccent else DclmColors.TextSecondary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                    }
                }
                Surface(
                    color = if (isSignup) DclmColors.EmeraldAccent.copy(alpha = 0.18f) else DclmColors.CardDark,
                    border = BorderStroke(
                        1.dp,
                        if (isSignup) DclmColors.EmeraldAccent else DclmColors.CardBorder
                    ),
                    shape = activeShape,
                    modifier = Modifier.weight(1f),
                    onClick = { isSignup = true }
                ) {
                    Box(
                        modifier = Modifier.padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "Create Account",
                            color = if (isSignup) DclmColors.EmeraldAccent else DclmColors.TextSecondary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            val fieldColors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = DclmColors.CyanAccent,
                unfocusedBorderColor = Color.White.copy(alpha = 0.18f),
                focusedTextColor = DclmColors.TextPrimary,
                unfocusedTextColor = DclmColors.TextPrimary,
                focusedLabelColor = DclmColors.CyanAccent,
                unfocusedLabelColor = DclmColors.TextSecondary
            )

            if (isSignup) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    OutlinedTextField(
                        value = firstName,
                        onValueChange = { firstName = it },
                        label = { Text("First Name") },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = lastName,
                        onValueChange = { lastName = it },
                        label = { Text("Last Name") },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.weight(1f)
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
            }

            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Phone Number (e.g. 0803...)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                colors = fieldColors,
                modifier = Modifier.fillMaxWidth()
            )

            if (isSignup) {
                Spacer(modifier = Modifier.height(10.dp))
                Box(modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = { regionMenuOpen = true },
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.18f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Region: $region", color = DclmColors.TextPrimary)
                            Icon(Icons.Rounded.ArrowDropDown, contentDescription = null, tint = DclmColors.TextSecondary)
                        }
                    }
                    DropdownMenu(
                        expanded = regionMenuOpen,
                        onDismissRequest = { regionMenuOpen = false },
                        modifier = Modifier.background(DclmColors.CardDark)
                    ) {
                        OSUN_II_REGIONS.forEach { item ->
                            DropdownMenuItem(
                                text = { Text(item, color = DclmColors.TextPrimary) },
                                onClick = {
                                    region = item
                                    regionMenuOpen = false
                                }
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedTextField(
                    value = group,
                    onValueChange = { group = it },
                    label = { Text("District / Group (Optional)") },
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            if (!errorMessage.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Surface(
                    color = DclmColors.CoralAccent.copy(alpha = 0.14f),
                    border = BorderStroke(1.dp, DclmColors.CoralAccent.copy(alpha = 0.5f)),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = errorMessage,
                        color = Color(0xFFFCA5A5),
                        fontSize = 13.sp,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Button(
                onClick = {
                    if (isSignup) onSignUp(firstName, lastName, phone, region, group)
                    else onSignIn(phone)
                },
                enabled = !isLoading,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isSignup) DclmColors.EmeraldAccent else DclmColors.CyanAccent,
                    contentColor = Color(0xFF02101F)
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                if (isLoading) {
                    CircularProgressIndicator(
                        color = Color(0xFF02101F),
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(20.dp)
                    )
                } else {
                    Text(
                        text = if (isSignup) "Create Member Account" else "Sign In",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            TextButton(
                onClick = { isSignup = !isSignup },
                modifier = Modifier.align(Alignment.CenterHorizontally)
            ) {
                Text(
                    text = if (isSignup) "Already registered? Sign In instead" else "New to DCLM Osun II? Create Account",
                    color = DclmColors.CyanAccent,
                    fontSize = 13.sp
                )
            }
        }
    }
}
