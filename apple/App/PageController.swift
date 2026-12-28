// The page of Bullet, full screen. Behind the status bar lies the cover, in the colour
// chosen in the settings (the page says it with its theme-color).

import BulletCore
import Network
import SafariServices
import UIKit
import WebKit

final class PageController: UIViewController {
    /// (there is one window)
    private(set) static weak var shared: PageController?
    /// asked for before the window was there
    private static var early: String??

    private var web: WKWebView!
    private let talk = PageTalk()
    private let signIn = SignIn()
    private var watching: NSKeyValueObservation?
    private let network = NWPathMonitor()
    private var offline: OfflineView?
    private var looking: Job<Void, Never>?

    /// the page has said who is signed in: from then on it listens
    private var isListening = false
    /// asked for before the page listened: a task, or just today (nil in it)
    private var toOpen: String??
    private var loadedAt = Date.distantPast
    private var leftAt: Date?

    // --- the frame ------------------------------------------------------------------------------

    private static let coverKey = "einband"
    private var cover = UIColor(named: "Einband") ?? .black {
        didSet {
            view.backgroundColor = cover
            web.underPageBackgroundColor = cover
            offline?.backgroundColor = cover
            setNeedsStatusBarAppearanceUpdate()
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { cover.isDark ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        Self.shared = self
        web = makeWeb()
        web.navigationDelegate = self
        web.uiDelegate = self
        talk.page = self
        (toOpen, Self.early) = (Self.early, nil)

        view.addSubview(web)
        web.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        // the cover seen last, until the page says its own
        cover = Config.defaults.string(forKey: Self.coverKey).flatMap(Tint.init).map(UIColor.init) ?? cover
        watching = web.observe(\.themeColor) { [weak self] web, _ in
            guard let color = web.themeColor else { return }
            DispatchQueue.main.async {
                guard let self, self.cover != color else { return }
                self.cover = color
                Config.defaults.set(color.hex, forKey: Self.coverKey)
            }
        }
        network.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async { if self?.offline != nil { self?.load() } }
        }
        network.start(queue: .global(qos: .utility))
        load()
    }

    private func makeWeb() -> WKWebView {
        let c = WKWebViewConfiguration()
        // (with its service worker the page opens without a network, too)
        c.limitsNavigationsToAppBoundDomains = true
        c.allowsInlineMediaPlayback = true
        c.dataDetectorTypes = []
        c.userContentController.addScriptMessageHandler(talk, contentWorld: .page, name: "bullet")
        if Config.isQuiet {
            c.userContentController.addUserScript(WKUserScript(source: "window.bulletQuiet = true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let web = WKWebView(frame: .zero, configuration: c)
        web.isOpaque = false
        web.backgroundColor = .clear
        web.allowsLinkPreview = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.scrollView.showsVerticalScrollIndicator = false
        web.scrollView.showsHorizontalScrollIndicator = false
        #if DEBUG
        web.isInspectable = true
        #endif
        return web
    }

    func load() {
        looking?.cancel()
        offline?.removeFromSuperview()
        offline = nil
        isListening = false
        loadedAt = Date()
        web.load(URLRequest(url: Config.address, timeoutInterval: 20))
    }

    private func showOffline() {
        guard offline == nil else { return }
        let note = OfflineView { [weak self] in self?.load() }
        note.backgroundColor = cover
        note.frame = view.bounds
        note.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(note)
        offline = note
        // (the network may have been there all along, and only the page slow to answer)
        looking = Job { [weak self] in
            while true {
                try? await Job.sleep(for: .seconds(5))
                guard let self, !Job.isCancelled else { return }
                if await self.answers(), !Job.isCancelled { return self.load() }
            }
        }
    }

    private func answers() async -> Bool {
        var question = URLRequest(url: Config.address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        question.httpMethod = "HEAD"
        let answer = try? await URLSession.shared.data(for: question).1
        return (answer as? HTTPURLResponse)?.statusCode == 200
    }

    // --- coming and going ------------------------------------------------------------------------

    func cameToFront() {
        // after a longer while away the page is loaded anew: like that a new version of it arrives
        if let leftAt, Date().timeIntervalSince(leftAt) > 30 * 60, Date().timeIntervalSince(loadedAt) > 4 * 3600 { return load() }
        leftAt = nil
        if offline != nil { return load() }
        catchUp()
    }

    func wentAway() { leftAt = Date() }

    /// What widgets, reminders, Siri and the Watch wrote into the journal of this device is shown
    /// by the page as well, and what is new from the server by all of them.
    func catchUp() {
        guard isListening else { return }
        show(Hub.shared.journal.change(\.pendingChanges))
        Job {
            if await Hub.shared.sync() == .news { Aftermath.journalChanged() }
        }
    }

    // --- said to the page ------------------------------------------------------------------------

    /// It has said that someone is signed in.
    func isReady() {
        isListening = true
        catchUp()
        if let task = toOpen {
            toOpen = nil
            open(task: task)
        }
    }

    /// Today, or one task of it, from a widget or a reminder.
    static func open(task: String?) {
        if let shared { shared.open(task: task) } else { early = .some(task) }
    }

    private func open(task: String?) {
        guard isListening else {
            toOpen = .some(task)
            return
        }
        call("open", task)
    }

    /// Records changed elsewhere on this device.
    func show(_ records: [Record]) {
        guard isListening, !records.isEmpty else { return }
        call("apply", json: JSON.array(records.map(\.json)).text)
    }

    func startSignIn(hint: String?) {
        guard let window = view.window else { return }
        signIn.start(hint: hint, in: window) { [weak self] result in
            switch result {
            case .ticket(let ticket, let secret): self?.call("signIn", ticket, secret)
            case .failed(let note): self?.call("signInFailed", note)
            }
        }
    }

    private func call(_ name: String, _ arguments: String?...) {
        run("window.bulletPage?.[name]?.(...args)", ["name": name, "args": arguments.map { $0 as Any? ?? NSNull() }])
    }

    private func call(_ name: String, json: String) { run("window.bulletPage?.[name]?.(JSON.parse(json))", ["name": name, "json": json]) }

    private func run(_ script: String, _ arguments: [String: Any]) {
        web.callAsyncJavaScript(script, arguments: arguments, in: nil, in: .page) { _ in }
    }

    /// The session of the page: with it the rest of the app reads the journal, too.
    func session() async -> Access? {
        let cookies = await web.configuration.websiteDataStore.httpCookieStore.allCookies()
        let mine = cookies.filter { c in
            c.name == Access.cookie && Config.address.path().hasPrefix(c.path) && Config.address.host()?.hasSuffix(c.domain.drop { $0 == "." }) == true
        }
        // (the one of the innermost folder)
        return mine.max { $0.path.count < $1.path.count }.flatMap { Access(address: Config.address, session: $0.value) }
    }

    // --- from the page ---------------------------------------------------------------------------

    /// Pictures and papers made by the page go to the sharing sheet of the device.
    func share(_ files: [URL]) {
        let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        sheet.completionWithItemsHandler = { _, _, _, _ in
            if let folder = files.first?.deletingLastPathComponent() { try? FileManager.default.removeItem(at: folder) }
        }
        (presentedViewController ?? self).present(sheet, animated: true)
    }
}

extension PageController: WKNavigationDelegate, WKUIDelegate {
    /// Only the page itself is shown here, everything else in Safari.
    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else { return .allow }
        let isPage = url.host() == Config.address.host() && url.port == Config.address.port
            && [Config.address.path(), Config.address.path() + "index.html"].contains(url.path())
        if isPage { return .allow }
        if ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") { await UIApplication.shared.open(url) }
        return .cancel
    }

    func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            showOffline()
            return .cancel
        }
        return .allow
    }

    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
        let error = error as NSError
        // (102: cancelled by one of the two above)
        if error.code == NSURLErrorCancelled || (error.domain == "WebKitErrorDomain" && error.code == 102) { return }
        showOffline()
    }

    /// iOS took the memory back while Bullet was away.
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { load() }

    func webView(_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { UIApplication.shared.open(url) }
        return nil
    }

    func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, buttons: ["OK"])
    }

    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await ask(message, buttons: ["Abbrechen", "OK"]) == 1
    }

    private func ask(_ message: String, buttons: [String]) async -> Int {
        await withCheckedContinuation { answer in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            for (i, title) in buttons.enumerated() {
                alert.addAction(UIAlertAction(title: title, style: i == 0 && buttons.count > 1 ? .cancel : .default) { _ in answer.resume(returning: i) })
            }
            (presentedViewController ?? self).present(alert, animated: true)
        }
    }
}

