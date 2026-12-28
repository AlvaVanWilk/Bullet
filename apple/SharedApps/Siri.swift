// "Hey Siri, neue Aufgabe in Bullet": asks what it is and writes it at the end of the master
// list. Also an action in the app Kurzbefehle, for the action button, and on the Watch.

import AppIntents
import BulletCore
import SwiftUI

struct NewTaskIntent: AppIntent {
    static let title: LocalizedStringResource = "Neue Aufgabe"
    static let description = IntentDescription("Schreibt eine Aufgabe ans Ende der Masterliste. „Wichtig“ am Anfang macht sie wichtig.")
    static let openAppWhenRun = false

    @Parameter(title: "Aufgabe", requestValueDialog: "Was soll in die Liste?")
    var text: String

    @Parameter(title: "Gleich in heute", description: "Sie steht dann auch im heutigen Tag.", default: false)
    var today: Bool

    static var parameterSummary: some ParameterSummary {
        Summary("Schreib \(\.$text) in Bullet") { \.$today }
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let hub = Hub.shared
        guard hub.isSignedIn else { return .result(dialog: "Öffne Bullet bitte einmal und melde dich an.") }
        let words = Words.spoken(text)
        let task = hub.journal.change { store in today ? store.addTask(words, on: store.today) : store.addTask(words) }
        guard let task else { return .result(dialog: "Da kam kein Text an.") }
        hub.showInWidgets()
        WatchLink.shared.give(hub.journal.change(\.pendingChanges))
        // (without a network it goes up later: it stands in the journal of this device)
        await hub.sync()
        return .result(dialog: "Steht in Bullet: \(task.text)")
    }
}

struct TodayIntent: AppIntent {
    static let title: LocalizedStringResource = "Was steht heute an"
    static let description = IntentDescription("Sagt, was heute in Bullet noch offen ist.")
    static let openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let hub = Hub.shared
        guard hub.isSignedIn else { return .result(dialog: "Öffne Bullet bitte einmal und melde dich an.") }
        await hub.syncIfOlder(than: 30)
        let today = hub.today
        let snap = hub.journal.snapshot()
        let open = snap.page(of: today, today: today).lines.filter { $0.isOpen && !$0.isIndented }.map(\.text)
        let ahead = await hub.appointments(from: today)?.on(today, hidden: snap.hidden).filter { !$0.isPast(Date()) && !$0.special } ?? []
        let times = ahead.map { a in a.time(on: today).map { "\($0) Uhr \(a.title)" } ?? a.title }
        var says: [String] = []
        if !times.isEmpty { says.append("Termine: \(times.joined(separator: ", ")).") }
        says.append(open.isEmpty ? "Im Tag ist nichts offen." : "Im Tag: \(open.joined(separator: ", ")).")
        return .result(dialog: "\(says.joined(separator: " "))")
    }
}

struct BulletShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: NewTaskIntent(),
            phrases: [
                "Neue Aufgabe in \(.applicationName)", "Neue Aufgabe für \(.applicationName)", "Aufgabe in \(.applicationName)",
                "Schreib etwas in \(.applicationName)", "\(.applicationName) neue Aufgabe",
            ],
            shortTitle: "Neue Aufgabe", systemImageName: "square.and.pencil"
        )
        AppShortcut(
            intent: TodayIntent(),
            phrases: ["Was steht heute in \(.applicationName)", "Was ist heute in \(.applicationName)", "\(.applicationName) heute"],
            shortTitle: "Was steht heute an", systemImageName: "checkmark.square"
        )
    }
}
