// Bullet on the watch face and in the smart stack: how much is open today, and what comes next.

import SwiftUI
import WidgetKit

@main struct BulletComplications: WidgetBundle {
    var body: some Widget { TodayComplication() }
}

struct TodayComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "heute", provider: TodayProvider()) { entry in
            TodaySmall(entry: entry).containerBackground(for: .widget) { DottedPaper() }
        }
        .configurationDisplayName("Heute")
        .description("Was heute in Bullet offen ist.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}
