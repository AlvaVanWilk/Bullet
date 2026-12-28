// Where things lie, the same for the app, its widgets, the Watch and its complications.

import BulletCore
import Foundation
import Security

// (Swift, SwiftUI and Objective-C have a Task, Settings and a Category of their own)
typealias Task = BulletCore.Task
typealias Settings = BulletCore.Settings
typealias Category = BulletCore.Category
typealias Job<Success: Sendable, Failure: Error> = _Concurrency.Task<Success, Failure>

enum Config {
    /// the folder of Bullet on the web (Bullet.xcconfig)
    static let address = URL(string: entry("BulletAdresse"))!
    /// what the app and its widgets on one device share
    static let group = entry("Gruppe")

    static let folder: URL = {
        let shared = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
        // (signed without the group, the app still works, only its widgets stay empty)
        return (shared ?? .applicationSupportDirectory).appendingPathComponent("Bullet", isDirectory: true)
    }()

    /// settings of this device only
    static let defaults = UserDefaults(suiteName: group) ?? .standard

    /// Trying things out on the Mac stays silent: no sound, no knock on the wrist.
    #if targetEnvironment(simulator)
    static let isQuiet = true
    #else
    static let isQuiet = false
    #endif

    /// Links into the app: today, or one task.
    static let scheme = "bullet-app"
    static let todayLink = URL(string: "\(scheme)://heute")!
    static func link(to taskId: String) -> URL {
        var parts = URLComponents(url: todayLink, resolvingAgainstBaseURL: false)!
        parts.queryItems = [URLQueryItem(name: "aufgabe", value: taskId)]
        return parts.url!
    }

    private static func entry(_ key: String) -> String { Bundle.main.object(forInfoDictionaryKey: key) as? String ?? "" }
}

/// With which session this device reads the journal: in the keychain, for the app and its widgets.
enum Keychain {
    private static let item: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword, kSecAttrService: "bullet", kSecAttrAccount: "zugang", kSecAttrAccessGroup: Config.group,
    ]

    static var access: Access? {
        get {
            var found: CFTypeRef?
            let query = item.merging([kSecReturnData: true]) { _, b in b }
            guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
            return try? JSONDecoder().decode(Access.self, from: data)
        }
        set {
            guard let newValue, let data = try? JSONEncoder().encode(newValue) else {
                SecItemDelete(item as CFDictionary)
                return
            }
            // (the widgets on a locked screen need it, too)
            let values: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
            if SecItemUpdate(item as CFDictionary, values as CFDictionary) == errSecItemNotFound {
                SecItemAdd(item.merging(values) { _, b in b } as CFDictionary, nil)
            }
        }
    }
}
