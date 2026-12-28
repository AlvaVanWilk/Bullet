// The master list: what is open, in its order, in the ink of its category.

import BulletCore
import SwiftUI

struct ListPage: View {
    @EnvironmentObject private var desk: Desk

    var body: some View {
        Sheet(title: "Masterliste") { Inside() }
    }

    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand

        var body: some View {
            let shown = desk.shown, size = desk.size
            // (only the lines that are seen are drawn)
            LazyVStack(alignment: .leading, spacing: 0) {
                WriteLine(text: "+ Aufgabe …", ask: "Neue Aufgabe") { desk.add($0, today: false) }
                    .padding(.bottom, 7)
                ForEach(shown.list) { l in
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Lead(line: l, isToday: shown.snap.isOpenToday(l.task, shown.today), size: size)
                        Writing(task: l.task, color: shown.snap.category(l.task.categoryId).map { Color(Look.ink(of: $0)) }, size: size)
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, size * 0.24)
                    .contentShape(Rectangle())
                    .onTapGesture { desk.note = Desk.NoteOf(id: l.task.id) }
                }
                if shown.list.isEmpty { Text("Die Liste ist leer.").font(hand(size)).foregroundStyle(inks.faint) }
            }
        }
    }

    private struct Writing: View {
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var task: Task
        var color: Color?
        var size: CGFloat

        var body: some View {
            let who = task.pending.map { " · \($0.who)" } ?? ""
            (Text(task.text).foregroundStyle(inks.isColoured ? color ?? inks.ink : inks.ink) + Text(who).foregroundStyle(inks.faint))
                .font(hand(size))
                .opacity(task.pending == nil ? 1 : 0.55)
        }
    }

    /// Before the words: the picture of the project, "!", the dot of what stands in today, or
    /// the hourglass of what lies with someone else.
    private struct Lead: View {
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var line: ListLine
        var isToday: Bool
        var size: CGFloat

        var body: some View {
            ZStack {
                if line.task.isHousehold { HouseMark(size: size * 1.05) }
                if let p = line.project { ProjectMark(project: p, size: size * 1.1) }
                if line.task.pending != nil {
                    Drawn(stroke: Drawings.waiting, on: BoxDrawing.size).pen(inks.faint, 1.3).frame(width: size * 1.1, height: size * 1.1)
                } else if line.task.important {
                    Text("!").font(hand(size * 1.2)).foregroundStyle(inks.red)
                }
                if isToday { Circle().fill(inks.ink).frame(width: 5, height: 5).offset(x: line.task.important ? -size * 0.42 : 0) }
            }
            .frame(width: size * 1.05, height: size * 1.05)
            .alignmentGuide(.firstTextBaseline) { $0.height * 0.8 }
        }
    }
}
