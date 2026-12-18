import AppIntents
import Capacitor
import UIKit

// Siri and Shortcuts (#1567): "Log hours in VolunTrack", "My hours in
// VolunTrack" and "Check in with VolunTrack". Each opens the app on a page
// through voluntrack://app/<path>, the same link the widget uses, handed to
// the Capacitor App plugin (appUrlOpen → src/lib/platform.js). Nothing is read
// or sent; the app does the rest after it opens.

/// Hands a voluntrack:// link to the web app, waiting for it on a cold start.
enum ShortcutRouter {
    @MainActor static func open(_ path: String) {
        guard let url = URL(string: "voluntrack://app" + path) else { return }
        let send = {
            NotificationCenter.default.post(name: .capacitorOpenURL, object: ["url": url, "options": [:] as [String: Any]])
        }
        let bridgeShown = UIApplication.shared.connectedScenes
            .compactMap { (($0.delegate as? UIWindowSceneDelegate)?.window ?? nil)?.rootViewController as? CAPBridgeViewController }
            .contains { $0.viewIfLoaded?.window != nil }
        if bridgeShown { send(); return }
        // Cold start: the App plugin listens once the bridge has appeared.
        var token: NSObjectProtocol?
        token = NotificationCenter.default.addObserver(forName: .capacitorViewDidAppear, object: nil, queue: .main) { _ in
            if let token { NotificationCenter.default.removeObserver(token) }
            send()
        }
    }
}

@available(iOS 16.0, *)
struct LogHoursIntent: AppIntent {
    static var title: LocalizedStringResource = "Log hours"
    static var description = IntentDescription("Open VolunTrack to log volunteer hours.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ShortcutRouter.open("/log")
        return .result()
    }
}

@available(iOS 16.0, *)
struct MyHoursIntent: AppIntent {
    static var title: LocalizedStringResource = "My hours"
    static var description = IntentDescription("Open VolunTrack to see your hours.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ShortcutRouter.open("/")
        return .result()
    }
}

@available(iOS 16.0, *)
struct ScanCheckInIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan a check-in code"
    static var description = IntentDescription("Open the camera in VolunTrack to scan an event's check-in code.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ShortcutRouter.open("/attendance?scan=1")
        return .result()
    }
}

@available(iOS 16.0, *)
struct VolunTrackShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: LogHoursIntent(),
            phrases: [
                "Log hours in \(.applicationName)",
                "Log volunteer hours in \(.applicationName)",
                "Add hours in \(.applicationName)",
            ],
            shortTitle: "Log hours",
            systemImageName: "plus.circle"
        )
        AppShortcut(
            intent: MyHoursIntent(),
            phrases: [
                "My hours in \(.applicationName)",
                "Show my \(.applicationName) hours",
                "How many hours do I have in \(.applicationName)",
            ],
            shortTitle: "My hours",
            systemImageName: "clock"
        )
        AppShortcut(
            intent: ScanCheckInIntent(),
            phrases: [
                "Check in with \(.applicationName)",
                "Scan a check-in code in \(.applicationName)",
            ],
            shortTitle: "Check in",
            systemImageName: "qrcode.viewfinder"
        )
    }
}
