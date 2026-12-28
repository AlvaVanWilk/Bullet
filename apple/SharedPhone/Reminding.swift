// Reminders of deadlines, given by the device itself: without a network, and without the
// calendar. They follow from the journal alone, so they are planned anew whenever it changes.
// Which ones, and when, is chosen in the settings of the page, for this device only.

import BulletCore
import UserNotifications

enum Reminding {
    enum Action { static let done = "erledigt", tomorrow = "morgen" }
    private enum Kind { static let day = "deadline-heute", eve = "deadline-morgen" }
    static let taskKey = "aufgabe"

    private static let chosen = "erinnerungen"

    static var choice: ReminderChoice {
        get { Config.defaults.data(forKey: chosen).flatMap { try? JSONDecoder().decode(ReminderChoice.self, from: $0) } ?? ReminderChoice() }
        set { Config.defaults.set(try? JSONEncoder().encode(newValue), forKey: chosen) }
    }

    /// The buttons under a reminder: ticked, or pushed on, without opening Bullet.
    static func prepare() {
        let done = UNNotificationAction(identifier: Action.done, title: "erledigt")
        let tomorrow = UNNotificationAction(identifier: Action.tomorrow, title: "auf morgen")
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: Kind.day, actions: [done, tomorrow], intentIdentifiers: []),
            UNNotificationCategory(identifier: Kind.eve, actions: [done], intentIdentifiers: []),
        ])
    }

    /// The ones still to come, as the journal says now; the others are taken back.
    static func plan() async {
        let center = UNUserNotificationCenter.current()
        let snap = Hub.shared.journal.snapshot()
        let now = Date()
        let wanted = Hub.shared.isSignedIn ? snap.reminders(choice, now: now) : []
        let ids = Set(wanted.map(\.id))
        let planned = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("deadline-") }
        center.removePendingNotificationRequests(withIdentifiers: planned.filter { !ids.contains($0) })
        // one that lies there for a task done meanwhile is not needed any more
        let shown = await center.deliveredNotifications().map(\.request)
        center.removeDeliveredNotifications(withIdentifiers: shown.filter { r in
            guard let id = r.content.userInfo[taskKey] as? String else { return false }
            return snap.task(id)?.doneAt != nil || snap.task(id) == nil || snap.task(id)?.deferredOn == Days.key(now)
        }.map(\.identifier))
        for r in wanted {
            let what = UNMutableNotificationContent()
            what.title = r.text
            what.body = r.line
            what.sound = Config.isQuiet ? nil : .default
            what.categoryIdentifier = r.when == .eve ? Kind.eve : Kind.day
            what.threadIdentifier = "deadlines"
            what.userInfo = [taskKey: r.taskId]
            // (at that time wherever one is, not at that moment of the time zone here)
            let at = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: r.at)
            // (the same id replaces the one planned before)
            try? await center.add(UNNotificationRequest(identifier: r.id, content: what, trigger: UNCalendarNotificationTrigger(dateMatching: at, repeats: false)))
        }
    }

    /// What iOS says: "ask" as long as it has not asked, "yes" or "no".
    static func allowed() async -> String {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .notDetermined: "ask"
        case .denied: "no"
        default: "yes"
        }
    }

    static func ask() async { _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) }
}
