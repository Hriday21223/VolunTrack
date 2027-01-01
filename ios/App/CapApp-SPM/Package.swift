// swift-tools-version: 5.9
import PackageDescription

// DO NOT MODIFY THIS FILE - managed by Capacitor CLI commands
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "8.5.3"),
        .package(name: "CapacitorApp", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/app"),
        .package(name: "CapacitorHaptics", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/haptics"),
        .package(name: "CapacitorLocalNotifications", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/local-notifications"),
        .package(name: "CapacitorPushNotifications", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/push-notifications"),
        .package(name: "CapacitorSplashScreen", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/splash-screen"),
        .package(name: "CapacitorStatusBar", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capacitor/status-bar"),
        .package(name: "CapgoCapacitorNativeBiometric", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capgo/capacitor-native-biometric"),
        .package(name: "CapgoCapacitorPasskey", path: "../../../../../../../../../../Users/hridaykarnatam/VolunTrack/.claude/worktrees/agent-ae3a33439ed2e14ac/node_modules/@capgo/capacitor-passkey")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorApp", package: "CapacitorApp"),
                .product(name: "CapacitorHaptics", package: "CapacitorHaptics"),
                .product(name: "CapacitorLocalNotifications", package: "CapacitorLocalNotifications"),
                .product(name: "CapacitorPushNotifications", package: "CapacitorPushNotifications"),
                .product(name: "CapacitorSplashScreen", package: "CapacitorSplashScreen"),
                .product(name: "CapacitorStatusBar", package: "CapacitorStatusBar"),
                .product(name: "CapgoCapacitorNativeBiometric", package: "CapgoCapacitorNativeBiometric"),
                .product(name: "CapgoCapacitorPasskey", package: "CapgoCapacitorPasskey")
            ]
        )
    ]
)
