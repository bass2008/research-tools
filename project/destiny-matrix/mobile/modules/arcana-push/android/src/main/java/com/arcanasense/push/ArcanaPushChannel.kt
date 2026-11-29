package com.arcanasense.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import java.util.Locale

object ArcanaPushChannel {
  // RuStore's SDK posts to it by the manifest key (plugins/withPush.js) and never creates it; FCM's messages post here too
  const val ID = "account"

  fun create(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val ru = Locale.getDefault().language == "ru"
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(ID, if (ru) "Уведомления аккаунта" else "Account notifications", NotificationManager.IMPORTANCE_DEFAULT))
  }
}
