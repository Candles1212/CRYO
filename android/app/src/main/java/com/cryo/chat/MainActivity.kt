package com.cryo.chat

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.ActivityNotFoundException
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.JavascriptInterface
import androidx.biometric.BiometricManager
import androidx.fragment.app.FragmentActivity
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject

class MainActivity : FragmentActivity() {
    private lateinit var webView: WebView
    private val appHost = "cryo-eosin.vercel.app"
    private var pageReady = false
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserRequestCode = 4201
    private val biometricPrefs by lazy { getSharedPreferences("cryo_biometric", Context.MODE_PRIVATE) }
    private var biometricUnlocked = false
    private var biometricPromptShowing = false
    private val biometricAuthenticators =
        BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannel()
        requestNotificationPermission()

        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.databaseEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = true
        webView.settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
        webView.addJavascriptInterface(CryoBiometricBridge(), "CryoBiometric")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                // Complete any previous request before opening a new picker.
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val pickerIntent = try {
                    fileChooserParams.createIntent().apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                } catch (_: Exception) {
                    Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                }

                return try {
                    startActivityForResult(
                        Intent.createChooser(pickerIntent, "Choose profile photo"),
                        fileChooserRequestCode
                    )
                    true
                } catch (_: ActivityNotFoundException) {
                    fileUploadCallback?.onReceiveValue(null)
                    fileUploadCallback = null
                    false
                } catch (_: Exception) {
                    fileUploadCallback?.onReceiveValue(null)
                    fileUploadCallback = null
                    false
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri: Uri = request.url
                return if (uri.host == appHost) {
                    false
                } else {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                pageReady = true
                registerSavedToken()
            }
        }
        setContentView(webView)
        if (savedInstanceState == null) webView.loadUrl("https://$appHost")
        else webView.restoreState(savedInstanceState)

        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            getSharedPreferences("cryo_fcm", Context.MODE_PRIVATE)
                .edit().putString("token", token).apply()
            registerToken(token)
        }
    }

    override fun onResume() {
        super.onResume()
        if (biometricPrefs.getBoolean("enabled", false) && !biometricUnlocked) {
            if (!biometricPromptShowing) showBiometricPrompt(startupGate = true)
        } else {
            registerSavedToken()
        }
    }

    override fun onStop() {
        super.onStop()
        biometricUnlocked = false
    }

    private fun biometricAvailable(): Boolean {
        return BiometricManager.from(this).canAuthenticate(biometricAuthenticators) ==
            BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun showBiometricPrompt(startupGate: Boolean) {
        if (biometricPromptShowing) return
        if (!biometricAvailable()) {
            if (startupGate) {
                biometricPrefs.edit().putBoolean("enabled", false).apply()
                biometricUnlocked = true
                dispatchBiometricResult(false, "Biometric authentication is unavailable. Re-enable it from Profile.")
                registerSavedToken()
            } else {
                dispatchBiometricResult(false, "Set up fingerprint or a secure screen lock first.")
            }
            return
        }

        biometricPromptShowing = true
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle(if (startupGate) "Unlock CRYO" else "Enable biometric login")
            .setSubtitle("Verify your identity to continue")
            .setAllowedAuthenticators(biometricAuthenticators)
            .build()

        val prompt = BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    biometricPromptShowing = false
                    biometricUnlocked = true
                    if (!startupGate) biometricPrefs.edit().putBoolean("enabled", true).apply()
                    dispatchBiometricResult(true, if (startupGate) "CRYO unlocked." else "Biometric login enabled.")
                    registerSavedToken()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    biometricPromptShowing = false
                    dispatchBiometricResult(false, errString.toString())
                    if (startupGate) finish()
                }

                override fun onAuthenticationFailed() {
                    dispatchBiometricResult(false, "Fingerprint not recognized. Try again.")
                }
            }
        )
        prompt.authenticate(promptInfo)
    }

    private fun dispatchBiometricResult(success: Boolean, message: String) {
        if (!::webView.isInitialized) return
        val safeMessage = JSONObject.quote(message)
        val enabled = biometricPrefs.getBoolean("enabled", false)
        val script = "window.dispatchEvent(new CustomEvent('cryoBiometricResult',{detail:{success:" +
            success + ",message:" + safeMessage + ",enabled:" + enabled + "}}));"
        runOnUiThread { webView.evaluateJavascript(script, null) }
    }

    private inner class CryoBiometricBridge {
        @JavascriptInterface
        fun isAvailable(): Boolean = biometricAvailable()

        @JavascriptInterface
        fun isEnabled(): Boolean = biometricPrefs.getBoolean("enabled", false)

        @JavascriptInterface
        fun enable() {
            runOnUiThread { showBiometricPrompt(startupGate = false) }
        }

        @JavascriptInterface
        fun disable() {
            biometricPrefs.edit().putBoolean("enabled", false).apply()
            biometricUnlocked = true
            dispatchBiometricResult(true, "Biometric login disabled.")
        }
    }

    private fun registerSavedToken() {
        if (!pageReady || !::webView.isInitialized) return
        val token = getSharedPreferences("cryo_fcm", Context.MODE_PRIVATE).getString("token", null)
        if (!token.isNullOrBlank()) registerToken(token)
    }

    private fun registerToken(token: String) {
        if (!pageReady || !::webView.isInitialized) return
        val safeToken = JSONObject.quote(token)
        val script = """
            (() => {
              if (window.__cryoFcmRetryTimer) clearInterval(window.__cryoFcmRetryTimer);
              let attempts = 0;
              const register = async () => {
                attempts += 1;
                try {
                  const response = await fetch('/api/notifications/register-fcm', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: $safeToken })
                  });
                  if (response.ok || attempts >= 40) {
                    clearInterval(window.__cryoFcmRetryTimer);
                    window.__cryoFcmRetryTimer = null;
                  }
                } catch (_) {
                  if (attempts >= 40) clearInterval(window.__cryoFcmRetryTimer);
                }
              };
              register();
              window.__cryoFcmRetryTimer = setInterval(register, 15000);
            })();
        """.trimIndent()
        runOnUiThread { webView.evaluateJavascript(script, null) }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "cryo_messages",
                "CRYO messages",
                NotificationManager.IMPORTANCE_HIGH
            ).apply { description = "New encrypted messages on CRYO" }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1001)
        }
    }

    @Deprecated("Deprecated in Android API")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    @Deprecated("Deprecated in Android API")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == fileChooserRequestCode) {
            val callback = fileUploadCallback
            fileUploadCallback = null
            val result = if (resultCode == RESULT_OK) {
                val selected = data?.data
                selected?.let { arrayOf(it) }
            } else {
                null
            }
            callback?.onReceiveValue(result)
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::webView.isInitialized) webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        pageReady = false
        fileUploadCallback?.onReceiveValue(null)
        fileUploadCallback = null
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }
}
