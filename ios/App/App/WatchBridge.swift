import Foundation
import WatchConnectivity

/// Sends the widget's at-a-glance numbers to the Apple Watch app (#1573,
/// VolunTrackWatch/VolunTrackWatchApp.swift). Called by ProgressWidgetPlugin
/// whenever the widget changes, so the watch always shows the same thing.
/// Uses the application context, which keeps only the newest copy and
/// delivers it when the watch next wakes. Does nothing without a paired
/// watch, and on iPad, Mac and Apple Vision Pro, which can't pair one.
final class WatchBridge: NSObject, WCSessionDelegate {
    static let shared = WatchBridge()
    /// Everything the watch has been sent: the numbers and the events
    /// (#1577) arrive separately, and the application context keeps only the
    /// newest dictionary, so each send carries all of it.
    private var context: [String: Any] = [:]

    private override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func send(_ content: [String: Any]) {
        DispatchQueue.main.async {
            self.context.merge(content) { _, new in new }
            self.flush()
        }
    }

    /// Signed out: the watch forgets the numbers and the events.
    func reset() {
        DispatchQueue.main.async {
            self.context = ["signedIn": false, "events": [[String: String]]()]
            self.flush()
        }
    }

    private func flush() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { return }
        guard session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(context)
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated, !context.isEmpty { DispatchQueue.main.async { self.flush() } }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        // A new watch was paired: start again for it.
        session.activate()
    }
}
