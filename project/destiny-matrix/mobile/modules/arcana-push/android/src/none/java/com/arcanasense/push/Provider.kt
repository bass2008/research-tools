package com.arcanasense.push

import android.content.Context
import expo.modules.kotlin.Promise

object Provider {
  const val NAME = ""

  fun project(context: Context): String = ""
  fun available(context: Context, promise: Promise) = promise.resolve(false)
  fun token(promise: Promise) = promise.reject("ERR_PUSH_TOKEN", "No push channel in this build", null)
  fun deleteToken(promise: Promise) = promise.resolve(null)
}
