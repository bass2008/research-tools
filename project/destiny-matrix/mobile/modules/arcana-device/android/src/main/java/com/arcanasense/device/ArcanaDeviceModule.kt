package com.arcanasense.device

import android.app.ActivityManager
import android.content.Context
import android.os.Build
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

    // The developer panel's crash probe. Thrown on React's own thread (Sentry.nativeCrash) the host catches it and leaves
    // a white window; on a thread of its own it is uncaught: Sentry records it and Android kills the process
    Function("crashProbe") {
      Thread({ throw RuntimeException("ArcanaNativeCrashProbe") }, "arcana-crash-probe").start()
    }

    // The developer panel's C++ crash: SIGSEGV to its own process, which Android records as a native crash — the report
    // of it comes from lastExit at the next launch, as it would for a crash inside Hermes or Skia
    Function("nativeCrashProbe") {
      android.os.Process.sendSignal(android.os.Process.myPid(), 11)
    }

    // How the previous run ended, as Android keeps it (11+): the reason code, the time and whether it was on screen.
    // Never the description or the trace — a native crash's tombstone holds the process's memory.
    Function("lastExit") {
      val context = appContext.reactContext ?: return@Function null
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@Function null
      // the WebView's sandboxed processes share the history and end right after the app: only the app's own process
      val exit = (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager)
        .getHistoricalProcessExitReasons(context.packageName, 0, 16)
        .firstOrNull { it.processName == context.packageName } ?: return@Function null
      mapOf("reason" to exit.reason, "timestamp" to exit.timestamp.toDouble(),
        "visible" to (exit.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE))
    }
  }
}
