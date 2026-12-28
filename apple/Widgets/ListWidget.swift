// The master list on the Home Screen: what is open, in its order; a dot before what stands in today.

import BulletCore
import SwiftUI
import WidgetKit

struct ListEntry: TimelineEntry {
    var date: Date
    var isSignedIn: Bool
    var lines: [Line]
    var settings: Settings

    struct Line: Identifiable {
        var line: ListLine
        var isToday: Bool
        var color: Tint?
        var id: String { line.id }
    }

    init(_ snap: Snapshot, isSignedIn: Bool, at date: Date) {
        self.date = date
        self.isSignedIn = isSignedIn
        settings = snap.settings
        let today = Days.key(date)
        lines = snap.openLines(now: date.timeIntervalSince1970 * 1000).map { l in
            Line(line: l, isToday: snap.isOpenToday(l.task, today), color: snap.category(l.task.categoryId).map { Look.ink(of: $0) })
        }
    }
}

struct ListProvider: TimelineProvider {
    private static let example: ListEntry = {
        let store = Store()
        for text in ["Blumen gießen", "! Paket zur Post", "Rezept für Samstag heraussuchen", "Fahrrad aufpumpen"] { store.addTask(text) }
        return ListEntry(store.snapshot(), isSignedIn: true, at: Date())
    }()

    func placeholder(in context: Context) -> ListEntry { Self.example }

    func getSnapshot(in context: Context, completion: @escaping (ListEntry) -> Void) {
        completion(Hub.shared.isSignedIn ? ListEntry(Hub.shared.journal.snapshot(), isSignedIn: true, at: Date()) : Self.example)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ListEntry>) -> Void) {
        Job {
            let hub = Hub.shared
            await hub.syncIfOlder(than: 45)
            let now = Date()
            let isSignedIn = hub.isSignedIn
            let snap = isSignedIn ? hub.journal.snapshot() : Snapshot()
            let midnight = Days.date(Days.add(Days.key(now), 1)) ?? now + 24 * 3600
            completion(Timeline(entries: [now, midnight].map { ListEntry(snap, isSignedIn: isSignedIn, at: $0) }, policy: .after(now + 30 * 60)))
        }
    }
}

struct ListWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "masterliste", provider: ListProvider()) { ListPaper(entry: $0) }
            .configurationDisplayName("Masterliste")
            .description("Was in der Masterliste offen ist.")
            .supportedFamilies([.systemMedium, .systemLarge])
            .contentMarginsDisabled()
    }
}

private struct ListPaper: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    var entry: ListEntry

    var body: some View {
        ListPaperLines(entry: entry, most: family == .systemLarge ? 14 : 6, size: family == .systemLarge ? 17 : 15)
            .padding(family == .systemLarge ? 16 : 14)
            .environment(\.hand, Hand(entry.settings))
            .modifier(OnPaper(isColoured: mode == .fullColor))
            .widgetURL(Config.todayLink)
    }
}

private struct ListPaperLines: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: ListEntry
    var most: Int
    var size: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: size * 0.4) {
            Text.smallCaps("Masterliste", hand, size * 1.4).foregroundStyle(inks.ink).widgetAccentable()
            Group {
                if !entry.isSignedIn {
                    Text("Öffne Bullet einmal und melde dich an.").font(hand(size)).foregroundStyle(inks.soft)
                } else {
                    ViewThatFits(in: .vertical) {
                        ForEach((1...most).reversed(), id: \.self) { rows($0) }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    private func rows(_ room: Int) -> some View {
        let shown = entry.lines.count > room ? Array(entry.lines.prefix(max(0, room - 1))) : entry.lines
        let more = entry.lines.count - shown.count
        return VStack(alignment: .leading, spacing: size * 0.28) {
            ForEach(shown) { l in
                HStack(alignment: .firstTextBaseline, spacing: size * 0.35) {
                    Lead(line: l, size: size)
                    Text(l.line.task.text)
                        .foregroundStyle(l.color.map { inks.isColoured ? Color($0) : inks.ink } ?? inks.ink)
                        .opacity(l.line.task.pending == nil ? 1 : 0.5)
                        .lineLimit(1)
                }
                .font(hand(size))
            }
            if more > 0 { Text("und \(more) weitere").font(hand(size * 0.85)).foregroundStyle(inks.faint) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// Before a line of the list: its project's picture, "!" and the dot of what stands in today.
private struct Lead: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var line: ListEntry.Line
    var size: CGFloat

    var body: some View {
        ZStack {
            if let p = line.line.project { ProjectMark(project: p, size: size * 1.05) }
            if line.line.task.important { Text("!").font(hand(size * 1.15)).foregroundStyle(inks.red) }
            else if line.isToday { Circle().fill(inks.ink).frame(width: 4.5, height: 4.5) }
        }
        .frame(width: size * 1.05, height: size * 1.05)
        .alignmentGuide(.firstTextBaseline) { $0.height * 0.8 }
    }
}
