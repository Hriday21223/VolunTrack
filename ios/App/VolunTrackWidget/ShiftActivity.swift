import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

// The live shift timer (#1565): what the app (App/WidgetBridge.swift) and the
// widget extension (VolunTrackWidget.swift) agree a shift's Live Activity
// holds. Compiled into both targets. The text is written by the web app in
// the person's language; nothing here is sent anywhere (no push token).

#if canImport(ActivityKit)
@available(iOS 16.1, *)
struct ShiftAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// Still checked in, or checked out and showing how it went.
        var ended: Bool
        /// The line under the title, e.g. "Checked in at 3:05 PM" or "2.5 hours sent to sign".
        var line: String
    }

    var title: String
    var startedAt: Date
    /// Opened when the activity is tapped, e.g. /attendance.
    var path: String
    /// Short words for the Dynamic Island, already translated.
    var checkedInLabel: String
}
#endif
