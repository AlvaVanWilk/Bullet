// The pages, lying side by side: above, the cover with the title beside the clock; below,
// dotted paper.

import BulletCore
import SwiftUI

struct Pages: View {
    @EnvironmentObject private var desk: Desk
    @State private var at = 0

    var body: some View {
        Group {
            if desk.shown.isSignedIn {
                TabView(selection: $at) {
                    TodayPage().tag(0)
                    ListPage().tag(1)
                    TrainingPage().tag(2)
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                // (down at the very edge, over as little of the writing as can be)
                .overlay(alignment: .bottom) { PageDots(at: at, of: 3).padding(.bottom, 3) }
                .ignoresSafeArea()
                .sheet(item: $desk.note) { TaskNote(id: $0.id).environmentObject(desk) }
                .sheet(item: $desk.question) { PartsQuestion(id: $0.id).environmentObject(desk) }
            } else {
                Welcome()
            }
        }
        .environment(\.hand, desk.hand)
        .onOpenURL { _ in
            at = 0
            desk.note = nil
        }
    }
}

/// Which page it is: three small dots drawn with the pen.
private struct PageDots: View {
    @Environment(\.isLuminanceReduced) private var isDimmed
    var at: Int
    var of: Int

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<of, id: \.self) { i in
                Circle().strokeBorder(Color.ink, lineWidth: 1).background(Circle().fill(i == at ? Color.ink : .clear)).frame(width: 6, height: 6)
            }
        }
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(Capsule().fill(Color.paper.opacity(0.92)))
        .opacity(isDimmed ? 0 : 1)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct Sheet<Content: View>: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.isLuminanceReduced) private var isDimmed
    @Environment(\.hand) private var hand
    var title: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        GeometryReader { g in
            let top = max(g.safeAreaInsets.top, 28)
            let side = max(g.safeAreaInsets.leading, 2)
            let sheet = UnevenRoundedRectangle(topLeadingRadius: 11, topTrailingRadius: 11, style: .continuous)
            ZStack(alignment: .topLeading) {
                isDimmed ? Color.black : desk.cover
                ScrollView {
                    VStack(alignment: .leading, spacing: 0, content: content)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, side + 8)
                        .padding(.top, 9)
                        .padding(.bottom, g.safeAreaInsets.bottom + 24)
                }
                .scrollIndicators(.hidden)
                .background { DottedPaper() }
                .clipShape(sheet)
                .padding(.top, top)
                // (the clock stands on the right)
                Text.smallCaps(title, hand, 20)
                    .foregroundStyle(isDimmed ? Color(white: 0.8) : Color.paper)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .frame(width: g.size.width * 0.58, height: top, alignment: .leading)
                    .padding(.leading, side + 9)
            }
            .ignoresSafeArea()
        }
        .environment(\.inks, isDimmed ? .dimmed : .onPaper)
    }
}

/// Before the iPhone has given the Watch its journal.
private struct Welcome: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.hand) private var hand

    var body: some View {
        Sheet(title: "Bullet") {
            Text("Öffne Bullet einmal auf dem iPhone und melde dich dort an. Dann steht hier dein Tag.")
                .font(hand(desk.size))
                .foregroundStyle(Color.ink)
        }
    }
}

/// A line to write on (dictated, scribbled or typed, as the Watch offers it).
struct WriteLine: View {
    @EnvironmentObject private var desk: Desk
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var text: String
    var ask: String
    var onWritten: (String) -> Void

    var body: some View {
        TextFieldLink(prompt: Text(ask)) {
            Text(text).font(hand(desk.size)).foregroundStyle(inks.faint)
                .frame(maxWidth: .infinity, minHeight: 34, alignment: .leading)
                .overlay(alignment: .bottom) {
                    Line().stroke(inks.faint, style: StrokeStyle(lineWidth: 1, dash: [4, 4])).frame(height: 1)
                }
                .contentShape(Rectangle())
        } onSubmit: { onWritten($0) }
            .buttonStyle(.plain)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path { Path { p in p.move(to: CGPoint(x: rect.minX, y: rect.midY)); p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)) } }
    }
}

/// A button as on the notes of the page: words in a box drawn with the pen.
struct PenButton: ButtonStyle {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var name: String
    var isMain = false
    var size: CGFloat = 17

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(hand(size))
            .foregroundStyle(inks.ink)
            .frame(maxWidth: .infinity, minHeight: 36)
            .background(inks.ink.opacity(isMain ? 0.09 : 0))
            .overlay { HandFrame(name: name, width: isMain ? 1.5 : 1.1) }
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
    }
}
