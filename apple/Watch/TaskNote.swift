// The note of a task, on yellow paper: done, into today, pushed on, with whom it lies. And
// the question that comes when a task is done while parts of it are open.

import BulletCore
import SwiftUI

/// Yellow paper, filling the screen below the clock.
struct YellowNote<Content: View>: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.isLuminanceReduced) private var isDimmed
    @ViewBuilder var content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 9, content: content)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 6)
                .padding(.bottom, 12)
        }
        .scrollIndicators(.hidden)
        .containerBackground(isDimmed ? .black : Color.postIt, for: .navigation)
        .background {
            GeometryReader { g in
                ZStack(alignment: .top) {
                    isDimmed ? Color.black : Color.postIt
                    // (the clock is white: it stands on the cover, as on the pages)
                    if !isDimmed { desk.cover.frame(height: g.safeAreaInsets.top) }
                }
                .ignoresSafeArea()
            }
        }
        .environment(\.inks, isDimmed ? .dimmed : .onPostIt)
        .environment(\.hand, desk.hand)
    }
}

struct TaskNote: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.dismiss) private var dismiss
    var id: String

    var body: some View {
        YellowNote {
            if let task = desk.shown.snap.task(id) { Inside(task: task, close: { dismiss() }) }
        }
    }

    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var task: Task
        var close: () -> Void
        @State private var isGiving = false

        var body: some View {
            let shown = desk.shown, size = desk.size
            let isToday = shown.snap.isOpenToday(task, shown.today)
            Text(task.text).font(hand(size * 1.1)).foregroundStyle(inks.ink)
            where_
            if let note = task.note { Text(note).font(hand(size * 0.92)).foregroundStyle(inks.soft) }
            if task.isHousehold {
                if !isToday { Button("→ in heute") { desk.change { $0.write(task.id, into: $0.today) }; close() }.buttonStyle(PenButton(name: "heute")) }
            } else if let day = task.doneDay {
                Text("✓ erledigt \(day == shown.today ? "heute" : "am \(Days.short(day))")").font(hand(size)).foregroundStyle(inks.green)
                Button("wieder offen") { desk.change { $0.setDone(task.id, false) }; close() }.buttonStyle(PenButton(name: "offen"))
            } else {
                Button("✓ erledigt") { close(); desk.finish(task.id) }.buttonStyle(PenButton(name: "erledigt", isMain: true))
                if isToday {
                    if isDeadline { Button("> auf morgen schieben") { desk.change { $0.setDeferred(task.id, true) }; close() }.buttonStyle(PenButton(name: "morgen")) }
                } else {
                    Button("→ in heute") { desk.change { $0.write(task.id, into: $0.today) }; close() }.buttonStyle(PenButton(name: "heute"))
                }
                if let pending = task.pending {
                    Text("wartet auf \(pending.who)").font(hand(size * 0.92)).foregroundStyle(inks.soft)
                    Button("wartet nicht mehr") { desk.change { $0.setPending(task.id, nil) } }.buttonStyle(PenButton(name: "zurueck"))
                } else if isGiving {
                    Names(names: shown.snap.pendingNames) { who in
                        desk.change { $0.setPending(task.id, who) }
                        close()
                    }
                } else {
                    Button("wartet auf …") { withAnimation { isGiving = true } }.buttonStyle(PenButton(name: "wartet"))
                }
            }
        }

        /// It stands in today by itself, as a deadline.
        private var isDeadline: Bool {
            desk.shown.page.lines.contains { if case .task(let item, false) = $0.what { item.task.id == task.id && item.kind == .deadline && item.state != .migrated } else { false } }
        }

        /// What it belongs to: a part of another task, its project, its category.
        @ViewBuilder private var where_: some View {
            let snap = desk.shown.snap, size = desk.size
            if let parent = snap.task(task.parentId) {
                Text("Teil von: \(parent.text)").font(hand(size * 0.85)).foregroundStyle(inks.soft)
            }
            if let p = snap.project(task.projectId) {
                HStack(spacing: 5) {
                    ProjectMark(project: p, size: size)
                    Text(p.name).font(hand(size * 0.85)).foregroundStyle(inks.soft)
                }
            } else if let c = snap.category(task.categoryId) {
                HStack(spacing: 6) {
                    Circle().fill(Color(Look.marker(of: c))).frame(width: 11, height: 11)
                    Text(c.name).font(hand(size * 0.85)).foregroundStyle(inks.soft)
                }
            }
        }
    }
}

