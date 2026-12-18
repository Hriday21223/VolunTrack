import Capacitor
import Foundation
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Hands the Home Screen and Lock Screen widgets what to show (#1563), the
/// iOS twin of Android's ProgressWidgetPlugin. The web app works out the text
/// (src/lib/widgetContent.js); this saves it in the App Group the widget
/// extension reads (VolunTrackWidget/VolunTrackWidget.swift) and asks WidgetKit
/// to redraw. Nothing leaves the phone. Registered in SceneDelegate.swift.
@objc(ProgressWidgetPlugin)
public class ProgressWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ProgressWidgetPlugin"
    public let jsName = "ProgressWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "events", returnType: CAPPluginReturnPromise),
    ]

    static let appGroup = "group.com.voluntrack.voluntrack"
    static let key = "voluntrack.widget"

    private func clip(_ s: String?, _ max: Int) -> String {
        guard let s = s else { return "" }
        return String(s.prefix(max))
    }

    @objc func update(_ call: CAPPluginCall) {
        let content: [String: Any] = [
            "signedIn": call.getBool("signedIn") ?? true,
            "value": clip(call.getString("value"), 24),
            "label": clip(call.getString("label"), 80),
            "sub": clip(call.getString("sub"), 80),
            "progress": call.getDouble("progress") ?? -1,
            "path": clip(call.getString("path") ?? "/", 120),
            "actionLabel": clip(call.getString("actionLabel"), 30),
            "actionPath": clip(call.getString("actionPath"), 120),
        ]
        guard let defaults = UserDefaults(suiteName: Self.appGroup),
              let data = try? JSONSerialization.data(withJSONObject: content) else {
            call.resolve()
            return
        }
        defaults.set(data, forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        WatchBridge.shared.send(content)
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        UserDefaults(suiteName: Self.appGroup)?.removeObject(forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        WatchBridge.shared.reset()
        call.resolve()
    }

    /// The person's upcoming event sign-ups and their status (#1577), for the
    /// Apple Watch only: [{ title, when, status, statusText }], already in
    /// their language (src/lib/widgetContent.js watchEvents).
    @objc func events(_ call: CAPPluginCall) {
        let raw = call.getArray("events", JSObject.self) ?? []
        let list: [[String: String]] = raw.prefix(5).map { e in
            [
                "title": clip(e["title"] as? String, 60),
                "when": clip(e["when"] as? String, 40),
                "status": clip(e["status"] as? String, 20),
                "statusText": clip(e["statusText"] as? String, 40),
            ]
        }
        WatchBridge.shared.send(["events": list])
        call.resolve()
    }
}


/// The live shift timer (#1565): a Live Activity on the Lock Screen and in the
/// Dynamic Island while a volunteer is checked in, started and ended by the
/// web app (src/lib/shiftTimer.js) after a QR check-in or check-out. Local
/// only: no push token is asked for, so nothing about the shift leaves the
/// phone. A no-op before iOS 16.2 or when Live Activities are turned off.
@objc(ShiftTimerPlugin)
public class ShiftTimerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShiftTimerPlugin"
    public let jsName = "ShiftTimer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    private func clip(_ s: String?, _ max: Int) -> String {
        String((s ?? "").prefix(max))
    }

    @objc func start(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { call.resolve(["shown": false]); return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["shown": false]); return }
        let startedMs = call.getDouble("startedAt") ?? Date().timeIntervalSince1970 * 1000
        let startedAt = Date(timeIntervalSince1970: startedMs / 1000)
        let attributes = ShiftAttributes(
            title: clip(call.getString("title"), 80),
            startedAt: startedAt,
            path: clip(call.getString("path") ?? "/attendance", 120),
            checkedInLabel: clip(call.getString("checkedInLabel"), 30)
        )
        let state = ShiftAttributes.ContentState(ended: false, line: clip(call.getString("line"), 100))
        Task {
            // One shift at a time: a new check-in replaces any earlier one.
            for activity in Activity<ShiftAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            do {
                // A shift ends by itself after 12 hours on the server, so the
                // activity can go stale after that.
                let content = ActivityContent(state: state, staleDate: startedAt.addingTimeInterval(12 * 3600))
                _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
                call.resolve(["shown": true])
            } catch {
                call.resolve(["shown": false])
            }
        }
        #else
        call.resolve(["shown": false])
        #endif
    }

    @objc func end(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { call.resolve(); return }
        let line = call.getString("line")
        Task {
            for activity in Activity<ShiftAttributes>.activities {
                if let line = line, !line.isEmpty {
                    // Leave the result on the Lock Screen for a while.
                    let final = ActivityContent(state: ShiftAttributes.ContentState(ended: true, line: String(line.prefix(100))), staleDate: nil)
                    await activity.end(final, dismissalPolicy: .after(Date().addingTimeInterval(15 * 60)))
                } else {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
            call.resolve()
        }
        #else
        call.resolve()
        #endif
    }
}
