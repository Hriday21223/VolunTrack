import SwiftUI
import WatchConnectivity

// The Apple Watch app (#1573): the same at-a-glance numbers as the phone's
// widget (hours and goal, streak, a child's hours, entries to check, the next
// event), sent from the iPhone app over WatchConnectivity whenever they change
// (App/WatchBridge.swift). The watch keeps the last copy; it never signs in
// or reaches our server itself.

struct WatchContent: Codable, Equatable {
    var signedIn: Bool = false
    var value: String = ""
    var label: String = ""
    var sub: String = ""
    var progress: Double = -1

    static let key = "voluntrack.watch"

    static func load() -> WatchContent {
        guard let data = UserDefaults.standard.data(forKey: key),
              let content = try? JSONDecoder().decode(WatchContent.self, from: data) else { return WatchContent() }
        return content
    }

    init() {}

    init(_ dict: [String: Any]) {
        signedIn = dict["signedIn"] as? Bool ?? false
        value = String((dict["value"] as? String ?? "").prefix(24))
        label = String((dict["label"] as? String ?? "").prefix(80))
        sub = String((dict["sub"] as? String ?? "").prefix(80))
        progress = dict["progress"] as? Double ?? -1
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) { UserDefaults.standard.set(data, forKey: Self.key) }
    }
}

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

@main
struct VolunTrackWatchApp: App {
    @StateObject private var link = PhoneLink()

    var body: some Scene {
        WindowGroup {
            NavigationStack { ContentView(link: link) }
        }
    }
}