/// Whom something is given to: those of before, or someone new.
struct Names: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var names: [String]
    var pick: (String) -> Void

    var body: some View {
        Text("wartet auf …").font(hand(desk.size * 0.92)).foregroundStyle(inks.soft)
        ForEach(names.prefix(8), id: \.self) { who in
            Button(who) { pick(who) }.buttonStyle(PenButton(name: "wer\(who)"))
        }
        WriteLine(text: "jemand anderes …", ask: "Auf wen wartet es?") { pick($0) }
    }
}

/// Some parts were still open when the task was ticked: done as well, with someone else, or
/// still open? (Closed without an answer, they stay as they are.)
struct PartsQuestion: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.dismiss) private var dismiss
    var id: String

    var body: some View {
        YellowNote { Inside(id: id, close: { dismiss() }) }
    }

    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var id: String
        var close: () -> Void
        /// the parts as they were when the question came
        @State private var parts: [Task] = []
        @State private var choices: [String: Store.Settling] = [:]
        @State private var who: String?

        var body: some View {
            let size = desk.size
            Text("Unter „\(desk.shown.snap.task(id)?.text ?? "")“ sind Teile offen:").font(hand(size)).foregroundStyle(inks.ink)
                .onAppear {
                    parts = desk.shown.snap.openSubtasks(id)
                    choices = Dictionary(uniqueKeysWithValues: parts.map { ($0.id, $0.pending == nil ? .open : .pending) })
                }
            if parts.count > 1 {
                Row(text: "alle", choice: Set(choices.values).count == 1 ? choices.values.first : nil) { all in
                    for p in parts { choices[p.id] = all }
                }
            }
            ForEach(parts) { p in
                Row(text: p.text, choice: choices[p.id]) { choices[p.id] = $0 }
            }
            // whom they lie with, if it is not known yet
            if parts.contains(where: { choices[$0.id] == .pending && $0.pending == nil }) {
                if let who {
                    Button("wartet auf \(who)") { self.who = nil }.buttonStyle(PenButton(name: "wer"))
                } else {
                    Names(names: guessed) { who = $0 }
                }
            }
            Button("fertig") {
                let given = parts.map { (id: $0.id, choice: choices[$0.id] ?? .open) }, name = who ?? ""
                desk.change { $0.settleSubtasks(of: id, given, who: name) }
                close()
            }
            .buttonStyle(PenButton(name: "fertig", isMain: true))
            Button("abbrechen") {
                desk.change { $0.setDone(id, false) }
                close()
            }
            .buttonStyle(PenButton(name: "abbrechen"))
        }

        /// A name out of the words of the tasks ("an Claude") first.
        private var guessed: [String] {
            let texts = parts.map(\.text) + [desk.shown.snap.task(id)?.text ?? ""]
            let found = texts.compactMap(Words.someone)
            let known = desk.shown.snap.pendingNames
            return found.prefix(1).filter { !known.contains($0) } + known
        }
    }

    /// Tapping goes round: open, done, with someone else.
    private struct Row: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var text: String
        var choice: Store.Settling?
        var pick: (Store.Settling) -> Void

        var body: some View {
            Button {
                desk.knock(.click)
                pick(choice == .open ? .done : choice == .done ? .pending : .open)
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    BoxMark(name: "teil\(text)", state: choice == .done ? .done : choice == .pending ? .pending : .open, size: desk.size * 1.15)
                        .alignmentGuide(.firstTextBaseline) { $0.height * 0.77 }
                    VStack(alignment: .leading, spacing: 0) {
                        Text(text).font(hand(desk.size)).foregroundStyle(inks.ink)
                        Text(choice == .done ? "erledigt" : choice == .pending ? "wartet auf …" : choice == .open ? "offen" : "verschieden")
                            .font(hand(desk.size * 0.78)).foregroundStyle(inks.soft)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}
