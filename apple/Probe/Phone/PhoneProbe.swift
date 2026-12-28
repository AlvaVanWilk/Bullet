// Bullet on an iPhone or iPad simulator, tried like by hand (against the stand-in server,
// see ../server.mjs). Every step leaves a picture. In the order of their names.

import XCTest

final class PhoneProbe: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "de.alva-van-wilk.bullet")
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var page: XCUIElement { app.webViews.firstMatch }
    var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    override func setUp() { continueAfterFailure = true }

    func picture(_ name: String) {
        guard let folder = ProcessInfo.processInfo.environment["BILDER"] else { return }
        let device = isPad ? "ipad" : "iphone"
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(device)-\(name).png"))
    }

    func pause(_ seconds: Double) { RunLoop.current.run(until: Date() + seconds) }

    func test1SignIn() {
        if isPad { XCUIDevice.shared.orientation = .landscapeLeft }
        app.launch()
        let button = page.buttons["Mit Google anmelden"]
        XCTAssert(button.waitForExistence(timeout: 40), "sign-in page")
        picture("01-anmelden")
        button.tap()
        let go = board.buttons.matching(NSPredicate(format: "label IN {'Fortfahren', 'Continue', 'Weiter'}")).firstMatch
        XCTAssert(go.waitForExistence(timeout: 15), "iOS asks first")
        picture("02-frage")
        go.tap()
        XCTAssert(page.staticTexts["Paket zur Post bringen"].firstMatch.waitForExistence(timeout: 30), "the journal is there")
        pause(2)
        picture("03-seite")
        print(page.debugDescription.prefix(6000))
    }

    func test2Portrait() {
        app.activate()
        pause(1)
        if isPad {
            XCUIDevice.shared.orientation = .portrait
            pause(2)
            picture("04-hoch")
            XCUIDevice.shared.orientation = .landscapeLeft
            pause(2)
        }
        XCUIDevice.shared.press(.home)
        pause(2)
        picture("05-startbildschirm")
        app.activate()
        pause(2)
        picture("06-zurueck")
    }
}
