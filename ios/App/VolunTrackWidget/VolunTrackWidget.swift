import SwiftUI
import WidgetKit

// Home Screen and Lock Screen widgets (#1563). The app works out what to show
// in the person's language (src/lib/widgetContent.js) and saves it in the App
// Group through ProgressWidgetPlugin (App/WidgetBridge.swift); this only
// reads it. Nothing is fetched here and nothing leaves the phone.

let appGroup = "group.com.voluntrack.voluntrack"
let widgetKey = "voluntrack.widget"

struct WidgetContent: Codable {
    var signedIn: Bool = false
    var value: String = ""
    var label: String = ""
    var sub: String = ""
    var progress: Double = -1
    var path: String = "/"
    var actionLabel: String = ""
    var actionPath: String = ""

    static func load() -> WidgetContent {
        guard let data = UserDefaults(suiteName: appGroup)?.data(forKey: widgetKey),
              let content = try? JSONDecoder().decode(WidgetContent.self, from: data) else { return WidgetContent() }
        return content
    }

    static let preview = WidgetContent(signedIn: true, value: "12.5", label: "of 40 hours", sub: "🔥 5-week streak", progress: 0.31, path: "/dashboard", actionLabel: "Log hours", actionPath: "/log")
}

/// voluntrack://app<path>, which the app opens through the Capacitor App
/// plugin's appUrlOpen (src/lib/platform.js). Only plain paths get through.
func appURL(_ path: String) -> URL {
    let ok = path.range(of: "^/[A-Za-z0-9_/-]*$", options: .regularExpression) != nil
    return URL(string: "voluntrack://app" + (ok ? path : "/"))!
}

struct Entry: TimelineEntry {
    let date: Date
    let content: WidgetContent
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), content: .preview) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        let saved = WidgetContent.load()
        completion(Entry(date: Date(), content: context.isPreview && !saved.signedIn ? .preview : saved))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // The app reloads the timeline whenever the numbers change, so
        // there's nothing to schedule.
        completion(Timeline(entries: [Entry(date: Date(), content: WidgetContent.load())], policy: .never))
    }
}

let brand = Color(red: 0.18, green: 0.49, blue: 0.20)
let brandLight = Color(red: 0.62, green: 0.85, blue: 0.64)
let widgetBackground = Color(red: 0.03, green: 0.07, blue: 0.09)

struct Ring: View {
    let progress: Double
    var body: some View {
        ZStack {
            Circle().stroke(Color.white.opacity(0.12), lineWidth: 7)
            Circle()
                .trim(from: 0, to: max(0.001, min(1, progress)))
                .stroke(brandLight, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
    }
}

struct SignedOutView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("VolunTrack").font(.caption.bold()).foregroundStyle(brandLight)
            Spacer(minLength: 0)
            Text("Open VolunTrack", comment: "Widget, when signed out").font(.headline).foregroundStyle(.white)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct SmallView: View {
    let c: WidgetContent
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("VolunTrack").font(.caption2.bold()).foregroundStyle(brandLight)
            Spacer(minLength: 0)
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(c.value).font(.system(size: 30, weight: .bold, design: .rounded)).foregroundStyle(.white)
                        .minimumScaleFactor(0.5).lineLimit(1)
                    Text(c.label).font(.caption2).foregroundStyle(.white.opacity(0.75)).lineLimit(2)
                }
                if c.progress >= 0 {
                    Spacer(minLength: 0)
                    Ring(progress: c.progress).frame(width: 34, height: 34)
                }
            }
            Text(c.sub).font(.caption2).foregroundStyle(.white.opacity(0.7)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct MediumView: View {
    let c: WidgetContent
    var body: some View {
        HStack(spacing: 14) {
            if c.progress >= 0 {
                ZStack {
                    Ring(progress: c.progress)
                    Text("\(Int((min(1, c.progress) * 100).rounded()))%").font(.caption.bold()).foregroundStyle(.white)
                }
                .frame(width: 64, height: 64)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text("VolunTrack").font(.caption2.bold()).foregroundStyle(brandLight)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(c.value).font(.system(size: 30, weight: .bold, design: .rounded)).foregroundStyle(.white).lineLimit(1)
                    Text(c.label).font(.subheadline).foregroundStyle(.white.opacity(0.8)).lineLimit(1)
                }
                .minimumScaleFactor(0.6)
                Text(c.sub).font(.caption).foregroundStyle(.white.opacity(0.7)).lineLimit(1)
                if !c.actionLabel.isEmpty {
                    Link(destination: appURL(c.actionPath)) {
                        Text("+ " + c.actionLabel).font(.caption.bold()).foregroundStyle(.white)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(brand, in: Capsule())
                    }
                    .padding(.top, 2)
                }
            }
            Spacer(minLength: 0)
        }
    }
}

struct VolunTrackWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry

    var body: some View {
        let c = entry.content
        Group {
            if !c.signedIn || c.value.isEmpty {
                switch family {
                case .accessoryInline: Text("VolunTrack")
                case .accessoryCircular, .accessoryRectangular: Image(systemName: "hand.raised.fill")
                default: SignedOutView()
                }
            } else {
                switch family {
                case .accessoryInline:
                    Text("\(c.value) \(c.label)")
                case .accessoryCircular:
                    if c.progress >= 0 {
                        Gauge(value: max(0, min(1, c.progress))) { Text("") } currentValueLabel: { Text(c.value).minimumScaleFactor(0.5) }
                            .gaugeStyle(.accessoryCircularCapacity)
                    } else {
                        ZStack { AccessoryWidgetBackground(); Text(c.value).font(.headline).minimumScaleFactor(0.5) }
                    }
                case .accessoryRectangular:
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(c.value) \(c.label)").font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                        Text(c.sub).font(.caption).lineLimit(1)
                        if c.progress >= 0 { ProgressView(value: max(0, min(1, c.progress))) }
                    }
                case .systemMedium:
                    MediumView(c: c)
                default:
                    SmallView(c: c)
                }
            }
        }
        .widgetURL(appURL(c.signedIn ? c.path : "/"))
        .containerBackground(for: .widget) {
            switch family {
            case .accessoryInline, .accessoryCircular, .accessoryRectangular: Color.clear
            default: widgetBackground
            }
        }
    }
}

struct VolunTrackWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "VolunTrackWidget", provider: Provider()) { entry in
            VolunTrackWidgetView(entry: entry)
        }
        .configurationDisplayName("VolunTrack")
        .description(Text("Your hours, events or entries to check, at a glance.", comment: "Widget gallery description"))
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

// MARK: - Live shift timer (#1565)

/// The running clock, or how long the shift was once it has ended.
struct ShiftClock: View {
    let startedAt: Date
    let ended: Bool
    var body: some View {
        if ended {
            Image(systemName: "checkmark.circle.fill").foregroundColor(brandLight)
        } else {
            Text(timerInterval: startedAt...Date.distantFuture, countsDown: false)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
                .foregroundColor(brandLight)
        }
    }
}

struct ShiftLockScreenView: View {
    let attributes: ShiftAttributes
    let state: ShiftAttributes.ContentState
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: state.ended ? "checkmark.seal.fill" : "clock.fill")
                .font(.title2)
                .foregroundColor(brandLight)
            VStack(alignment: .leading, spacing: 2) {
                Text(attributes.title).font(.headline).foregroundColor(.white).lineLimit(1)
                Text(state.line).font(.subheadline).foregroundColor(.white.opacity(0.75)).lineLimit(2)
            }
            Spacer(minLength: 8)
            ShiftClock(startedAt: attributes.startedAt, ended: state.ended)
                .font(.title2.weight(.semibold))
                .frame(maxWidth: 110, alignment: .trailing)
        }
        .padding(16)
    }
}

struct ShiftActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ShiftAttributes.self) { context in
            ShiftLockScreenView(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(widgetBackground)
                .activitySystemActionForegroundColor(brandLight)
                .widgetURL(appURL(context.attributes.path))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: context.state.ended ? "checkmark.seal.fill" : "clock.fill")
                        .font(.title2).foregroundColor(brandLight)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ShiftClock(startedAt: context.attributes.startedAt, ended: context.state.ended)
                        .font(.title3.weight(.semibold))
                        .frame(maxWidth: 90, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.attributes.title).font(.headline).lineLimit(1)
                        Text(context.state.line).font(.subheadline).foregroundColor(.secondary).lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: "clock.fill").foregroundColor(brandLight)
            } compactTrailing: {
                ShiftClock(startedAt: context.attributes.startedAt, ended: context.state.ended)
                    .frame(maxWidth: 52)
                    .font(.caption.weight(.semibold))
            } minimal: {
                Image(systemName: context.state.ended ? "checkmark" : "clock.fill").foregroundColor(brandLight)
            }
            .widgetURL(appURL(context.attributes.path))
            .keylineTint(brandLight)
        }
    }
}

@main
struct VolunTrackWidgets: WidgetBundle {
    var body: some Widget {
        VolunTrackWidget()
        ShiftActivityWidget()
    }
}
