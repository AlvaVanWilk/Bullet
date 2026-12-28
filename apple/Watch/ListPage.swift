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
                    ListLineView(line: l, isToday: shown.snap.isOpenToday(l.task, shown.today), category: shown.snap.category(l.task.categoryId), size: size)
                    .padding(.vertical, size * 0.24)
                    .contentShape(Rectangle())
                    .onTapGesture { desk.note = Desk.NoteOf(id: l.task.id) }
                }
                if shown.list.isEmpty { Text("Die Liste ist leer.").font(hand(size)).foregroundStyle(inks.faint) }
            }
        }
    }
}
