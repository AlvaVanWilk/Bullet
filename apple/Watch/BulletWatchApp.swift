// Bullet on the wrist: today, the master list and the training, drawn like the journal. It
// reads and writes the journal itself, over the server or by way of the iPhone.

import BulletCore
import SwiftUI
import WatchKit

@main struct BulletWatchApp: App {
    @WKApplicationDelegateAdaptor private var delegate: WatchDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Pages().environmentObject(Desk.shared)
                // while the wrist is up, what changes elsewhere comes by itself
                .task(id: phase) { if phase == .active { await Desk.shared.follow() } }
        }
    }
}

final class WatchDelegate: NSObject, WKApplicationDelegate {
    func applicationDidFinishLaunching() {
        WatchLink.shared.onRecords = { _ in
            Desk.shared.reload()
            Hub.shared.showInWidgets()
        }
        WatchLink.shared.onAccess = { Desk.shared.accessChanged() }
        WatchLink.shared.start()
        Self.schedule()
    }

    /// Now and then watchOS wakes the app for a moment: the number on the watch face stays right.
    private static func schedule() {
        WKApplication.shared().scheduleBackgroundRefresh(withPreferredDate: Date() + 30 * 60, userInfo: nil) { _ in }
    }

    func handle(_ tasks: Set<WKRefreshBackgroundTask>) {
        for task in tasks {
            switch task {
            case let refresh as WKApplicationRefreshBackgroundTask:
                Self.schedule()
                Job {
                    if await Hub.shared.sync() == .news {
                        Desk.shared.reload()
                        Hub.shared.showInWidgets()
                    }
                    refresh.setTaskCompletedWithSnapshot(true)
                }
            case let news as WKWatchConnectivityRefreshBackgroundTask:
                // (what the iPhone sent is handed over meanwhile)
                DispatchQueue.main.asyncAfter(deadline: .now() + 5) { news.setTaskCompletedWithSnapshot(true) }
            default: task.setTaskCompletedWithSnapshot(false)
            }
        }
    }
}
