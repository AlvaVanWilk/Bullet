// Today as a slip of dotted paper on the Home Screen: appointments, tasks with boxes to tick,
// what is next in a final spurt. The small forms for the Lock Screen are in SharedWidgets.

import BulletCore
import SwiftUI
import WidgetKit

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "heute", provider: TodayProvider()) { TodayPaper(entry: $0) }
            .configurationDisplayName("Heute")
            .description("Termine und Aufgaben von heute, zum Abhaken.")
            .supportedFamilies([
                .systemSmall, .systemMedium, .systemLarge, .systemExtraLarge,
                .accessoryCircular, .accessoryRectangular, .accessoryInline,
            ])
            .contentMarginsDisabled()
    }
}

struct TodayPaper: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    var entry: TodayEntry

    var body: some View {
        Group {
            switch family {
            case .systemSmall: Small(entry: entry)
            case .systemMedium: Medium(entry: entry)
            case .systemLarge: Large(entry: entry)
            case .systemExtraLarge: ExtraLarge(entry: entry)
            default: TodaySmall(entry: entry)
            }
        }
        .environment(\.hand, Hand(entry.settings))
        .modifier(OnPaper(isColoured: mode == .fullColor))
    }
}

/// The paper under a widget; tinted by the Home Screen it has none, and one ink.
struct OnPaper: ViewModifier {
    var isColoured: Bool

    func body(content: Content) -> some View {
        content
            .environment(\.inks, isColoured ? .onPaper : .oneColour)
            .containerBackground(for: .widget) { DottedPaper() }
    }
}

private struct Small: View {
    var entry: TodayEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Heading(entry: entry, size: 19)
            if let next = entry.ahead.first(where: { !$0.allDay }) { AppointmentLine(appointment: next, day: entry.day, size: 13.5) }
            Lines(entry: entry, most: 6, size: 14.5, gap: 0.24, lines: 1, margin: false)
        }
        .padding(13)
        .widgetURL(Config.todayLink)
    }
}

private struct Medium: View {
    var entry: TodayEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Heading(entry: entry, size: 21)
            HStack(alignment: .top, spacing: 14) {
                Lines(entry: entry, most: 6, size: 15, gap: 0.2, lines: 1, margin: false)
                if !entry.appointments.isEmpty || !entry.page.specials.isEmpty {
                    AppointmentList(entry: entry, most: 5, size: 14).frame(width: 122)
                }
            }
        }
        .padding(.horizontal, 15)
        .padding(.vertical, 11)
        .widgetURL(Config.todayLink)
    }
}

private struct Large: View {
    var entry: TodayEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Heading(entry: entry, size: 25)
            if !entry.appointments.isEmpty || !entry.page.specials.isEmpty { AppointmentList(entry: entry, most: 5, size: 15.5) }
            Lines(entry: entry, most: 14, size: 17, gap: 0.2, lines: 2, margin: true)
            if let rush = entry.page.rushes.first(where: { !$0.next.isEmpty }) { Spurt(rush: rush, day: entry.day, most: 2, size: 16) }
        }
        .padding(16)
        .widgetURL(Config.todayLink)
    }
}

private struct ExtraLarge: View {
    var entry: TodayEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Heading(entry: entry, size: 27)
            HStack(alignment: .top, spacing: 26) {
                Lines(entry: entry, most: 14, size: 17.5, lines: 2, margin: true)
                VStack(alignment: .leading, spacing: 14) {
                    AppointmentList(entry: entry, most: 7, size: 16.5)
                    ForEach(entry.page.rushes.filter { !$0.next.isEmpty }.prefix(2)) { Spurt(rush: $0, day: entry.day, most: 3, size: 16) }
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .padding(18)
        .widgetURL(Config.todayLink)
    }
}

// --- the parts of the page ---------------------------------------------------------------------------

private struct Heading: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: TodayEntry
    var size: CGFloat

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            DayTitle(day: entry.day, format: entry.settings.dayFormat, size: size).foregroundStyle(inks.ink).layoutPriority(1)
            if entry.page.isFinished {
                Text("geschafft ✓").font(hand(size * 0.72)).foregroundStyle(inks.green).lineLimit(1).minimumScaleFactor(0.7).rotationEffect(.degrees(-4))
            }
            Spacer(minLength: 0)
        }
        .widgetAccentable()
    }
}

