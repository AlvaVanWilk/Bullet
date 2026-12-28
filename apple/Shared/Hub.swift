// The journal of this device and its way to the server. The app, its widgets and what Siri
// starts each have a hub of their own on the same file.

import BulletCore
import Foundation
import WidgetKit

final class Hub: @unchecked Sendable {
    static let shared = Hub()

    enum Outcome: Sendable { case news, nothing, signedOut, offline }

    let journal = Journal(folder: Config.folder)
    private let turns = Turns()
    /// a widget has only seconds
    private let server = Server(timeout: Bundle.main.bundlePath.hasSuffix(".appex") ? 8 : 20)

    var today: DayKey { Days.key(Date()) }
    var isSignedIn: Bool { Keychain.access != nil }

    // --- the server ----------------------------------------------------------------------

    /// Changes go up, what is new comes down; one exchange after the other.
    @discardableResult
    func sync() async -> Outcome {
        await turns.take { [self] in
            guard let access = Keychain.access else { return .signedOut }
            do {
                let news = try await journal.sync(access, through: server)
                Config.defaults.set(Date(), forKey: Self.syncedAt)
                return news ? .news : .nothing
            } catch SyncError.signedOut {
                // (what is not sent yet stays in the journal, for when the same person signs in again)
                if Keychain.access == access { Keychain.access = nil }
                return .signedOut
            } catch {
                return .offline
            }
        }
    }

    private static let syncedAt = "abgeglichen"

    /// Synced again if the last time (by whichever part of the app) is some seconds ago.
    func syncIfOlder(than seconds: TimeInterval) async {
        let last = Config.defaults.object(forKey: Self.syncedAt) as? Date ?? .distantPast
        if abs(last.timeIntervalSinceNow) > seconds || journal.unsent > 0 { await sync() }
    }

    /// Signed out: nothing of the journal stays on the device.
    func forget() {
        Keychain.access = nil
        journal.forget()
        Appointments.forget(in: Config.folder)
        Config.defaults.removeObject(forKey: Self.syncedAt)
    }

    // --- appointments ----------------------------------------------------------------------

    /// The appointments of the next days: the ones fetched last, anew after a while.
    func appointments(from today: DayKey) async -> Appointments? {
        guard let access = Keychain.access else { return nil }
        let kept = Appointments.kept(in: Config.folder, for: access.person)
        if let kept, abs(kept.fetchedAt.timeIntervalSinceNow) < 20 * 60, kept.from <= today, today < kept.until { return kept }
        guard let new = try? await Appointments.fetch(access, journal.snapshot().settings, from: today, days: 8, through: server) else { return kept }
        new.keep(in: Config.folder)
        return new
    }

    // --- done here ---------------------------------------------------------------------------

    /// The widgets of this device show the journal as it is now.
    func showInWidgets() { WidgetCenter.shared.reloadAllTimelines() }

    func tick(_ box: Box, on day: DayKey, _ done: Bool) { journal.change { $0.tick(box, on: day, done) } }
}

extension Store {
    /// A box of a day ticked or unticked (nothing happens if it is so already).
    func tick(_ box: Box, on day: DayKey, _ done: Bool) {
        switch box {
        case .task(let id):
            guard let t = task(id), (t.doneDay == day) != done else { return }
            toggleDone(id, on: day)
        case .chore(let id): tickChore(id, on: day, done)
        case .rush(let id): if done { self.done(id, on: day) }
        }
    }
}

/// What a tapped box stands for.
enum Box: Hashable, Sendable {
    case task(String), chore(String)
    /// a task of a final spurt: done, it is written into the day
    case rush(String)

    init?(_ line: DayLine) {
        switch line.what {
        case .task(let item, _): self = .task(item.task.id)
        case .chore(let item, _, _): self = .chore(item.choreId)
        case .household, .folded: return nil
        }
    }

    /// as text, for the intents of the widgets
    init?(text: String) {
        let parts = text.split(separator: " ", maxSplits: 1).map(String.init)
        guard parts.count == 2 else { return nil }
        switch parts[0] {
        case "task": self = .task(parts[1])
        case "chore": self = .chore(parts[1])
        case "rush": self = .rush(parts[1])
        default: return nil
        }
    }

    var text: String {
        switch self {
        case .task(let id): "task \(id)"
        case .chore(let id): "chore \(id)"
        case .rush(let id): "rush \(id)"
        }
    }
}

/// One after the other.
private actor Turns {
    private var last: Job<Void, Never>?

    func take<T: Sendable>(_ work: @escaping @Sendable () async -> T) async -> T {
        let before = last
        let job = Job { () -> T in
            await before?.value
            return await work()
        }
        last = Job { _ = await job.value }
        return await job.value
    }
}
