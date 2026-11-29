package com.arcanasense.push

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise

object Provider {
  const val NAME = "fcm"

  // Firebase starts itself from the build's google-services.json (app.config.ts googleServicesFile)
  fun project(context: Context): String = FirebaseApp.getApps(context).firstOrNull()?.options?.projectId.orEmpty()

  fun available(context: Context, promise: Promise) = promise.resolve(
    GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS)

  fun token(promise: Promise) {
    FirebaseMessaging.getInstance().token
      .addOnSuccessListener { promise.resolve(it) }
      .addOnFailureListener { promise.reject("ERR_PUSH_TOKEN", it.message ?: it.javaClass.simpleName, it) }
  }

  fun deleteToken(promise: Promise) {
    FirebaseMessaging.getInstance().deleteToken()
      .addOnSuccessListener { promise.resolve(null) }
      .addOnFailureListener { promise.reject("ERR_PUSH_DELETE", it.message ?: it.javaClass.simpleName, it) }
  }
}
