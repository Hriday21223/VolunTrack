import SwiftUI
import WatchConnectivity
import WidgetKit

// The Apple Watch app (#1573): the same at-a-glance numbers as the phone's
// widget (hours and goal, streak, a child's hours, entries to check, the next
// event), sent from the iPhone app over WatchConnectivity whenever they change
// (App/WatchBridge.swift). The watch keeps the last copy; it never signs in
// or reaches our server itself.

final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
    @Published var content = WatchContent.load()

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private func take(_ dict: [String: Any]) {
        guard !dict.isEmpty else { return }
        let next = WatchContent(dict)
        next.save()
        // Redraw the watch face complications (#1575).
        WidgetCenter.shared.reloadAllTimelines()
        DispatchQueue.main.async { self.content = next }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        take(session.receivedApplicationContext)
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        take(applicationContext)
    }
}

let brandLight = Color(red: 0.62, green: 0.85, blue: 0.64)

struct ContentView: View {
    @ObservedObject var link: PhoneLink

    var body: some View {
        let c = link.content
        ScrollView {
            VStack(spacing: 8) {
                if c.signedIn {
                    ZStack {
                        if c.progress >= 0 {
                            Circle().stroke(Color.white.opacity(0.15), lineWidth: 8)
                            Circle()
                                .trim(from: 0, to: max(0.001, min(1, c.progress)))
                                .stroke(brandLight, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                        }
                        Text(c.value)
                            .font(.system(size: 30, weight: .bold, design: .rounded))
                            .minimumScaleFactor(0.5)
                            .lineLimit(1)
                            .padding(.horizontal, 12)
                    }
                    .frame(width: 104, height: 104)
                    Text(c.label).font(.headline).multilineTextAlignment(.center)
                    if !c.sub.isEmpty {
                        Text(c.sub).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    }
                    if !c.events.isEmpty {
                        EventsList(events: c.events)
                    }
                } else {
                    Image(systemName: "iphone")
                        .font(.system(size: 34))
                        .foregroundStyle(brandLight)
                    Text("Open VolunTrack on your iPhone", comment: "Watch app, before the phone has sent anything")
                        .font(.headline)
                        .multilineTextAlignment(.center)
                    Text("Your hours show up here once you're signed in.", comment: "Watch app, before the phone has sent anything")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
        }
        .navigationTitle("VolunTrack")
    }
}

/// The person's upcoming event sign-ups and their status (#1577).
struct EventsList: View {
    let events: [WatchEvent]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Upcoming events", comment: "Watch app, heading over the person's event sign-ups")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                .padding(.top, 6)
            ForEach(events, id: \.self) { e in
                VStack(alignment: .leading, spacing: 3) {
                    Text(e.title).font(.subheadline.weight(.semibold)).lineLimit(2)
                    if !e.when.isEmpty {
                        Text(e.when).font(.caption2).foregroundStyle(.secondary)
                    }
                    StatusChip(status: e.status, text: e.statusText)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(8)
                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
            }
        }
    }
}

struct StatusChip: View {
    let status: String
    let text: String

    private var look: (icon: String, color: Color) {
        switch status {
        case "approved": return ("checkmark.circle.fill", brandLight)
        case "waitlisted": return ("list.number", Color(red: 0.55, green: 0.75, blue: 1))
        case "cancelled": return ("xmark.circle.fill", Color(red: 1, green: 0.45, blue: 0.45))
        default: return ("clock.fill", Color(red: 1, green: 0.78, blue: 0.35))
        }
    }

    var body: some View {
        Label(text, systemImage: look.icon)
            .font(.caption2.weight(.semibold))
            .foregroundStyle(look.color)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

@main
struct VolunTrackWatchApp: App {
    @StateObject private var link = PhoneLink()

    var body: some Scene {
        WindowGroup {
            NavigationStack { ContentView(link: link) }
        }
    }
}
