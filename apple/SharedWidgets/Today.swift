// Today for the widgets of iPhone and iPad and the complications of the Watch: they sync
// with the server themselves, now and then, and show what the journal of the device says.

import BulletCore
import SwiftUI
import WidgetKit

struct TodayEntry: TimelineEntry {
    var date: Date
    var isSignedIn = true
    var page: DayPage
    var appointments: [Appointment] = []
    var settings = Settings()

    var day: DayKey { page.day }
    /// (what is over goes)
    var ahead: [Appointment] { appointments.filter { !$0.isPast(date) } }
    /// in the smart stack of the Watch a day with something to do stands further up
    var relevance: TimelineEntryRelevance? { TimelineEntryRelevance(score: page.open > 0 ? 10 : 1) }

    init(_ snap: Snapshot, _ appointments: Appointments?, at date: Date) {
        self.date = date
        let day = Days.key(date)
        page = snap.page(of: day, today: day)
        let all = appointments?.on(day, hidden: snap.hidden) ?? []
        self.appointments = all.filter { !$0.special }
        page.specials += all.filter(\.special).map(\.title)
        settings = snap.settings
    }

    /// Before there is anything to show, and in the gallery of widgets.
    static let example: TodayEntry = {
        let store = Store()
        for text in ["Blumen gießen", "! Paket zur Post", "Rezept für Samstag heraussuchen"] { store.addTask(text, on: store.today) }
        return TodayEntry(store.snapshot(), nil, at: Date())
    }()
}

struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry { .example }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        let hub = Hub.shared
        guard hub.isSignedIn else { return completion(.example) }
        let kept = Appointments.kept(in: Config.folder, for: hub.journal.person)
        completion(TodayEntry(hub.journal.snapshot(), kept, at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        Job { completion(await Self.timeline()) }
    }

    static func timeline() async -> Timeline<TodayEntry> {
        let hub = Hub.shared
        await hub.syncIfOlder(than: 45)
        let now = Date()
        let today = Days.key(now)
        guard hub.isSignedIn else {
            var entry = TodayEntry(Snapshot(), nil, at: now)
            entry.isSignedIn = false
            // (the app has the widgets drawn anew as soon as someone signs in)
            return Timeline(entries: [entry], policy: .after(now + 3 * 3600))
        }
        let appointments = await hub.appointments(from: today)
        let snap = hub.journal.snapshot()
        // it changes by itself when an appointment is over, and at midnight
        let midnight = Days.date(Days.add(today, 1)) ?? now + 24 * 3600
        let ends = (appointments?.on(today, hidden: snap.hidden) ?? []).filter { !$0.allDay }.compactMap(\.to).filter { $0 > now && $0 < midnight }
        let entries = ([now] + Set(ends).sorted() + [midnight]).map { TodayEntry(snap, appointments, at: $0) }
        return Timeline(entries: entries, policy: .after(now + 30 * 60))
    }
}

// --- the small ones: Lock Screen, watch faces, smart stack -----------------------------------------

struct TodaySmall: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var isOnPaper
    var entry: TodayEntry

    var body: some View {
        Group {
            switch family {
            case .accessoryInline: Text(line)
            case .accessoryRectangular: TodayLines(entry: entry)
            #if os(watchOS)
            case .accessoryCorner: TodayBox(entry: entry, size: 30).widgetLabel(short)
            #endif
            default:
                ZStack {
                    AccessoryWidgetBackground()
                    TodayBox(entry: entry, size: 34)
                }
            }
        }
        .environment(\.hand, Hand(entry.settings))
        .environment(\.inks, mode != .fullColor ? .oneColour : isOnPaper && family == .accessoryRectangular ? .onPaper : .dimmed)
        .widgetURL(Config.todayLink)
    }

    private var short: String {
        if !entry.isSignedIn { return "Bullet öffnen" }
        if entry.page.isFinished { return "geschafft" }
        return entry.page.open == 0 ? "nichts offen" : "\(entry.page.open) offen"
    }

    /// "3 offen · 9:30 Zahnarzt"
    private var line: String {
        let next = entry.ahead.first { !$0.allDay }.map { a in "\(a.time(on: entry.day) ?? "") \(a.title)".trimmingCharacters(in: .whitespaces) }
        return next.map { "\(short) · \($0)" } ?? short
    }
}

/// The box of a task, with the number of open ones in it; ticked when all is done.
struct TodayBox: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: TodayEntry
    var size: CGFloat

    var body: some View {
        let open = entry.page.open
        ZStack {
            BoxMark(name: "complication", state: entry.page.isFinished ? .done : .open, size: size * 1.35)
            if open > 0 { Text(String(open)).font(hand(size * (open > 9 ? 0.52 : 0.64))).foregroundStyle(inks.ink) }
        }
        .widgetAccentable()
        .accessibilityElement()
        .accessibilityLabel(open > 0 ? "\(open) offen" : entry.page.isFinished ? "Alles erledigt" : "Nichts offen")
    }
}

/// The next appointment and the first open ones.
private struct TodayLines: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: TodayEntry
    private let size: CGFloat = 14

    var body: some View {
        let next = entry.ahead.first { !$0.allDay }
        let (lines, more) = entry.page.fitting(next == nil ? 3 : 2)
        VStack(alignment: .leading, spacing: 0) {
            if !entry.isSignedIn {
                Text("Bullet einmal öffnen").font(hand(size)).foregroundStyle(inks.soft)
            } else {
                if let next {
                    Text("\(next.time(on: entry.day) ?? "") \(next.title)").font(hand(size)).foregroundStyle(inks.soft).lineLimit(1).widgetAccentable()
                }
                ForEach(lines) { LineView(line: $0, size: size, lines: 1) }
                if more > 0 { Text("und \(more) weitere").font(hand(size * 0.85)).foregroundStyle(inks.faint) }
                if lines.isEmpty, more == 0 {
                    Text(entry.page.isFinished ? "geschafft ✓" : "heute steht nichts an").font(hand(size)).foregroundStyle(entry.page.isFinished ? inks.green : inks.faint)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
