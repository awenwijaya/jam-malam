import AppKit
import WebKit

/// Ringkasan room yang dikirim halaman (public/js/mac.js).
struct RoomInfo: Equatable {
    var code = "", title = "", artist = ""
    var people = 0
    var playing = false, karaoke = false, shared = false, tv = false

    init?(_ body: Any) {
        guard let d = body as? [String: Any], let code = d["code"] as? String else { return nil }
        self.code = code
        title = d["title"] as? String ?? ""
        artist = d["artist"] as? String ?? ""
        people = d["people"] as? Int ?? 0
        playing = d["playing"] as? Bool ?? false
        karaoke = d["karaoke"] as? Bool ?? false
        shared = d["shared"] as? Bool ?? false
        tv = d["tv"] as? Bool ?? false
    }
}

final class Web: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let view: WKWebView
    var onRoom: (RoomInfo?) -> Void = { _ in }
    var onFailure: (Error) -> Void = { _ in }
    /// Satu-satunya alamat yang boleh dibuka di dalam app; sisanya dilempar ke browser.
    private(set) var site: URL?

    override init() {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        // Musik dan sinkronisasi harus tetap jalan saat jendelanya ditutup atau tertutup jendela lain.
        config.preferences.inactiveSchedulingPolicy = .none
        config.preferences.isElementFullscreenEnabled = true // Mode TV
        config.applicationNameForUserAgent = "JamMalam/1.0"
        view = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(Relay(self), name: "jamMalam")
        view.navigationDelegate = self
        view.uiDelegate = self
        view.underPageBackgroundColor = NSColor(red: 0.05, green: 0.10, blue: 0.17, alpha: 1)
    }

    func open(_ url: URL) {
        site = url
        onRoom(nil)
        view.load(URLRequest(url: url))
    }

    /// Hasil login dari browser: jammalam://callback?code=...&state=...
    func finishLogin(_ callback: URL) {
        guard callback.host() == "callback", let site,
              let given = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems,
              var target = URLComponents(url: site, resolvingAgainstBaseURL: true) else { return }
        target.path = "/callback"
        target.queryItems = given.filter { ["code", "state", "error"].contains($0.name) }
        // Halaman memeriksa sendiri `state` dan kunci PKCE-nya, jadi tautan palsu akan ditolak.
        if let url = target.url { view.load(URLRequest(url: url)) }
    }

    func click(_ id: String) {
        view.evaluateJavaScript("document.getElementById('\(id)')?.click()", completionHandler: nil)
    }

    // MARK: - WebKit

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        onRoom(RoomInfo(message.body))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard action.targetFrame?.isMainFrame ?? true, let url = action.request.url else { return decisionHandler(.allow) }
        if action.targetFrame != nil, let site, url.scheme == site.scheme, url.host() == site.host(), url.port == site.port {
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        openOutside(url)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        if code == NSURLErrorCancelled || code == 102 { return } // dialihkan ke browser, bukan gagal
        onFailure(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func openOutside(_ url: URL) {
        guard url.scheme == "https" || url.scheme == "http" else { return }
        NSWorkspace.shared.open(url)
    }

    /// WKUserContentController memegang kuat penerimanya; perantara ini memutus lingkarannya.
    private final class Relay: NSObject, WKScriptMessageHandler {
        weak var target: Web?
        init(_ target: Web) { self.target = target }
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
            target?.userContentController(c, didReceive: m)
        }
    }
}
