import Capacitor
import Foundation
import WidgetKit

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
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        UserDefaults(suiteName: Self.appGroup)?.removeObject(forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
