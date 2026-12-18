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
    private var pending: [String: Any]?

    private override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func send(_ content: [String: Any]) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { pending = content; return }
        guard session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(content)
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated, let content = pending {
            pending = nil
            send(content)
        }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        // A new watch was paired: start again for it.
        session.activate()
    }
}
