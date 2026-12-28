// Bullet on a Watch simulator, tried like by hand (see ../Phone/PhoneProbe.swift).

import XCTest

final class WatchProbe: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "de.alva-van-wilk.bullet.watchkitapp")

    override func setUp() { continueAfterFailure = true }

    func picture(_ name: String) {
        guard let folder = ProcessInfo.processInfo.environment["BILDER"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/uhr-\(name).png"))
    }

    func pause(_ seconds: Double) { RunLoop.current.run(until: Date() + seconds) }

    func test1Start() {
        app.launch()
        pause(3)
        picture("01-start")
        XCTAssert(app.staticTexts["Paket zur Post bringen"].firstMatch.waitForExistence(timeout: 60), "the journal came over from the phone")
        pause(1)
        picture("02-heute")
        print(app.debugDescription.prefix(5000))
        app.swipeLeft()
        pause(2)
        picture("03-liste")
        app.swipeLeft()
        pause(2)
        picture("04-training")
    }
}
