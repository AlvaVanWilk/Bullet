// The iPhone and the Watch hand each other what changed, directly: sooner than over the
// server (with which each of them syncs as well), and also where there is no network.
// The iPhone also gives the Watch the session it reads the journal with.

import BulletCore
import Foundation
import WatchConnectivity

final class WatchLink: NSObject, WCSessionDelegate, @unchecked Sendable {
    static let shared = WatchLink()

    /// Changed records came over (they are in the journal already).
    var onRecords: (@Sendable ([Record]) -> Void)?
    /// The Watch may read a journal now, or not any more.
    var onAccess: (@Sendable () -> Void)?

    private enum Key { static let access = "zugang", ask = "zugang?", none = "abgemeldet", records = "eintraege" }

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// The other one, if there is one with Bullet on it.
    private var other: WCSession? {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return nil }
        #if os(iOS)
        guard WCSession.default.isPaired, WCSession.default.isWatchAppInstalled else { return nil }
        #else
        guard WCSession.default.isCompanionAppInstalled else { return nil }
        #endif
        return WCSession.default
    }

    // --- records -------------------------------------------------------------------------------

    /// Whose they are goes with them: they may arrive after someone else has signed in.
    private struct Parcel: Codable { var person: String; var records: String }

    func give(_ records: [Record]) {
        guard let other, !records.isEmpty, let person = Keychain.access?.person else { return }
        guard let data = try? JSONEncoder().encode(Parcel(person: person, records: JSON.array(records.map(\.json)).text)) else { return }
        // (what is too much for this way comes over the server)
        guard data.count < 60_000 else { return }
        let later = { _ = other.transferUserInfo([Key.records: data]) }
        if other.isReachable {
            other.sendMessageData(data, replyHandler: nil) { _ in later() }
        } else {
            later()
        }
    }

    private func take(_ data: Data) {
        guard let parcel = try? JSONDecoder().decode(Parcel.self, from: data), parcel.person == Keychain.access?.person,
              let list = try? JSON.parse(parcel.records).array else { return }
        let records = list.compactMap(Record.init)
        if Hub.shared.journal.take(records, from: parcel.person) { onRecords?(records) }
    }

    func session(_ session: WCSession, didReceiveMessageData data: Data) { take(data) }

    func session(_ session: WCSession, didReceiveUserInfo info: [String: Any]) {
        if let data = info[Key.records] as? Data { take(data) }
    }

    // --- the session it reads with -----------------------------------------------------------------

    #if os(iOS)
    private var given: [String: Any] {
        Keychain.access.flatMap { try? JSONEncoder().encode($0) }.map { [Key.access: $0] } ?? [Key.none: true]
    }

    /// Signed in, signed out, or a Watch has come: it is told.
    func shareAccess() { try? other?.updateApplicationContext(given) }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: (any Error)?) { shareAccess() }
    func sessionWatchStateDidChange(_ session: WCSession) { shareAccess() }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        replyHandler(message[Key.ask] == nil ? [:] : given)
    }

    // (another Watch is put on)
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    #else
    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: (any Error)?) {
        let context = session.receivedApplicationContext
        if context.isEmpty { askForAccess() } else { read(context) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { read(context) }

    /// (what the iPhone told once stays the same until it tells something else: a session that
    /// has ended meanwhile is not taken up again)
    private static let last = "zugang-zuletzt"

    private func read(_ context: [String: Any], asked: Bool = false) {
        if let data = context[Key.access] as? Data {
            guard let access = try? JSONDecoder().decode(Access.self, from: data) else { return }
            if !asked, Keychain.access == nil, Config.defaults.data(forKey: Self.last) == data { return askForAccess() }
            Config.defaults.set(data, forKey: Self.last)
            guard access != Keychain.access else { return }
            Keychain.access = access
            onAccess?()
        } else if context[Key.none] != nil {
            Config.defaults.removeObject(forKey: Self.last)
            guard Keychain.access != nil || Hub.shared.journal.person != nil else { return }
            Hub.shared.forget()
            onAccess?()
        }
    }

    /// Asked for when the Watch has none (the iPhone answers also while Bullet is closed there).
    func askForAccess() {
        guard let other, other.isReachable, Keychain.access == nil else { return }
        other.sendMessage([Key.ask: true], replyHandler: { self.read($0, asked: true) }, errorHandler: nil)
    }

    func sessionReachabilityDidChange(_ session: WCSession) { askForAccess() }
    #endif
}
