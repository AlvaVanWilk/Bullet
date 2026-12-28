// Bullet for iPhone and iPad: the page of the web app in a frame of its own, and around it
// what a page cannot do (widgets, reminders, the Watch, Siri).

import BackgroundTasks
import BulletCore
import UIKit
import UserNotifications

@main final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Reminding.prepare()
        Refresh.register()
        // changed on the Watch: the page and the widgets show it, too
        WatchLink.shared.onRecords = { records in
            DispatchQueue.main.async {
                PageController.shared?.show(records)
                Aftermath.journalChanged()
            }
        }
        WatchLink.shared.start()
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = PageController()
        window.makeKeyAndVisible()
        self.window = window
        open(options.urlContexts)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { open(contexts) }

    /// bullet-app://heute, from a widget: today, or one task of it.
    private func open(_ contexts: Set<UIOpenURLContext>) {
        guard let url = contexts.first?.url, url.scheme == Config.scheme, url.host() == Config.todayLink.host() else { return }
        let task = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "aufgabe" }?.value
        PageController.open(task: task)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        PageController.shared?.cameToFront()
        // (a Watch put on, or given Bullet, meanwhile)
        WatchLink.shared.shareAccess()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        PageController.shared?.wentAway()
        Refresh.schedule()
    }
}

/// What follows when the journal of this device has changed: widgets and reminders. (Many
/// changes come in a row, while one ticks or writes: they are taken together.)
@MainActor enum Aftermath {
    private static var waiting: DispatchWorkItem?

    static func journalChanged(at once: Bool = false) {
        waiting?.cancel()
        let work = DispatchWorkItem {
            Hub.shared.showInWidgets()
            Job { await Reminding.plan() }
        }
        waiting = work
        if once { work.perform() } else { DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: work) }
    }
}

/// Now and then iOS wakes the app for a moment: what other devices changed comes in, so
/// that widgets and reminders are right also when Bullet was not opened for a while.
enum Refresh {
    private static let id = "\(Bundle.main.bundleIdentifier ?? "").abgleich"

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: id, using: nil) { task in
            schedule()
            let work = Job {
                if await Hub.shared.sync() == .news { Hub.shared.showInWidgets() }
                await Reminding.plan()
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: id)
        request.earliestBeginDate = Date() + 30 * 60
        try? BGTaskScheduler.shared.submit(request)
    }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
    /// (also while Bullet is open)
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler show: @escaping (UNNotificationPresentationOptions) -> Void) {
        show([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        guard let id = response.notification.request.content.userInfo[Reminding.taskKey] as? String else { return done() }
        let hub = Hub.shared
        switch response.actionIdentifier {
        case Reminding.Action.done: hub.journal.change { $0.done(id, on: $0.today) }
        case Reminding.Action.tomorrow: hub.journal.change { $0.setDeferred(id, true) }
        default:
            PageController.open(task: id)
            return done()
        }
        let changed = hub.journal.change(\.pendingChanges)
        PageController.shared?.show(changed)
        WatchLink.shared.give(changed)
        Job { @MainActor in
            await hub.sync()
            await Reminding.plan()
            hub.showInWidgets()
            done()
        }
    }
}
