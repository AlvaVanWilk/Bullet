// A box ticked on the Home Screen: written into the journal at once, then sent.

import AppIntents
import BulletCore
import os
import SwiftUI
import WidgetKit

/// (What is to become of the box goes with it: iOS does not always fill in the value of a
/// `SetValueIntent`, and then nothing at all would happen.)
struct TickIntent: AppIntent {
    static let title: LocalizedStringResource = "Abhaken"
    static let isDiscoverable = false

    @Parameter(title: "Kästchen") var box: String
    @Parameter(title: "Tag") var day: String
    @Parameter(title: "Erledigt") var done: Bool

    init() {}
    init(_ box: Box, on day: DayKey, done: Bool) {
        self.box = box.text
        self.day = day
        self.done = done
    }

    func perform() async throws -> some IntentResult {
        guard let box = Box(text: box) else { return .result() }
        Hub.shared.tick(box, on: day, done)
        note("written")
        let outcome = await Hub.shared.sync()
        note("synced: \(outcome)")
        // (the other widgets, too)
        Hub.shared.showInWidgets()
        // (last: nothing else waits for what the system says about reminders)
        await Reminding.plan()
        note("planned")
        return .result()
    }

    /// How far it came, for the probes in the simulators (../Probe/github.sh prints it).
    private func note(_ what: String) {
        #if targetEnvironment(simulator)
        Logger(subsystem: "bullet.probe", category: "widget").error("tick \(what, privacy: .public)")
        #endif
    }
}

/// A box to tick: drawn full as soon as it is touched.
struct TickBox: View {
    var line: DayLine
    var day: DayKey
    var size: CGFloat

    var body: some View {
        if let box = Box(line) {
            Toggle(isOn: line.isTicked, intent: TickIntent(box, on: day, done: !line.isTicked)) { Text(line.text) }
                .toggleStyle(Style(line: line, size: size))
        } else {
            LineMark(line: line, size: size)
        }
    }

    private struct Style: ToggleStyle {
        var line: DayLine
        var size: CGFloat

        func makeBody(configuration: Configuration) -> some View {
            LineMark(line: line, size: size, isTicked: configuration.isOn == line.isTicked ? nil : configuration.isOn)
                // (a finger needs more room than the box has)
                .padding(.vertical, size * 0.18)
                .padding(.leading, size * 0.5)
                .contentShape(Rectangle())
                .padding(.vertical, size * -0.18)
                .padding(.leading, size * -0.5)
                .accessibilityLabel(line.text)
        }
    }
}

/// The same for a task of a final spurt.
struct RushTickBox: View {
    var task: Task
    var day: DayKey
    var size: CGFloat

    var body: some View {
        Toggle(isOn: false, intent: TickIntent(.rush(task.id), on: day, done: true)) { Text(task.text) }
            .toggleStyle(Style(task: task, size: size))
    }

    private struct Style: ToggleStyle {
        var task: Task
        var size: CGFloat

        func makeBody(configuration: Configuration) -> some View {
            BoxMark(name: "rush\(task.id)", state: configuration.isOn ? .done : .open, isImportant: task.important, size: size).contentShape(Rectangle())
                .accessibilityLabel(task.text)
        }
    }
}