private struct AppointmentLine: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var appointment: Appointment
    var day: DayKey
    var size: CGFloat
    var isPast = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.4) {
            Text(appointment.time(on: day) ?? (appointment.allDay ? "ganztags" : "ab 00:00")).foregroundStyle(inks.soft)
            Text(appointment.title).foregroundStyle(inks.ink).lineLimit(1)
        }
        .font(hand(size))
        .opacity(isPast ? 0.4 : 1)
    }
}

/// What is special on the day, then the appointments (what is over goes first where there is no room).
private struct AppointmentList: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: TodayEntry
    var most: Int
    var size: CGFloat

    var body: some View {
        let specials = entry.page.specials.prefix(most)
        let room = most - specials.count
        let list = entry.appointments.count > room ? entry.ahead : entry.appointments
        VStack(alignment: .leading, spacing: size * 0.22) {
            ForEach(Array(specials.enumerated()), id: \.offset) { Text($0.element).font(hand(size)).foregroundStyle(inks.faint).lineLimit(1) }
            ForEach(list.prefix(room)) { AppointmentLine(appointment: $0, day: entry.day, size: size, isPast: $0.isPast(entry.date)) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// As many lines as there is room for: what is over goes first.
private struct Lines: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var entry: TodayEntry
    var most: Int
    var size: CGFloat
    /// between two of them, in parts of the size
    var gap: CGFloat = 0.3
    var lines: Int
    var margin: Bool

    var body: some View {
        Group {
            if !entry.isSignedIn {
                Text("Öffne Bullet einmal und melde dich an.").font(hand(size)).foregroundStyle(inks.soft)
            } else if entry.page.lines.isEmpty {
                Text("Im Tag steht nichts.").font(hand(size)).foregroundStyle(inks.faint)
            } else {
                ViewThatFits(in: .vertical) {
                    ForEach((1...most).reversed(), id: \.self) { rows($0) }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func rows(_ room: Int) -> some View {
        let (shown, more) = entry.page.fitting(room)
        let hasPictures = margin && shown.contains { $0.project != nil }
        return VStack(alignment: .leading, spacing: size * gap) {
            ForEach(shown) { line in
                LineView(line: line, size: size, lines: lines, margin: hasPictures) { TickBox(line: line, day: entry.day, size: size * 1.15) }
            }
            if more > 0 { Text("und \(more) weitere").font(hand(size * 0.85)).foregroundStyle(inks.faint).padding(.leading, size * 0.2) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// The box of a final spurt: the one to do now, and after it.
private struct Spurt: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var rush: RushBox
    var day: DayKey
    var most: Int
    var size: CGFloat

    var body: some View {
        let color = inks.isColoured ? Color(Look.ink(of: rush.project)) : inks.ink
        VStack(alignment: .leading, spacing: size * 0.3) {
            ForEach(rush.next.prefix(most)) { task in
                HStack(alignment: .firstTextBaseline, spacing: size * 0.35) {
                    Text(task.id == rush.next.first?.id ? "jetzt" : task.id == rush.next.dropFirst().first?.id ? "danach" : "")
                        .font(hand(size * 0.75)).foregroundStyle(inks.faint).frame(width: size * 2.6, alignment: .leading)
                    RushTickBox(task: task, day: day, size: size * 1.12).alignmentGuide(.firstTextBaseline) { $0.height * 0.77 }
                    Text(task.text).font(hand(size)).foregroundStyle(inks.ink).lineLimit(1)
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(.horizontal, 9)
        .padding(.top, size * 0.75)
        .padding(.bottom, size * 0.5)
        .background(color.opacity(inks.isColoured ? 0.06 : 0))
        .overlay { HandFrame(name: "rush\(rush.id)", color: inks.ink, width: 1.2) }
        .overlay(alignment: .topLeading) {
            HStack(spacing: 4) {
                ProjectMark(project: rush.project, size: size)
                Text.smallCaps("Endspurt · \(rush.project.name)", hand, size * 0.92).lineLimit(1)
            }
            .foregroundStyle(inks.ink)
            .padding(.horizontal, 5)
            .background(inks.paper)
            .offset(x: 10, y: -size * 0.62)
        }
        .padding(.top, size * 0.6)
    }
}
