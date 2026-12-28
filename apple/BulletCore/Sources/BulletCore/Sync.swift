// Talking to api.php, the same way the page does: changes go up, what is new
// comes down. Who is signed in is known by the session of the page (its cookie).

import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Where the journal lies and with which session this device reads it.
public struct Access: Codable, Equatable, Sendable {
    /// the folder of Bullet, e.g. https://example.org/bullet/
    public var address: URL
    /// "<person>.<secret>": the value of the page's session cookie
    public var session: String

    public init?(address: URL, session: String) {
        let parts = session.split(separator: ".", omittingEmptySubsequences: false)
        let hex: (Substring, Int) -> Bool = { s, n in s.utf8.count == n && s.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) } }
        guard parts.count == 2, hex(parts[0], 24), hex(parts[1], 64) else { return nil }
        self.address = address
        self.session = session
    }

    public static let cookie = "bullet_session"
    /// whose journal it is
    public var person: String { String(session.prefix(24)) }
}

public enum SyncError: Error, Equatable {
    /// the session has ended (signed out, or taken off the family list)
    case signedOut
    /// no network, or the server does not answer as it should
    case unreachable
}

public struct Exchange: Sendable {
    public var seq: Double
    public var changes: [Record]
}

public protocol Exchanging: Sendable {
    func exchange(_ access: Access, since: Double, changes: [Record]) async throws -> Exchange
}

public struct Server: Exchanging {
    private let session: URLSession

    public init(timeout: TimeInterval = 20) {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = timeout
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: c)
    }

    public func exchange(_ access: Access, since: Double, changes: [Record]) async throws -> Exchange {
        let answer = try await ask(access, [("action", .string("sync")), ("since", JSON(since)), ("changes", .array(changes.map(\.json)))])
        guard let seq = answer.number("seq"), let list = answer["changes"]?.array else { throw SyncError.unreachable }
        return Exchange(seq: seq, changes: list.compactMap(Record.init))
    }

    /// Whether the session is still good.
    public func isSignedIn(_ access: Access) async throws -> Bool {
        try await ask(access, [("action", .string("status"))])["user"]?.fields != nil
    }

    /// A key for Google Calendar, good for less than an hour.
    func googleKey(_ access: Access) async throws -> String {
        guard let key = try await ask(access, [("action", .string("token"))]).string("accessToken") else { throw SyncError.unreachable }
        return key
    }

    /// All items of a list of Google's, page by page.
    func google(_ key: String, _ address: String, _ query: [String: String]) async throws -> [Fields] {
        var items: [Fields] = []
        var page: String?
        repeat {
            var parts = URLComponents(string: address)!
            parts.queryItems = (query.merging(page.map { ["pageToken": $0] } ?? [:]) { _, b in b }).map { URLQueryItem(name: $0.key, value: $0.value) }
            // (a "+" would be read as a space)
            parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
            var request = URLRequest(url: parts.url!)
            request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
            guard let (data, response) = try? await session.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
                  let fields = try? JSON.parse(data).fields else { throw SyncError.unreachable }
            items += fields["items"]?.array?.compactMap(\.fields) ?? []
            page = fields.string("nextPageToken")
        } while page != nil
        return items
    }

    private func ask(_ access: Access, _ body: [(String, JSON)]) async throws -> Fields {
        var request = URLRequest(url: access.address.appendingPathComponent("api.php"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("1", forHTTPHeaderField: "X-Bullet")
        request.setValue("\(Access.cookie)=\(access.session)", forHTTPHeaderField: "Cookie")
        request.httpBody = JSON.object(Fields(body)).data
        let data: Data, response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw SyncError.unreachable
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw SyncError.signedOut }
        guard status == 200, let fields = try? JSON.parse(data).fields, fields.bool("ok") else { throw SyncError.unreachable }
        return fields
    }
}