/// The very first start without a network (later the page opens without one, too).
private final class OfflineView: UIView {
    init(again: @escaping () -> Void) {
        super.init(frame: .zero)
        let hand = { (size: CGFloat) in UIFont(name: "PatrickHand-Regular", size: size) ?? .systemFont(ofSize: size) }
        let paper = UIView()
        paper.backgroundColor = UIColor(Look.paper)
        paper.layer.cornerRadius = 6
        let title = UILabel(), text = UILabel()
        title.text = "Keine Verbindung"
        title.font = hand(28)
        text.text = "Bullet ist gerade nicht zu erreichen. Sobald es wieder geht, öffnet sich die Seite von selbst."
        text.font = hand(20)
        text.numberOfLines = 0
        for label in [title, text] {
            label.textColor = UIColor(Look.ink)
            label.textAlignment = .center
        }
        var look = UIButton.Configuration.plain()
        look.attributedTitle = AttributedString("noch einmal versuchen", attributes: AttributeContainer([.font: hand(20)]))
        look.baseForegroundColor = UIColor(Look.ink)
        look.background.strokeColor = UIColor(Look.ink)
        look.background.strokeWidth = 1.4
        let button = UIButton(configuration: look, primaryAction: UIAction { _ in again() })
        let stack = UIStackView(arrangedSubviews: [title, text, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        addSubview(paper)
        paper.addSubview(stack)
        for v in [paper, stack] { v.translatesAutoresizingMaskIntoConstraints = false }
        NSLayoutConstraint.activate([
            paper.centerXAnchor.constraint(equalTo: centerXAnchor), paper.centerYAnchor.constraint(equalTo: centerYAnchor),
            paper.widthAnchor.constraint(equalToConstant: 320),
            stack.topAnchor.constraint(equalTo: paper.topAnchor, constant: 26), stack.bottomAnchor.constraint(equalTo: paper.bottomAnchor, constant: -26),
            stack.leadingAnchor.constraint(equalTo: paper.leadingAnchor, constant: 22), stack.trailingAnchor.constraint(equalTo: paper.trailingAnchor, constant: -22),
        ])
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }
}

extension UIColor {
    convenience init(_ t: Tint) { self.init(red: t.red, green: t.green, blue: t.blue, alpha: 1) }

    private var tint: Tint? { Tint(hex) }
    var isDark: Bool { tint?.isDark ?? true }

    var hex: String {
        var (r, g, b, a) = (CGFloat(0), CGFloat(0), CGFloat(0), CGFloat(0))
        getRed(&r, green: &g, blue: &b, alpha: &a)
        let part = { (v: CGFloat) in Int((min(1, max(0, v)) * 255).rounded()) }
        return String(format: "#%02x%02x%02x", part(r), part(g), part(b))
    }
}
