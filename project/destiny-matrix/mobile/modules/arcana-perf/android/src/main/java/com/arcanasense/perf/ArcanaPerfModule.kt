package com.arcanasense.perf

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Measuring tools of local builds (docs/mobile-tech.md «Как мерить отклик»): the Hermes sampling profiler and
// commands from adb. A store build never calls listen, so it has no receiver.
class ArcanaPerfModule : Module() {
  private var receiver: BroadcastReceiver? = null

  // the profiler ships inside react-android; the module has no compile-time dependency on it
  private val profiler by lazy { Class.forName("com.facebook.hermes.instrumentation.HermesSamplingProfiler") }

  private fun start() {
    profiler.getMethod("enable").invoke(null)
  }

  private fun stop(context: Context): String {
    val dir = File(context.getExternalFilesDir(null), "perf").apply { mkdirs() }
    val file = File(dir, "js.cpuprofile")
    profiler.getMethod("dumpSampledTraceToFile", String::class.java).invoke(null, file.path)
    profiler.getMethod("disable").invoke(null)
    return file.path
  }

  override fun definition() = ModuleDefinition {
    Name("ArcanaPerf")
    Events("onCommand")

    Function("listen") {
      if (receiver != null) return@Function null
      val context = appContext.reactContext?.applicationContext ?: return@Function null
      val listener = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          when (val cmd = intent.getStringExtra("cmd")) {
            "profile-start" -> start()
            "profile-stop" -> stop(c)
            null -> {}
            else -> sendEvent("onCommand", mapOf("cmd" to cmd))
          }
        }
      }
      val filter = IntentFilter("com.arcanasense.PERF")
      if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(listener, filter, Context.RECEIVER_EXPORTED)
      else context.registerReceiver(listener, filter)
      receiver = listener
      null
    }

    Function("startProfiling") { start() }

    Function("stopProfiling") { stop(requireNotNull(appContext.reactContext)) }
  }
}
