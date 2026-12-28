// What lies open on the Watch: the journal as the pages show it, and what is done in it.

import BulletCore
import SwiftUI
import WatchKit

/// The journal at one moment, worked out in one go (not on the main thread).
struct Shown {
    var snap: Snapshot
    var today: DayKey
    var page: DayPage
    var list: [ListLine]
    var appointments: [Appointment]
    var isSignedIn: Bool

    init(_ hub: Hub) {
        snap = hub.journal.snapshot()
        today = Days.key(Date())
        page = snap.page(of: today, today: today)
        list = snap.openLines(now: Date().timeIntervalSince1970 * 1000)
        let all = Appointments.kept(in: Config.folder, for: hub.journal.person)?.on(today, hidden: snap.hidden) ?? []
        appointments = all.filter { !$0.special }
        page.specials += all.filter(\.special).map(\.title)
        isSignedIn = hub.isSignedIn
    }
}

final class Desk: ObservableObject, @unchecked Sendable {
    static let shared = Desk()

    @Published private(set) var shown: Shown
    @Published private(set) var isOffline = false
    /// the note of a task that lies open
    @Published var note: NoteOf?
    /// a task done while parts of it are open
    @Published var question: NoteOf?

    struct NoteOf: Identifiable { var id: String }

    private let hub = Hub.shared
    /// what is done is done in this order
    private let line = DispatchQueue(label: "journal", qos: .userInitiated)
    /// all of today was done already (known on that line only)
    private var wasFinished: Bool

    private init() {
        #if DEBUG && targetEnvironment(simulator)
        // (only for the probes: where the simulators do not connect, the rest can be tried all the same)
        if let session = ProcessInfo.processInfo.environment["PROBE_SESSION"] { Keychain.access = Access(address: Config.address, session: session) }
        #endif
        let now = Shown(Hub.shared)
        shown = now
        wasFinished = now.page.isFinished
    }

    var settings: Settings { shown.snap.settings }
    var hand: Hand { Hand(settings) }
    var cover: Color { Color(Look.cover(settings)) }
    /// of the writing: a little larger on a larger Watch
    let size: CGFloat = 18.5 * min(1.12, max(0.92, WKInterfaceDevice.current().screenBounds.width / 187))

    // --- what comes from elsewhere ---------------------------------------------------------------------

    func reload() {
        line.async { [self] in show(Shown(hub)) }
    }

    private func show(_ now: Shown) {
        wasFinished = now.page.isFinished
        DispatchQueue.main.async { withAnimation(.easeOut(duration: 0.3)) { self.shown = now } }
    }

    /// Synced over and over while the Watch is looked at.
    func follow() async {
        while !Job.isCancelled {
            // (the iPhone may not have heard it the first time)
            guard hub.isSignedIn else {
                WatchLink.shared.askForAccess()
                try? await Job.sleep(for: .seconds(3))
                continue
            }
            let outcome = await hub.sync()
            await MainActor.run { isOffline = outcome == .offline }
            let had = Appointments.kept(in: Config.folder, for: hub.journal.person)
            let has = await hub.appointments(from: hub.today)
            if outcome == .news || outcome == .signedOut || had != has || hub.today != shown.today { reload() }
            if outcome == .news { hub.showInWidgets() }
            try? await Job.sleep(for: .seconds(outcome == .offline ? 30 : 12))
        }
    }

    /// The iPhone has signed in or out.
    func accessChanged() {
        Job {
            await hub.sync()
            _ = await hub.appointments(from: hub.today)
            reload()
            hub.showInWidgets()
        }
    }

    // --- what is done here -----------------------------------------------------------------------------

    /// Written into the journal and shown at once, then on its way to the iPhone and the server.
    func change(_ work: @escaping (Store) -> Void) {
        line.async { [self] in
            hub.journal.change(work)
            let now = Shown(hub)
            if now.page.isFinished, !wasFinished { knock(.success) }
            show(now)
            WatchLink.shared.give(hub.journal.change(\.pendingChanges))
            hub.showInWidgets()
            Job { await hub.sync() }
        }
    }

    /// The box of a line of today tapped.
    func tick(_ box: Box, _ done: Bool) {
        knock(.click)
        let day = shown.today
        change { $0.tick(box, on: day, done) }
        if done { askAboutParts(of: box) }
    }

    /// Done from its note: today, wherever it stood.
    func finish(_ id: String) {
        knock(.click)
        change { $0.done(id, on: $0.today) }
        askAboutParts(of: .task(id))
    }

    private func askAboutParts(of box: Box) {
        switch box {
        case .task(let id), .rush(let id):
            if !shown.snap.openSubtasks(id).isEmpty { question = NoteOf(id: id) }
        case .chore: break
        }
    }

    func add(_ text: String, today: Bool) {
        let words = Words.spoken(text)
        guard !words.isEmpty else { return }
        knock(.success)
        change { store in _ = today ? store.addTask(words, on: store.today) : store.addTask(words) }
    }

    /// A small tap on the wrist (none in a simulator on the Mac).
    func knock(_ kind: WKHapticType) {
        if !Config.isQuiet { WKInterfaceDevice.current().play(kind) }
    }
}
