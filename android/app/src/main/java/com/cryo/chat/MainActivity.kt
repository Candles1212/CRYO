package com.cryo.chat

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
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
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private val appHost = "cryo-eosin.vercel.app"
    private var pageReady = false
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserRequestCode = 4201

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
                return if (uri.host == appHost || uri.host?.endsWith(".vercel.app") == true) {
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
        registerSavedToken()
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
