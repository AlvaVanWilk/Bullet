// Bullet on an iPhone or iPad simulator, tried like by hand (against the stand-in server,
// see ../server.mjs). In the order of their names; each leaves pictures.

import XCTest

final class PhoneProbe: Probe {
    override var app: XCUIApplication { bullet }
    override var device: String { isPad ? "ipad" : "iphone" }
    let bullet = XCUIApplication(bundleIdentifier: "de.alva-van-wilk.bullet")
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var page: XCUIElement { app.webViews.firstMatch }
    var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    /// In front, lying as it is used: the iPad across, the iPhone upright.
    func open() {
        XCUIDevice.shared.orientation = isPad ? .landscapeLeft : .portrait
        app.activate()
        soon("the journal is there", within: 30) { page.staticTexts["Paket zur Post bringen"].firstMatch.exists }
        putAway()
    }

    /// A note that congratulates lies over the page until it is tapped.
    func putAway() {
        pause(1.5)
        for kind in ["Stempel", "Sticker", "Kritzelei", "Washi-Tape"] {
            let head = page.staticTexts[kind].firstMatch
            guard head.exists, head.isHittable else { continue }
            head.tap()
            pause(1)
        }
    }

    func write(_ text: String, on label: String) {
        let line = page.textFields[label].firstMatch
        guard line.waitForExistence(timeout: 10) else { return lost(label) }
        line.tap()
        pause(1)
        line.typeText(text)
    }

    func test1SignIn() {
        XCUIDevice.shared.orientation = isPad ? .landscapeLeft : .portrait
        // the server not there yet: a note says so, and goes by itself once it is
        ask("action=away&seconds=600")
        app.launch()
        // (a simulator just born takes its time)
        soon("the note that there is no connection", within: 90) { app.staticTexts["Keine Verbindung"].exists }
        picture("00-keine-verbindung")
        ask("action=away&seconds=0")
        guard page.buttons["Mit Google anmelden"].waitForExistence(timeout: 90) else { return lost("sign-in page") }
        // (there before it is painted: a tap would go nowhere yet)
        pause(4)
        picture("01-anmelden")
        for turn in 1...3 {
            page.buttons["Mit Google anmelden"].tap()
            pause(2)
            picture("02-frage")
            if tap("Fortfahren", "Continue", "Weiter", in: board, within: 15, needed: turn == 3) { break }
        }
        soon("the journal is there", within: 40) { page.staticTexts["Paket zur Post bringen"].firstMatch.exists }
        pause(2)
        picture("03-seite")
        print(page.debugDescription.prefix(12000))
    }

    /// The server away, already at the second start: Bullet opens all the same, and what is
    /// written then goes up later.
    func test1ThenOffline() {
        pause(3)
        app.terminate()
        ask("action=away&seconds=40")
        app.launch()
        open()
        picture("04-ohne-netz")
        write("Ohne Netz geschrieben", on: "Aufgabe für heute")
        app.typeText("\n")
        pause(2)
        picture("05-ohne-netz-geschrieben")
        soon("written without a network, it goes up later", within: 90) { task("Ohne Netz geschrieben") != nil }
    }

    func test2Write() {
        open()
        write("Kekse backen !", on: "Aufgabe für heute")
        picture("06-tastatur")
        app.typeText("\n")
        soon("a task written on the page reaches the server") { task("Kekse backen") != nil && isInToday("Kekse backen") }
        XCTAssertEqual(task("Kekse backen")?["important"] as? Bool, true)
        pause(1)
        picture("07-geschrieben")
        tap("Fertig", "Done", "Fertig ", within: 2, needed: false)
    }

    func test3Tick() {
        open()
        tap("Fahrrad aufpumpen: erledigt")
        soon("ticked on the page, the server knows") { isDone("Fahrrad aufpumpen") }
        picture("08-abgehakt")
    }

