package com.arcanasense.push

import android.content.Context
import android.content.pm.PackageManager
import expo.modules.kotlin.Promise
import ru.rustore.sdk.core.feature.model.FeatureAvailabilityResult
import ru.rustore.sdk.pushclient.RuStorePushClient

object Provider {
  const val NAME = "rustore"

  // the SDK starts itself from this manifest key
  fun project(context: Context): String = context.packageManager
    .getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    .metaData?.getString("ru.rustore.sdk.pushclient.project_id").orEmpty()

  fun available(context: Context, promise: Promise) {
    RuStorePushClient.checkPushAvailability()
      .addOnSuccessListener { promise.resolve(it is FeatureAvailabilityResult.Available) }
      .addOnFailureListener { promise.resolve(false) }
  }

  fun token(promise: Promise) {
    RuStorePushClient.getToken()
      .addOnSuccessListener { promise.resolve(it) }
      .addOnFailureListener { promise.reject("ERR_PUSH_TOKEN", it.message ?: it.javaClass.simpleName, it) }
  }

  fun deleteToken(promise: Promise) {
    RuStorePushClient.deleteToken()
      .addOnSuccessListener { promise.resolve(null) }
      .addOnFailureListener { promise.reject("ERR_PUSH_DELETE", it.message ?: it.javaClass.simpleName, it) }
  }
}
