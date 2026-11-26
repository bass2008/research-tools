package com.arcanasense.device

import android.app.ActivityManager
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ArcanaDeviceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ArcanaDevice")

    // Android's own «Clear storage»: files, preferences, keystore entries, WebView, downloaded updates, alarms and
    // notifications go, permissions are revoked, and the system kills the process — the app as just installed
    Function("clearAppData") {
      val context = appContext.reactContext ?: return@Function false
      (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).clearApplicationUserData()
    }

    // The crash probe of local builds. Thrown on React's own thread (Sentry.nativeCrash) the host catches it and leaves
    // a white window; on a thread of its own it is uncaught: Sentry records it and Android kills the process
    Function("crashProbe") {
      Thread({ throw RuntimeException("ArcanaNativeCrashProbe") }, "arcana-crash-probe").start()
    }
  }
}