    /// A reminder for the next minutes, chosen in the settings; it comes, and is answered there.
    func test4Remind() {
        open()
        tap("Einstellungen")
        // (the sheet slides in)
        pause(1)
        tap("Kalender")
        pause(1)
        picture("09-einstellungen")
        let on = page.descendants(matching: .any).matching(NSPredicate(format: "label == 'an'"))
        guard on.count > 1 else { return lost("the switches of the reminders") }
        on.element(boundBy: on.count > 2 ? 2 : 1).tap()
        pause(2)
        picture("10-erlauben")
        tap("Erlauben", "Allow", in: board, within: 6, needed: false)
        pause(1)
        picture("11-erinnern")
        print(page.debugDescription.prefix(14000))
        // the time: two minutes from now
        let at = Calendar.current.dateComponents([.hour, .minute], from: Date() + 130)
        let fields = page.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'am Tag selbst'"))
        for i in 0..<fields.count where fields.element(boundBy: i).isHittable { fields.element(boundBy: i).tap(); break }
        pause(1.5)
        picture("12-uhrzeit")
        guard app.pickerWheels.count >= 2 else { return lost("the wheels of the time") }
        app.pickerWheels.element(boundBy: 0).adjust(toPickerWheelValue: String(format: "%02d", at.hour!))
        app.pickerWheels.element(boundBy: 1).adjust(toPickerWheelValue: String(format: "%02d", at.minute!))
        pause(1)
        picture("13-uhrzeit")
        page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02)).tap()
        pause(2)
        XCUIDevice.shared.press(.home)
        let banner = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Brief ans Amt abgeben'")).firstMatch
        guard soon("the reminder comes", within: 200, in: board, { banner.exists }) else { return }
        // (it still slides in)
        pause(1)
        picture("14-erinnerung")
        if isPad {
            // (pulled down there; a long press does not open it)
            let at = banner.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            at.press(forDuration: 0.1, thenDragTo: at.withOffset(CGVector(dx: 0, dy: 300)))
        } else {
            banner.press(forDuration: 1.5)
        }
        pause(1.5)
        picture("15-erinnerung-offen")
        if !tap("erledigt", in: board, within: 6, needed: false) {
            // gone meanwhile: it lies among the notifications, pulled down from the top
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.002)).press(forDuration: 0.1, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.8)))
            pause(2)
            picture("15-mitteilungen")
            if banner.exists { banner.press(forDuration: 1.5) }
            pause(1.5)
            tap("erledigt", in: board)
            XCUIDevice.shared.press(.home)
        }
        soon("done from the reminder, the server knows") { isDone("Brief ans Amt abgeben") }
        open()
        pause(3)
        picture("16-danach")
    }

    /// The day as a picture, into the sheet of iOS.
    func test5Share() {
        app.terminate()
        app.launch()
        open()
        tap("Tag \(today): teilen")
        tap("teilen")
        pause(2)
        picture("17-teilen")
        tap("als Bild")
        pause(4)
        picture("18-teilen-ios")
        XCTAssert(app.otherElements["ActivityListView"].exists || app.navigationBars["UIActivityContentView"].exists || app.collectionViews.count > 0, "the sheet for sharing")
        // (what lies open there does not stay for the next ones)
        app.terminate()
    }

    /// The widget: chosen in the gallery, on the Home Screen, a box ticked there.
    func test7Widget() {
        XCUIDevice.shared.press(.home)
        pause(1.5)
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: isPad ? 0.6 : 0.7)).press(forDuration: 1.8)
        pause(1.5)
        picture("20-bearbeiten")
        if !tap("Widget hinzufügen", "Add Widget", in: board, within: 2, needed: false) {
            tap("Bearbeiten", "Edit", in: board, within: 6)
            pause(1)
            tap("Widget hinzufügen", "Add Widget", in: board)
        }
        pause(3)
        picture("21-auswahl")
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 8) else { return lost("the search of the gallery", in: board) }
        search.tap()
        search.typeText("Bullet")
        pause(2)
        picture("22-suche")
        guard tap("Bullet", in: board) else { return }
        pause(3)
        for i in 1...5 {
            picture("23-widget-\(i)")
            if i < 5 { board.swipeLeft(); pause(1.5) }
        }
        // (the third of them is the large one)
        for _ in 1...2 { board.swipeRight(); pause(1) }
        let add = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Widget hinzufügen' OR label CONTAINS 'Add Widget'")).firstMatch
        guard add.waitForExistence(timeout: 6) else { return lost("the button that adds it", in: board) }
        add.tap()
        pause(2)
        tap("Fertig", "Done", in: board, within: 5, needed: false)
        pause(4)
        picture("24-startbildschirm")
        let box = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Samen bestellen'")).firstMatch
        guard box.waitForExistence(timeout: 10) else { return lost("the task in the widget", in: board) }
        print(board.debugDescription.prefix(9000))
        let mine = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Samen bestellen' AND (elementType == %d OR elementType == %d)", XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)).firstMatch
        (mine.exists ? mine : box).coordinate(withNormalizedOffset: CGVector(dx: mine.exists ? 0.5 : 0, dy: 0.5)).tap()
        soon("ticked in the widget, the server knows", within: 30, in: board) { isDone("Samen bestellen") }
        pause(2)
        picture("25-abgehakt")
        open()
        pause(4)
        picture("26-auf-der-seite")
    }

    func test8Turned() {
        open()
        XCUIDevice.shared.orientation = isPad ? .portrait : .landscapeLeft
        pause(2)
        picture("30-gedreht")
        XCUIDevice.shared.orientation = isPad ? .landscapeLeft : .portrait
        pause(1)
    }

    /// (after the Watch, see github.sh)
    func test9FromWatch() {
        open()
        soon("ticked on the Watch, the page shows it", within: 30) { page.descendants(matching: .any)["Paket zur Post bringen: wieder offen"].exists }
        picture("31-von-der-uhr")
    }
}
