import SwiftUI
import WidgetKit

// Watch face complications (#1575): the watch app's numbers (the hours ring,
// or the account's summary) on the watch face and in the Smart Stack. They
// read what the watch app saved from the iPhone (WatchContent, App Group);
// the watch app reloads them when new numbers arrive. Tapping opens the app.

let brandLight = Color(red: 0.62, green: 0.85, blue: 0.64)

struct Entry: TimelineEntry {
    let date: Date
    let content: WatchContent
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), content: .preview) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        let saved = WatchContent.load()
        completion(Entry(date: Date(), content: context.isPreview && !saved.signedIn ? .preview : saved))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // The watch app reloads us when the phone sends new numbers.
        completion(Timeline(entries: [Entry(date: Date(), content: WatchContent.load())], policy: .never))
    }
}

struct CircularView: View {
    let c: WatchContent
    var body: some View {
        if c.signedIn && c.progress >= 0 {
            Gauge(value: max(0, min(1, c.progress))) {
                Image(systemName: "hands.sparkles.fill")
            } currentValueLabel: {
                Text(c.value).minimumScaleFactor(0.5)
            }
            .gaugeStyle(.accessoryCircular)
            .tint(brandLight)
        } else {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    if c.signedIn {
                        Text(c.value).font(.system(size: 17, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).lineLimit(1)
                    } else {
                        Image(systemName: "hands.sparkles.fill").font(.title3)
                    }
                }
                .padding(4)
            }
        }
    }
}

struct RectangularView: View {
    let c: WatchContent
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Image(systemName: "hands.sparkles.fill").foregroundStyle(brandLight)
                Text("VolunTrack").font(.headline).widgetAccentable()
            }
            if c.signedIn {
                Text("\(c.value) \(c.label)").font(.body).lineLimit(1).minimumScaleFactor(0.7)
                if c.progress >= 0 {
                    ProgressView(value: max(0, min(1, c.progress))).tint(brandLight)
                } else if !c.sub.isEmpty {
                    Text(c.sub).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            } else {
                Text("Open VolunTrack on your iPhone", comment: "Complication before the phone has sent anything")
                    .font(.caption).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct InlineView: View {
    let c: WatchContent
    var body: some View {
        if c.signedIn {
            Text("\(Image(systemName: "hands.sparkles.fill")) \(c.value) \(c.label)")
        } else {
            Text("\(Image(systemName: "hands.sparkles.fill")) VolunTrack")
        }
    }
}

struct CornerView: View {
    let c: WatchContent
    var body: some View {
        Image(systemName: "hands.sparkles.fill")
            .font(.title2)
            .widgetLabel {
                if c.signedIn && c.progress >= 0 {
                    Gauge(value: max(0, min(1, c.progress))) { Text(c.value) }
                        .tint(brandLight)
                } else if c.signedIn {
                    Text("\(c.value) \(c.label)")
                } else {
                    Text("VolunTrack")
                }
            }
    }
}

struct ComplicationView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        Group {
            switch family {
            case .accessoryRectangular: RectangularView(c: entry.content)
            case .accessoryInline: InlineView(c: entry.content)
            case .accessoryCorner: CornerView(c: entry.content)
            default: CircularView(c: entry.content)
            }
        }
        .containerBackground(for: .widget) { Color.clear }
    }
}

@main
struct VolunTrackComplications: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VolunTrackComplication", provider: Provider()) { entry in
            ComplicationView(entry: entry)
        }
        .configurationDisplayName("VolunTrack")
        .description(Text("Your hours, or what needs you, on your watch face.", comment: "Complication gallery description"))
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}
