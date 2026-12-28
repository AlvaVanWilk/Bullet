// Today: what is special, appointments, the tasks with their boxes, what is next in a final
// spurt.

import BulletCore
import SwiftUI

struct TodayPage: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    /// folded out: what was ticked in these final spurts
    @State private var unfolded: Set<String> = []

    var body: some View {
        let page = desk.shown.page
        Sheet(title: title(page.day)) {
            Inside(unfolded: $unfolded)
        }
    }

    /// "28 Montag" (or "Montag 28")
    private func title(_ day: DayKey) -> String {
        let name = Days.weekdayName(day), number = Days.dayNumber(day)
        return desk.settings.dayFormat == "tag" ? "\(name) \(number)" : "\(number) \(name)"
    }

    /// (inside the sheet, where its inks are set)
    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        @Binding var unfolded: Set<String>

        var body: some View {
            let page = desk.shown.page, size = desk.size
            let hasPictures = page.lines.contains { $0.project != nil }
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(page.specials.enumerated()), id: \.offset) {
                    Text($0.element).font(hand(size * 0.9)).foregroundStyle(inks.faint).padding(.bottom, 3)
                }
                ForEach(desk.shown.appointments) { a in
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(a.time(on: page.day) ?? (a.allDay ? "ganztags" : "ab 00:00")).foregroundStyle(inks.soft)
                        Text(a.title).foregroundStyle(inks.ink)
                    }
                    .font(hand(size * 0.92))
                    .opacity(a.isPast(Date()) ? 0.4 : 1)
                    .padding(.bottom, 3)
                }
                if !desk.shown.appointments.isEmpty || !page.specials.isEmpty { Color.clear.frame(height: 5) }
                ForEach(page.lines) { line in
                    TodayLine(line: line, margin: hasPictures, isUnfolded: unfolded.contains(line.id)) {
                        withAnimation(.easeOut(duration: 0.2)) { if unfolded.remove(line.id) == nil { unfolded.insert(line.id) } }
                    }
                }
                if page.isFinished {
                    Text("geschafft ✓").font(hand(size * 1.1)).foregroundStyle(inks.green).rotationEffect(.degrees(-4)).padding(.vertical, 5).padding(.leading, 8)
                }
                WriteLine(text: "+ Aufgabe für heute …", ask: "Neue Aufgabe für heute") { desk.add($0, today: true) }
                    .padding(.top, 2)
                ForEach(page.rushes) { Spurt(rush: $0).padding(.top, 20) }
                if desk.isOffline {
                    Text("Gerade keine Verbindung.").font(hand(size * 0.8)).foregroundStyle(inks.faint).padding(.top, 12)
                }
            }
        }
    }
}

/// A line of the day: its box ticks it, its words open its note.
private struct TodayLine: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var line: DayLine
    var margin: Bool
    var isUnfolded: Bool
    var fold: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            LineView(line: line, size: desk.size, lines: 5, margin: margin) { TapBox(line: line, size: desk.size * 1.16) }
                .padding(.vertical, desk.size * 0.24)
                .contentShape(Rectangle())
                .onTapGesture {
                    switch line.what {
                    case .task(let item, _): desk.note = Desk.NoteOf(id: item.task.id)
                    case .folded: fold()
                    case .chore, .household: break
                    }
                }
            if isUnfolded, case .folded(let group) = line.what {
                ForEach(group.rows.flatMap { [$0.item] + $0.subs }) { item in
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        BoxMark(name: item.id, state: item.state, size: desk.size).alignmentGuide(.firstTextBaseline) { $0.height * 0.77 }
                        Text(item.task.text).font(hand(desk.size * 0.9)).foregroundStyle(inks.soft)
                    }
                    .padding(.leading, desk.size * 1.3)
                    .padding(.bottom, 3)
                }
            }
        }
    }
}

/// A box with room for a finger around it.
private struct TapBox: View {
    @EnvironmentObject private var desk: Desk
    var line: DayLine
    var size: CGFloat
    @State private var isTicked: Bool?

    var body: some View {
        if let box = Box(line) {
            Button {
                let done = !(isTicked ?? line.isTicked)
                // (drawn full while the journal is still being written)
                withAnimation(.easeOut(duration: 0.28)) { isTicked = done }
                desk.tick(box, done)
            } label: {
                LineMark(line: line, size: size, isTicked: isTicked)
                    .padding(9)
                    .contentShape(Rectangle())
                    .padding(-9)
            }
            .buttonStyle(.plain)
            .onChange(of: line) { isTicked = nil }
            .accessibilityLabel("\(line.text): \(line.isTicked ? "wieder offen" : "erledigt")")
        } else {
            LineMark(line: line, size: size)
        }
    }
}

/// A final spurt: one thing now, two after it.
private struct Spurt: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var rush: RushBox

    var body: some View {
        let size = desk.size
        VStack(alignment: .leading, spacing: 7) {
            ForEach(Array(rush.next.enumerated()), id: \.element.id) { i, task in
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    RushBoxButton(task: task, size: size * (i == 0 ? 1.2 : 1.08))
                    VStack(alignment: .leading, spacing: 0) {
                        if i < 2 { Text(i == 0 ? "jetzt" : "danach").font(hand(size * 0.72)).foregroundStyle(inks.faint) }
                        Text(task.text).font(hand(size * (i == 0 ? 1.06 : 0.95))).foregroundStyle(inks.ink)
                    }
                    .contentShape(Rectangle())
                    .onTapGesture { desk.note = Desk.NoteOf(id: task.id) }
                }
            }
            if rush.more > 0 { Text("und \(rush.more) weitere").font(hand(size * 0.85)).foregroundStyle(inks.faint) }
            if rush.next.isEmpty, rush.waiting.isEmpty { Text("Alles erledigt.").font(hand(size)).foregroundStyle(inks.soft) }
            if !rush.waiting.isEmpty {
                Text("wartet: \(rush.waiting.map(\.text).joined(separator: ", "))").font(hand(size * 0.85)).foregroundStyle(inks.faint)
            }
            if !rush.next.isEmpty { Text(rush.until).font(hand(size * 0.8)).foregroundStyle(inks.faint) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 9)
        .padding(.top, 16)
        .padding(.bottom, 10)
        .background(Color(Look.ink(of: rush.project)).opacity(inks.isColoured ? 0.06 : 0))
        .overlay { HandFrame(name: "rush\(rush.id)", width: 1.2) }
        .overlay(alignment: .topLeading) {
            HStack(spacing: 4) {
                ProjectMark(project: rush.project, size: size)
                Text.smallCaps("Endspurt · \(rush.project.name)", hand, size * 0.88).foregroundStyle(inks.ink).lineLimit(1)
            }
            .padding(.horizontal, 4)
            .background(inks.paper)
            .padding(.leading, 8)
            .offset(y: -size * 0.6)
        }
    }
}

private struct RushBoxButton: View {
    @EnvironmentObject private var desk: Desk
    var task: Task
    var size: CGFloat
    @State private var isTicked = false

    var body: some View {
        Button {
            withAnimation(.easeOut(duration: 0.28)) { isTicked = true }
            desk.tick(.rush(task.id), true)
        } label: {
            BoxMark(name: "rush\(task.id)", state: isTicked ? .done : .open, isImportant: task.important, size: size)
                .padding(9).contentShape(Rectangle()).padding(-9)
        }
        .buttonStyle(.plain)
        .alignmentGuide(.firstTextBaseline) { $0.height * 0.77 }
        .accessibilityLabel("\(task.text): erledigt")
    }
}
