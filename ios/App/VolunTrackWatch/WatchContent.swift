import Foundation

// What the watch shows (#1573, #1575): the widget's at-a-glance numbers as
// the iPhone sent them. Compiled into the watch app and its complications
// (VolunTrackWatchWidget), which share it through the App Group.

let watchAppGroup = "group.com.voluntrack.voluntrack"

struct WatchContent: Codable, Equatable {
    var signedIn: Bool = false
    var value: String = ""
    var label: String = ""
    var sub: String = ""
    var progress: Double = -1

    static let key = "voluntrack.watch"
    static var store: UserDefaults { UserDefaults(suiteName: watchAppGroup) ?? .standard }

    static func load() -> WatchContent {
        let data = store.data(forKey: key) ?? UserDefaults.standard.data(forKey: key)
        guard let data, let content = try? JSONDecoder().decode(WatchContent.self, from: data) else { return WatchContent() }
        return content
    }

    init() {}

    init(signedIn: Bool, value: String, label: String, sub: String, progress: Double) {
        self.signedIn = signedIn; self.value = value; self.label = label; self.sub = sub; self.progress = progress
    }

    init(_ dict: [String: Any]) {
        signedIn = dict["signedIn"] as? Bool ?? false
        value = String((dict["value"] as? String ?? "").prefix(24))
        label = String((dict["label"] as? String ?? "").prefix(80))
        sub = String((dict["sub"] as? String ?? "").prefix(80))
        progress = dict["progress"] as? Double ?? -1
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) { Self.store.set(data, forKey: Self.key) }
    }

    static let preview = WatchContent(signedIn: true, value: "12.5", label: "of 40 hours", sub: "🔥 5-week streak", progress: 0.31)
}
