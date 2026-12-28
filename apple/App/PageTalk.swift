// What the page tells the app, and what the app answers (src/native.ts).

import BulletCore
import UIKit
import WebKit

final class PageTalk: NSObject, WKScriptMessageHandlerWithReply {
    weak var page: PageController?
    private let tap = UIImpactFeedbackGenerator(style: .light)

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        let from = message.frameInfo
        guard from.isMainFrame, from.securityOrigin.host == Config.address.host(), let body = message.body as? [String: Any], let kind = body["kind"] as? String else {
            return (nil, nil)
        }
        return (await answer(kind, body), nil)
    }

    @MainActor private func answer(_ kind: String, _ body: [String: Any]) async -> Any? {
        let hub = Hub.shared
        switch kind {
        case "signIn": page?.startSignIn(hint: body["hint"] as? String)

        case "signedIn":
            guard let access = await page?.session() else { return nil }
            if access != Keychain.access {
                Keychain.access = access
                WatchLink.shared.shareAccess()
                await hub.sync()
                Aftermath.journalChanged(at: true)
            }
            page?.isReady()

        case "signedOut":
            hub.forget()
            WatchLink.shared.shareAccess()
            Aftermath.journalChanged(at: true)

        case "records":
            guard let person = Keychain.access?.person, let json = body["json"] as? String, let list = try? JSON.parse(json).array else { return nil }
            let records = list.compactMap(Record.init)
            if hub.journal.take(records, from: person) { Aftermath.journalChanged() }
            WatchLink.shared.give(records)

        case "synced":
            if await hub.sync() == .news { Aftermath.journalChanged() }

        case "ticked":
            if !Config.isQuiet { tap.impactOccurred(intensity: 0.7) }

        case "share": page?.share(files(body))
        case "reminders": return await reminders(body["set"] as? [String: Any])
        default: break
        }
        return nil
    }

    /// Written into a folder of their own, under the names the page gave them.
    private func files(_ body: [String: Any]) -> [URL] {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return (body["files"] as? [[String: Any]] ?? []).compactMap { file in
            guard let name = file["name"] as? String, let text = file["data"] as? String, let data = Data(base64Encoded: text) else { return nil }
            let url = folder.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
            return (try? data.write(to: url)).map { url }
        }
    }

    /// How this device reminds, changed or only asked for.
    @MainActor private func reminders(_ set: [String: Any]?) async -> [String: Any] {
        if let set {
            var c = Reminding.choice
            c.eve = set["eve"] as? Bool ?? c.eve
            c.day = set["day"] as? Bool ?? c.day
            c.eveAt = set["eveAt"] as? String ?? c.eveAt
            c.dayAt = set["dayAt"] as? String ?? c.dayAt
            Reminding.choice = c
            if c.any, await Reminding.allowed() == "ask" { await Reminding.ask() }
            await Reminding.plan()
        }
        let c = Reminding.choice
        return ["eve": c.eve, "day": c.day, "eveAt": c.eveAt, "dayAt": c.dayAt, "allowed": await Reminding.allowed()]
    }
}
