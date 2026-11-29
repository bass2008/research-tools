package com.arcanasense.push

import ru.rustore.sdk.pushclient.messaging.model.RemoteMessage
import ru.rustore.sdk.pushclient.messaging.service.RuStoreMessagingService

// The SDK shows a message with a notification block by itself; the app registers its token at every start.
class ArcanaPushService : RuStoreMessagingService() {
  override fun onNewToken(token: String) { ArcanaPushChannel.create(this) }
  override fun onMessageReceived(message: RemoteMessage) {
    ArcanaPushChannel.create(this)
    ArcanaPushModule.received()
  }
}
