// What the probes on the iPhone, the iPad and the Watch have in common: pictures, waiting, and
// a look at what the stand-in server (../server.mjs) has got.

import XCTest

class Probe: XCTestCase {
    var app: XCUIApplication { fatalError("which app?") }
    /// ipad, iphone or uhr: the pictures begin with it
    var device: String { fatalError("which device?") }

    override func setUp() { continueAfterFailure = true }

    func picture(_ name: String) {
        guard let folder = ProcessInfo.processInfo.environment["BILDER"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(device)-\(name).png"))
    }

    func pause(_ seconds: Double) { RunLoop.current.run(until: Date() + seconds) }

    /// Waits until it is so; if it never is, a picture and what the screen consists of.
    @discardableResult
    func soon(_ what: String, within seconds: Double = 20, in shown: XCUIApplication? = nil, _ isSo: () -> Bool) -> Bool {
        let end = Date() + seconds
        while Date() < end {
            if isSo() { return true }
            pause(0.5)
        }
        lost(what, in: shown)
        return false
    }

    func lost(_ what: String, in shown: XCUIApplication? = nil) {
        XCTFail("missing: \(what)")
        // (GitHub takes no colon in the name of a file)
        picture("fehlt-\(what.components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty }.joined(separator: "-").prefix(40))")
        let place = shown ?? app
        let texts = place.staticTexts.allElementsBoundByIndex.prefix(14).map(\.label).filter { !$0.isEmpty }
        print("on the screen: \(texts.joined(separator: " | ").prefix(400))")
        print("=== \(what)\n\(place.debugDescription.prefix(9000))\n===")
    }

    /// Tapped if it comes, by one of its names (iOS may speak English or German).
    @discardableResult
    func tap(_ names: String..., in shown: XCUIApplication? = nil, within seconds: Double = 15, needed: Bool = true) -> Bool {
        let place = shown ?? app
        let found = place.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", names))
        let end = Date() + seconds
        while Date() < end {
            for i in 0..<min(found.count, 6) where found.element(boundBy: i).isHittable {
                found.element(boundBy: i).tap()
                return true
            }
            #if os(watchOS)
            // (further down on the small screen: the tap itself brings it into sight)
            if found.count > 0 {
                found.element(boundBy: 0).tap()
                return true
            }
            #endif
            pause(0.4)
        }
        if needed { lost(names[0], in: shown) }
        return false
    }

    // --- the server ------------------------------------------------------------------------------

    @discardableResult
    func ask(_ query: String) -> [String: Any] {
        var said: [String: Any] = [:]
        let done = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: URL(string: "http://localhost:8790/bullet/api.php?\(query)")!) { data, _, error in
            if let data, let all = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { said = all }
            if let error { print("server: \(error)") }
            done.signal()
        }.resume()
        done.wait()
        return said
    }

    var records: [[String: Any]] { (ask("action=look")["records"] as? [[String: Any]] ?? []).filter { $0["deleted"] as? Bool != true } }

    func task(_ text: String) -> [String: Any]? { records.first { $0["type"] as? String == "task" && $0["text"] as? String == text } }
    func isDone(_ text: String) -> Bool { task(text)?["doneAt"] is NSNumber }
    func isInToday(_ text: String) -> Bool {
        guard let id = task(text)?["id"] as? String else { return false }
        return records.contains { $0["type"] as? String == "entry" && $0["taskId"] as? String == id && $0["day"] as? String == today }
    }

    var today: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date())
    }
}
