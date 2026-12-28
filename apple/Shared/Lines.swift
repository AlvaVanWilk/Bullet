// A line of a day: its box (each screen puts in its own, one can tap), the words and the
// small marks after them.

import BulletCore
import SwiftUI

struct LineView<Mark: View>: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var line: DayLine
    /// of the writing
    var size: CGFloat = 16
    var lines = 2
    /// room for the pictures of projects before the boxes
    var margin = false
    @ViewBuilder var mark: () -> Mark

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.34) {
            if margin {
                Group { if let p = line.project { ProjectMark(project: p, size: size * 1.05) } else { Color.clear } }
                    .frame(width: size * 1.05, height: size * 1.05)
                    .alignmentGuide(.firstTextBaseline) { $0.height * 0.8 }
            }
            mark().alignmentGuide(.firstTextBaseline) { $0.height * 0.77 }
            words
            Spacer(minLength: 0)
        }
        .padding(.leading, line.isIndented ? size * 1.3 : 0)
        .opacity(isFaded ? 0.45 : 1)
    }

    private var isFaded: Bool {
        if case .task(let item, _) = line.what { return [.migrated, .dropped, .doneBefore].contains(item.state) }
        return false
    }

    @ViewBuilder private var words: some View {
        switch line.what {
        case .task(let item, let part):
            let t = item.task
            Text(t.text).foregroundStyle(item.kind == .deadline ? inks.red : inks.ink)
                .font(hand(part ? size * 0.95 : size))
                .lineLimit(lines)
            if item.state == .pending, let who = t.pending?.who, !who.isEmpty {
                Text("· \(who)").font(hand(size * 0.82)).foregroundStyle(inks.faint).lineLimit(1)
            }
            if t.note != nil { NoteMark(size: size * 0.7) }
            if t.clip { ClipMark(size: size * 0.7) }
            if let c = line.category, inks.isColoured {
                Circle().fill(Color(Look.marker(of: c))).frame(width: size * 0.62, height: size * 0.62).accessibilityLabel(c.name)
            }
        case .household(let item, let clean, let note):
            Text(item.task.text).font(hand(size)).foregroundStyle(inks.ink).lineLimit(lines)
            if let note { Text(note).font(hand(size * 0.82)).foregroundStyle(clean ? inks.green : inks.faint).lineLimit(2) }
        case .chore(let item, let chore, let besides):
            Text(chore.name).font(hand(besides ? size : size * 0.95)).foregroundStyle(inks.ink).lineLimit(lines)
            Text("\(Training.num(item.minutes))′").font(hand(size * 0.82)).foregroundStyle(inks.faint)
        case .folded(let group):
            Text(group.project.name).font(hand(size)).foregroundStyle(inks.ink).lineLimit(1)
            Text("· \(group.count) erledigt").font(hand(size * 0.82)).foregroundStyle(inks.faint).lineLimit(1)
        }
    }
}

extension LineView where Mark == LineMark {
    /// Only to be read.
    init(line: DayLine, size: CGFloat = 16, lines: Int = 2, margin: Bool = false) {
        self.init(line: line, size: size, lines: lines, margin: margin) { LineMark(line: line, size: size * 1.12) }
    }
}

/// The box of a line, or what stands in its place.
struct LineMark: View {
    var line: DayLine
    var size: CGFloat
    /// shown ticked (or not) before the journal says so
    var isTicked: Bool?

    var body: some View {
        switch line.what {
        case .task(let item, _): BoxMark(name: item.id, state: state(item.state), isImportant: item.task.important, size: size)
        case .household(let item, let clean, _): HouseMark(state: item.state, isClean: clean, size: size * 1.08)
        case .chore(let item, let chore, _):
            BoxMark(name: line.id, state: state(item.done ? .done : .open), isImportant: chore.important, size: size)
        case .folded(let group): BoxMark(name: "rushdone\(group.id)", state: .done, size: size)
        }
    }

    private func state(_ was: BoxState) -> BoxState {
        switch isTicked {
        case true?: .done
        case false?: was == .done ? .open : was
        case nil: was
        }
    }
}

extension DayLine {
    /// Whether its box is ticked.
    var isTicked: Bool {
        switch what {
        case .task(let item, _): item.state == .done || item.state == .doneBefore
        case .chore(let item, _, _): item.done
        case .household, .folded: true
        }
    }
}
