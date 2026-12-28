// Signing in with Google: in a sheet of Safari's own (Google does not show itself inside
// apps). The way back brings a ticket, worth something only with the secret kept here.

import AuthenticationServices
import CryptoKit
import UIKit

final class SignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    enum Result { case ticket(String, secret: String), failed(String) }

    private var running: ASWebAuthenticationSession?
    private weak var window: UIWindow?

    func start(hint: String?, in window: UIWindow, done: @escaping (Result) -> Void) {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard running == nil, SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return }
        let hex = { (b: any Sequence<UInt8>) in b.map { String(format: "%02x", $0) }.joined() }
        let secret = hex(bytes)
        var url = URLComponents(url: Config.address.appendingPathComponent("oauth.php"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "start", value: "1"), URLQueryItem(name: "app", value: hex(SHA256.hash(data: Data(secret.utf8))))]
        if let hint { url.queryItems?.append(URLQueryItem(name: "hint", value: hint)) }

        let session = ASWebAuthenticationSession(url: url.url!, callbackURLScheme: Config.scheme) { [weak self] back, _ in
            self?.running = nil
            // (closed by hand: the page stays as it was)
            guard let back, let items = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems else { return }
            let value = { (name: String) in items.first { $0.name == name }?.value }
            if let ticket = value("ticket") {
                done(.ticket(ticket, secret: secret))
            } else {
                done(.failed([value("anmeldung") ?? "fehler", value("grund")].compactMap { $0 }.joined(separator: ":")))
            }
        }
        self.window = window
        session.presentationContextProvider = self
        running = session
        if !session.start() { running = nil }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window ?? ASPresentationAnchor() }
}
