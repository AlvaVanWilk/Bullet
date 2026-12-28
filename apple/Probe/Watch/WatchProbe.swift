// Bullet on a Watch simulator, tried like by hand (see ../Phone/PhoneProbe.swift).

import XCTest

final class WatchProbe: Probe {
    override var app: XCUIApplication { bullet }
    override var device: String { "uhr" }
    let bullet = XCUIApplication(bundleIdentifier: "de.alva-van-wilk.bullet.watchkitapp")

    /// at the page with this title
    func open(_ page: Int = 0) {
        if let session = Self.session { app.launchEnvironment["PROBE_SESSION"] = session }
        app.launch()
        soon("the journal is there", within: 60) { words("Paket zur Post bringen").exists }
        for _ in 0..<page { app.swipeLeft(); pause(1.2) }
    }

    /// Only if the iPhone's never came (said as a failure): one straight from the server, so that
    /// the rest is tried all the same.
    private static var session: String?

    func words(_ text: String) -> XCUIElement { app.staticTexts[text].firstMatch }

    func test1Start() {
        app.launch()
        pause(3)
        picture("01-start")
        if !soon("the journal came over from the iPhone", within: 180, { words("Paket zur Post bringen").exists }) {
            Self.session = ask("action=session")["session"] as? String
            open()
        }
        pause(1)
        picture("02-heute")
        print(app.debugDescription.prefix(9000))
        app.swipeUp()
        pause(1.5)
        picture("03-heute-weiter")
        app.swipeUp()
        pause(1.5)
        picture("04-heute-unten")
        app.swipeLeft()
        pause(1.5)
        picture("05-liste")
        app.swipeUp()
        pause(1.5)
        picture("06-liste-weiter")
        app.swipeLeft()
        pause(1.5)
        picture("07-training")
    }

    func test2Tick() {
        open()
        tap("Paket zur Post bringen: erledigt")
        pause(1)
        picture("08-abgehakt")
        soon("ticked on the Watch, the server knows") { isDone("Paket zur Post bringen") }
    }

    func test3Note() {
        let report = "Bericht für Jonas fertig schreiben"
        open()
        words("Paket zur Post bringen").tap()
        pause(1.5)
        picture("09-zettel")
        app.terminate()
        // done while parts are open: it asks, and all can be taken back
        open()
        app.swipeUp(velocity: .slow)
        tap("\(report): erledigt")
        pause(2)
        picture("10-teile")
        print(app.debugDescription.prefix(5000))
        soon("the server knows it is done") { isDone(report) }
        app.swipeUp()
        app.swipeUp()
        tap("abbrechen")
        soon("taken back") { !isDone(report) }
        // the same from its note
        pause(1.5)
        words(report).tap()
        tap("✓ erledigt")
        pause(2.5)
        picture("11-teile-nach-dem-zettel")
        app.swipeUp()
        app.swipeUp()
        tap("fertig")
        pause(1.5)
        picture("12-danach")
        soon("done, with its parts left open") { isDone(report) && !isDone("Zahlen eintragen") }
    }

    func test4Training() {
        open(2)
        tap("Beinpresse")
        pause(2)
        picture("13-saetze")
        XCUIDevice.shared.rotateDigitalCrown(delta: 0.3)
        pause(1)
        picture("14-gedreht")
        app.swipeUp()
        pause(1)
        picture("15-saetze-weiter")
        tap("✓ Satz speichern")
        pause(2)
        picture("16-gespeichert")
        soon("a set saved on the Watch, the server knows") {
            records.contains { $0["type"] as? String == "lift" && $0["exerciseId"] as? String == "presse" && $0["day"] as? String == today }
        }
    }

    func test5Write() {
        open(1)
        guard tap("+ Aufgabe …") else { return }
        pause(2.5)
        picture("17-schreiben")
        print(app.debugDescription.prefix(5000))
        let field = app.textFields.firstMatch
        if field.waitForExistence(timeout: 4) {
            field.typeText("Von der Uhr")
            pause(1)
            picture("18-geschrieben")
            tap("Fertig", "Done", within: 6, needed: false)
            pause(1)
            soon("written on the Watch, the server knows") { task("Von der Uhr") != nil }
        } else {
            print("on the screen: (the keyboard belongs to watchOS: writing itself was not tried)")
        }
        picture("19-danach")
    }
}
