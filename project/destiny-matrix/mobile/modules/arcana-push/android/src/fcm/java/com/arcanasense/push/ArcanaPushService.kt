package com.arcanasense.push

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

// The server sends data only (api/app/push.py): the app draws the notification itself, open or not, and the tap opens
// the bell's link through the app's scheme (mobile/src/app/+native-intent.tsx)
class ArcanaPushService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {}

  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val title = data["title"] ?: return
    val body = data["body"].orEmpty()
    val id = data["id"]?.toIntOrNull() ?: title.hashCode()
    ArcanaPushChannel.create(this)
    val open = Intent(Intent.ACTION_VIEW, Uri.parse(data["link"] ?: "arcanasense:///"))
      .setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val tap = PendingIntent.getActivity(this, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val icon = resources.getIdentifier("ic_daily_notification", "drawable", packageName).takeIf { it != 0 } ?: applicationInfo.icon
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, ArcanaPushChannel.ID) else Notification.Builder(this)
    val notification = builder.setSmallIcon(icon).setContentTitle(title).setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body)).setContentIntent(tap).setAutoCancel(true).build()
    getSystemService(NotificationManager::class.java).notify("arcana-push", id, notification)
    ArcanaPushModule.received()
  }
}
