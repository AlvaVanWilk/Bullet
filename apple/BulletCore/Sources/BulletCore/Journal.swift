// The journal of a device: its records in one file that the app, its widgets and
// what Siri starts share. Each reads the file again when another has written it,
// and only one writes at a time.

import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

public final class Journal: @unchecked Sendable {
    /// Records sent at most in one go (the server takes up to 2000, and a few MB).
    static let batch = 400

    private let file: URL
    private let lockFile: URL
    private let mutex = NSLock()
    private let store: Store
    /// whose journal lies here
    private var owner: String?
    /// the file as it was when last read or written here
    private var known: Stamp?

    private struct Stamp: Equatable { var inode: UInt64; var size: Int64; var seconds: Int; var nanos: Int }

    public init(folder: URL, store: Store = Store()) {
        file = folder.appendingPathComponent("bullet.json")
        lockFile = folder.appendingPathComponent("bullet.lock")
        self.store = store
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    // --- reading and changing ----------------------------------------------------------

    /// The records as they stand now.
    public func snapshot() -> Snapshot { change { $0.snapshot() } }

    /// Something done in the journal: saved before anyone else has a turn.
    @discardableResult
    public func change<T>(_ work: (Store) throws -> T) rethrows -> T {
        mutex.lock()
        defer { mutex.unlock() }
        let lock = open(lockFile.path, O_CREAT | O_RDWR, 0o600)
        if lock >= 0 { flock(lock, LOCK_EX) }
        defer { if lock >= 0 { flock(lock, LOCK_UN); close(lock) } }
        reload()
        let before = Mark(store, owner)
        defer { if Mark(store, owner) != before { save() } }
        return try work(store)
    }

    private struct Mark: Equatable {
        var version: Int, seq: Double, dirty: Int, owner: String?
        init(_ s: Store, _ owner: String?) { version = s.version; seq = s.lastSeq; dirty = s.dirty.count; self.owner = owner }
    }

    /// Changed here and not yet with the server.
    public var unsent: Int { change { $0.dirty.count } }

    public var person: String? { change { _ in owner } }

    private func stamp() -> Stamp? {
        var s = stat()
        guard stat(file.path, &s) == 0 else { return nil }
        #if canImport(Darwin)
        return Stamp(inode: UInt64(s.st_ino), size: Int64(s.st_size), seconds: s.st_mtimespec.tv_sec, nanos: s.st_mtimespec.tv_nsec)
        #else
        return Stamp(inode: UInt64(s.st_ino), size: Int64(s.st_size), seconds: s.st_mtim.tv_sec, nanos: s.st_mtim.tv_nsec)
        #endif
    }

    private func reload() {
        let now = stamp()
        if now == known { return }
        known = now
        guard now != nil, let data = try? Data(contentsOf: file) else {
            // gone (or never there): empty
            if !store.records.isEmpty || owner != nil { store.clear(); owner = nil }
            return
        }
        do {
            owner = try store.restore(data)
        } catch {
            // damaged: begin anew, the server has everything
            store.clear()
            owner = nil
        }
    }

    private func save() {
        do {
            // (written beside it and then put in its place: never half a file)
            try store.saved(owner: owner).write(to: file, options: .atomic)
            known = stamp()
        } catch {
            // no room, or locked: it stays in memory and is tried again with the next change
        }
    }

    // --- sync --------------------------------------------------------------------------

    /// Exchanges changes with the server. True if something new came in.
    @discardableResult
    public func sync(_ access: Access, through server: some Exchanging = Server()) async throws -> Bool {
        var news = false
        var more = true
        while more {
            let (since, sent): (Double, [Record]) = change { store in
                // someone else's journal: begin with an empty one, nothing of the other is sent
                if owner != access.person {
                    if owner != nil || !store.records.isEmpty { store.clear() }
                    owner = access.person
                }
                return (store.lastSeq, Array(store.pendingChanges.prefix(Self.batch)))
            }
            let answer = try await server.exchange(access, since: since, changes: sent)
            change { store in
                // signed out or changed over meanwhile: the answer is for no one here
                guard owner == access.person else { more = false; return }
                if store.apply(answer.changes) { news = true }
                // (what the server refuses as too big stays here and is not sent again and again)
                store.acknowledge(sent, seq: answer.seq)
                more = sent.count == Self.batch
            }
        }
        return news
    }

    /// Records handed over on the device itself, by the page of the same person.
    @discardableResult
    public func take(_ records: [Record], from person: String) -> Bool {
        change { store in owner == person && store.apply(records) }
    }

    /// Signed out: nothing stays on the device.
    public func forget() {
        change { store in
            store.clear()
            owner = nil
        }
    }
}
