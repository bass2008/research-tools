package com.arcanasense.push

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Provider is the build's channel (src/rustore, src/fcm or src/none — android/build.gradle)
class ArcanaPushModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  companion object {
    @Volatile private var live: ArcanaPushModule? = null

    // a push is a new notification of the bell: the app, if its JS runs, reads the bell again (src/native/push.ts onPush)
    fun received() { live?.sendEvent("onPush", emptyMap()) }
  }

  override fun definition() = ModuleDefinition {
    Name("ArcanaPush")
    Events("onPush")
    OnCreate {
      live = this@ArcanaPushModule
      ArcanaPushChannel.create(context)
    }
    OnDestroy { if (live === this@ArcanaPushModule) live = null }
    Function("provider") { if (Provider.project(context).isEmpty()) "" else Provider.NAME }
    Function("project") { Provider.project(context) }
    AsyncFunction("available") { promise: Promise ->
      if (Provider.project(context).isEmpty()) promise.resolve(false) else Provider.available(context, promise)
    }
    AsyncFunction("token") { promise: Promise -> Provider.token(promise) }
    AsyncFunction("deleteToken") { promise: Promise -> Provider.deleteToken(promise) }
  }
}
