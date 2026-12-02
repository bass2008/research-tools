import ExpoModulesCore
import UIKit
import UserNotifications

// The notification centre's delegate for the whole app: pushes and the morning reminder (modules/arcana-daily)
final class PushCenter: NSObject, UNUserNotificationCenterDelegate {
  static let shared = PushCenter()

  // the APNs environment of the build's entitlement, sandbox or production (plugins/withPush.js); nil — no pushes
  static var environment: String? { Bundle.main.object(forInfoDictionaryKey: "ArcanaPushEnvironment") as? String }

  private var token: String?
  private var waiting: [Promise] = []

  func install() {
    UNUserNotificationCenter.current().delegate = self
  }

  // asked once, right after the first sign-in (src/state/Push.tsx), as Android 13+ does; iOS itself never asks twice
  func requestToken(_ promise: Promise) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
      DispatchQueue.main.async {
        if let token = self.token {
          promise.resolve(token)
          return
        }
        self.waiting.append(promise)
        UIApplication.shared.registerForRemoteNotifications()
      }
    }
  }

  func registered(_ deviceToken: Data) {
    let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
    token = hex
    waiting.forEach { $0.resolve(hex) }
    waiting = []
  }

  func failed(_ error: Error) {
    waiting.forEach { $0.reject("ERR_APNS", error.localizedDescription) }
    waiting = []
  }

  // shown while the app is open too, as on Android; a push is a new notification of the bell
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    if notification.request.trigger is UNPushNotificationTrigger {
      ArcanaPushModule.live?.sendEvent("onPush", [:])
    }
    completionHandler([.banner, .list, .sound])
  }

  // a tap opens the notification's link: the cabinet's notifications (api/app/push.py) or the app (the reminder)
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    if let link = response.notification.request.content.userInfo["link"] as? String, let url = URL(string: link) {
      DispatchQueue.main.async { UIApplication.shared.open(url) }
    }
    completionHandler()
  }
}
