// The training: which machine is rested, and its sets written down one by one, right at the
// machine.

import BulletCore
import SwiftUI

struct TrainingPage: View {
    var body: some View {
        Sheet(title: "Training") { Inside() }
    }

    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        @State private var open: Exercise?

        var body: some View {
            let snap = desk.shown.snap, today = desk.shown.today, size = desk.size
            let machines = snap.liveExercises
            VStack(alignment: .leading, spacing: 0) {
                ForEach(machines) { e in
                    let rest = snap.rest(of: e, today: today)
                    Button { open = e } label: {
                        HStack(spacing: 9) {
                            MachineMark(exercise: e, size: size * 1.9)
                            VStack(alignment: .leading, spacing: 0) {
                                Text(e.name).font(hand(size)).foregroundStyle(inks.ink)
                                    .background(alignment: .bottom) {
                                        if rest.state == .due, inks.isColoured { Color(red: 0.55, green: 0.75, blue: 0.47).opacity(0.42).frame(height: size * 0.42).rotationEffect(.degrees(-0.6)) }
                                    }
                                if let last = snap.lifts(of: e.id).last { LastTime(lift: last, exercise: e, today: today) }
                                if rest.state == .rest {
                                    Text(rest.daysLeft == 1 ? "ruht noch 1 Tag" : "ruht noch \(rest.daysLeft) Tage").font(hand(size * 0.78)).foregroundStyle(inks.red)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .opacity(rest.state == .rest ? 0.55 : 1)
                        .padding(.vertical, 6)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                if machines.isEmpty {
                    Text("Geräte und Übungen schreibst du in Bullet auf dem iPhone oder iPad auf. Hier trägst du dann deine Sätze ein.")
                        .font(hand(size)).foregroundStyle(inks.soft)
                }
            }
            .sheet(item: $open) { SetsNote(exercise: $0).environmentObject(desk) }
        }
    }

    /// "70 kg × 10 × 3 · gestern"
    private struct LastTime: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var lift: Lift
        var exercise: Exercise
        var today: DayKey

        var body: some View {
            let sets = lift.sets.map { " × \(Training.num($0))" } ?? ""
            let day = lift.day == today ? "heute" : lift.day == Days.add(today, -1) ? "gestern" : Days.short(lift.day)
            Text("\(Training.num(lift.weight)) \(exercise.isLevel ? "Stufe" : "kg") × \(Training.num(lift.reps))\(sets) · \(day)")
                .font(hand(desk.size * 0.8)).foregroundStyle(inks.soft)
        }
    }
}

/// Today's time on a machine, set by set: turned with the crown, saved with a tap.
struct SetsNote: View {
    var exercise: Exercise
    @Environment(\.dismiss) private var dismiss

    var body: some View { YellowNote { Inside(e: exercise, close: { dismiss() }) } }

    private enum Field { case weight, reps }

    private struct Inside: View {
        @EnvironmentObject private var desk: Desk
        @Environment(\.inks) private var inks
        @Environment(\.hand) private var hand
        var e: Exercise
        var close: () -> Void
        /// as it was before today's sets: they move neither the aim nor the rest
        @State private var aim: Aim?
        @State private var rest: Rest?
        /// turned by hand; before that the grey ones count
        @State private var weight: Double?
        @State private var reps: Double?
        @State private var field = Field.weight
        @State private var crown = 0.0
        @State private var savedAt: Date?
        @State private var strike: Int?
        @FocusState private var isTurning: Bool

        private var lift: Lift? { desk.shown.snap.lifts(of: e.id).last { $0.day == desk.shown.today && !$0.rows.isEmpty } }
        private var unit: String { e.isLevel ? "Stufe" : "kg" }

        var body: some View {
            let size = desk.size
            let rows = lift?.rows ?? []
            HStack(spacing: 7) {
                MachineMark(exercise: e, size: size * 1.7)
                Text(e.name).font(hand(size * 1.05)).foregroundStyle(inks.ink)
            }
            .onAppear(perform: begin)
            if let aim, let w = aim.weight {
                Text("Heute gut: \(aim.sets) × \(Training.num(aim.reps)) bei \(Training.num(w)) \(unit).").font(hand(size * 0.9)).foregroundStyle(inks.soft)
            }
            if let rest, rest.state == .rest {
                Text("Die Muskeln ruhen noch \(rest.daysLeft == 1 ? "1 Tag" : "\(rest.daysLeft) Tage").").font(hand(size * 0.9)).foregroundStyle(inks.red)
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
                HStack(spacing: 6) {
                    Button { withAnimation { strike = strike == i ? nil : i } } label: {
                        HStack(spacing: 6) {
                            Text("Satz \(i + 1)").foregroundStyle(inks.faint)
                            Text("\(Training.num(row.w)) \(unit) × \(Training.num(row.r))").foregroundStyle(inks.ink)
                            Spacer(minLength: 0)
                        }
                        .contentShape(Rectangle())
                    }
                    if strike == i { Button { remove(i) } label: { Text("streichen").foregroundStyle(inks.red).padding(.vertical, 6).contentShape(Rectangle()) } }
                }
                .font(hand(size * 0.95))
                .buttonStyle(.plain)
            }
            if let aim, rows.count >= aim.sets {
                Text(aim.sets == 1 ? "Der Satz ist geschafft – mehr braucht es heute nicht." : "Die \(aim.sets) Sätze sind geschafft – mehr braucht es heute nicht.")
                    .font(hand(size * 0.95)).foregroundStyle(inks.green)
                Button("abschließen") { close() }.buttonStyle(PenButton(name: "abschliessen", isMain: true))
            }
            Text("Satz \(rows.count + 1)").font(hand(size * 0.9)).foregroundStyle(inks.faint).padding(.top, 2)
            HStack(spacing: 6) {
                number(Training.num(nowWeight), unit, isGrey: weight == nil, .weight)
                Text("×").font(hand(size)).foregroundStyle(inks.soft)
                number(Training.num(nowReps), "Wdh", isGrey: reps == nil, .reps)
            }
            .focusable()
            .focused($isTurning)
            .digitalCrownRotation($crown, from: -10_000, through: 10_000, by: 1, sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: !Config.isQuiet)
            .onChange(of: crown) { was, now in turn(Int(now.rounded()) - Int(was.rounded())) }
            Button("✓ Satz speichern") { save() }
                .buttonStyle(PenButton(name: "speichern", isMain: aim.map { rows.count < $0.sets } ?? true))
            if let savedAt {
                // how long the pause has lasted
                Text("Pause ").font(hand(size * 0.9)).foregroundStyle(inks.soft)
                    + Text(savedAt, style: .timer).font(hand(size * 0.9)).foregroundStyle(inks.soft)
            }
        }

        private func begin() {
            guard aim == nil else { return }
            aim = desk.shown.snap.aim(for: e, before: desk.shown.today)
            rest = desk.shown.snap.rest(of: e, today: desk.shown.today, without: lift?.id)
            isTurning = true
        }

        /// (grey: the weight of the set before, or what is good for today)
        private var nowWeight: Double { weight ?? lift?.rows.last?.w ?? aim?.weight ?? (e.isLevel ? 1 : 10) }
        private var nowReps: Double { reps ?? aim?.reps ?? 10 }

        private func number(_ text: String, _ unit: String, isGrey: Bool, _ mine: Field) -> some View {
            Button {
                field = mine
                isTurning = true
            } label: {
                VStack(spacing: -3) {
                    Text(text).font(hand(desk.size * 1.65)).foregroundStyle(isGrey ? inks.soft.opacity(0.7) : inks.ink).lineLimit(1).minimumScaleFactor(0.6)
                    Text(unit).font(hand(desk.size * 0.7)).foregroundStyle(inks.soft)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 3)
                .overlay { HandFrame(name: "feld\(unit)", color: field == mine ? inks.ink : inks.faint.opacity(0.5), width: field == mine ? 1.6 : 1) }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }

        private func turn(_ steps: Int) {
            guard steps != 0 else { return }
            switch field {
            case .weight:
                let step = e.isLevel ? 1 : abs(nowWeight) < 40 ? 0.5 : 2.5
                weight = nowWeight + Double(steps) * step
            case .reps: reps = max(1, nowReps + Double(steps))
            }
        }

        private func save() {
            let (id, w, r) = (lift?.id, nowWeight, nowReps)
            desk.knock(.success)
            desk.change { $0.addSet(id, exerciseId: e.id, on: $0.today, weight: w, reps: r) }
            (weight, reps, strike) = (nil, nil, nil)
            savedAt = Date()
        }

        private func remove(_ i: Int) {
            guard let id = lift?.id else { return }
            strike = nil
            desk.change { $0.removeSet(id, at: i) }
        }
    }
}
