import ExpoModulesCore
import UserNotifications

// iOS runs no code when a reminder fires: the next 30 days are scheduled ahead with their texts, again on every refresh
public class ArcanaDailyModule: Module {
  private static let days = 30
  private static let prefix = "daily-"
  private let store = UserDefaults(suiteName: "arcana.daily") ?? .standard

  private func permitted(_ done: @escaping (Bool) -> Void) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      done([.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus))
    }
  }

  private func state(_ done: @escaping ([String: Any]) -> Void) {
    permitted { allowed in
      done(["enabled": self.store.bool(forKey: "enabled") && allowed,
            "hour": self.store.object(forKey: "hour") as? Int ?? 9, "minute": self.store.object(forKey: "minute") as? Int ?? 0,
            "locale": self.store.string(forKey: "locale") ?? "ru"])
    }
  }

  private func schedule(_ done: @escaping () -> Void) {
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
      center.removePendingNotificationRequests(withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix(Self.prefix) })
      self.permitted { allowed in
        let titles = self.store.stringArray(forKey: "titles") ?? []
        guard self.store.bool(forKey: "enabled"), allowed, titles.count == 22 else { return done() }
        let hour = self.store.object(forKey: "hour") as? Int ?? 9, minute = self.store.object(forKey: "minute") as? Int ?? 0
        let birth = DailyCalendar.parseBirth(self.store.string(forKey: "birth"))
        let ru = self.store.string(forKey: "locale") != "en"
        let calendar = Calendar.current, now = Date()
        for offset in 0..<Self.days {
          guard let day = calendar.date(byAdding: .day, value: offset, to: now),
                let at = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day), at > now else { continue }
          let date = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: at)
          guard let d = date.day, let m = date.month, let y = date.year else { continue }
          let number = birth.map { DailyCalendar.personal(day: d, month: m, year: y, birth: $0) }
            ?? DailyCalendar.arcanum(day: d, month: m, year: y)
          let content = UNMutableNotificationContent()
          content.title = birth != nil ? (ru ? "Мой день" : "My day") : (ru ? "Тема дня" : "Today’s theme")
          content.body = titles[number - 1]
          content.sound = .default
          content.userInfo = ["link": "arcanasense:///"]
          let id = String(format: "%@%04d-%02d-%02d", Self.prefix, y, m, d)
          center.add(UNNotificationRequest(identifier: id, content: content,
                                           trigger: UNCalendarNotificationTrigger(dateMatching: date, repeats: false)))
        }
        done()
      }
    }
  }

  public func definition() -> ModuleDefinition {
    Name("ArcanaDaily")
    AsyncFunction("getState") { (promise: Promise) in
      self.state { promise.resolve($0) }
    }
    AsyncFunction("configure") { (locale: String, titles: [String], promise: Promise) in
      guard ["ru", "en"].contains(locale), titles.count == 22 else {
        return promise.reject("ERR_DAILY", "locale is ru or en and the titles are 22")
      }
      self.store.set(locale, forKey: "locale")
      self.store.set(titles, forKey: "titles")
      self.schedule { self.state { promise.resolve($0) } }
    }
    AsyncFunction("setBirth") { (birth: String, promise: Promise) in
      guard birth.isEmpty || DailyCalendar.parseBirth(birth) != nil else { return promise.reject("ERR_DAILY", "birth is YYYY-MM-DD") }
      self.store.set(birth, forKey: "birth")
      self.state { promise.resolve($0) }
    }
    // iOS asks for permission here, when the reminder is turned on: the refusal leaves it off
    AsyncFunction("setReminder") { (enabled: Bool, hour: Int, minute: Int, promise: Promise) in
      guard (0...23).contains(hour), (0...59).contains(minute) else { return promise.reject("ERR_DAILY", "hour 0-23, minute 0-59") }
      let apply = { (allowed: Bool) in
        self.store.set(enabled && allowed, forKey: "enabled")
        self.store.set(hour, forKey: "hour")
        self.store.set(minute, forKey: "minute")
        self.schedule { self.state { promise.resolve($0) } }
      }
      if enabled {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in apply(granted) }
      } else {
        apply(true)
      }
    }
    AsyncFunction("schedule") { (promise: Promise) in
      self.schedule { promise.resolve(nil) }
    }
  }
}
