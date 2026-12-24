import AppKit
import WebKit

@main
final class App: NSObject, NSApplicationDelegate, NSMenuItemValidation {
    private let server = Server(port: UserDefaults.standard.object(forKey: "port") as? Int ?? Int(UserDefaults.standard.string(forKey: "port") ?? "") ?? 4000)
    private let web = Web()
    private var window: NSWindow!
    private var status: NSStatusItem!
    private var room: RoomInfo?
    private var pendingLogin: URL?
    private var awake: (options: ProcessInfo.ActivityOptions, token: NSObjectProtocol)?

    static func main() {
        let app = NSApplication.shared
        let delegate = App()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    // MARK: - Hidup & mati

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = buildMenu()
        buildWindow()
        buildStatusItem()
        web.onRoom = { [weak self] in self?.roomChanged($0) }
        web.onFailure = { [weak self] in self?.show($0, retry: { self?.goHome(nil) }) }
        goHome(nil)
        #if TESTING
        TestHook.start(web.view)
        #endif
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard let url = urls.first(where: { $0.scheme == "jammalam" }) else { return }
        if web.site == nil { pendingLogin = url } else { web.finishLogin(url) }
        showWindow(nil)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        showWindow(nil)
        return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard server.isOurs, let room, room.people > 1 else { return .terminateNow }
        let alert = NSAlert()
        alert.messageText = "Tutup Jam Malam?"
        alert.informativeText = "Masih ada \(room.people) orang di room. Room ini berjalan di Mac-mu, jadi mereka terputus kalau app ditutup. Room-nya disimpan dan bisa dilanjutkan nanti."
        alert.addButton(withTitle: "Tutup")
        alert.addButton(withTitle: "Batal")
        return alert.runModal() == .alertFirstButtonReturn ? .terminateNow : .terminateCancel
    }

    func applicationWillTerminate(_ notification: Notification) {
        server.stop()
    }

    // MARK: - Tampilan

    private func buildWindow() {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Jam Malam"
        window.contentView = web.view
        window.contentMinSize = NSSize(width: 390, height: 600)
        window.isReleasedWhenClosed = false
        window.collectionBehavior = [.fullScreenPrimary]
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = web.view.underPageBackgroundColor
        window.center()
        window.setFrameAutosaveName("utama")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    private func buildStatusItem() {
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        status.button?.image = NSImage(systemSymbolName: "music.mic", accessibilityDescription: "Jam Malam")
        status.button?.imagePosition = .imageLeading
        let menu = NSMenu()
        for item in [
            entry("Belum di room", nil), .separator(),
            entry("Jeda", #selector(togglePlay)), entry("Lewati Lagu", #selector(skip)), entry("Karaoke", #selector(toggleKaraoke)), .separator(),
            entry("Undang Teman…", #selector(invite)), entry("Buka Jam Malam", #selector(showWindow)),
            .separator(), NSMenuItem(title: "Keluar", action: #selector(NSApplication.terminate), keyEquivalent: ""),
        ] { menu.addItem(item) }
        status.menu = menu
    }

    private func roomChanged(_ info: RoomInfo?) {
        guard info != room else { return }
        room = info
        window.title = info.map { "Jam Malam: Room \($0.code)" } ?? "Jam Malam"
        let song = info.flatMap { $0.title.isEmpty ? nil : $0 }
        status.button?.title = song.map { " " + ($0.title.count > 24 ? $0.title.prefix(23) + "…" : $0.title) } ?? ""
        status.menu?.items.first?.title = song.map { "\($0.title) · \($0.artist)" } ?? info.map { "Room \($0.code), \($0.people) orang" } ?? "Belum di room"

        // Karaoke dan Mode TV: orang menatap layar tanpa menyentuh Mac. Link internet: Mac yang tidur berarti room-nya putus.
        let singing = info?.karaoke == true && info?.playing == true
        let watching = singing || info?.tv == true
        let hosting = info?.shared == true && server.isOurs
        let wanted: ProcessInfo.ActivityOptions? = watching ? [.idleDisplaySleepDisabled, .userInitiated]
            : hosting ? [.idleSystemSleepDisabled, .userInitiated] : nil
        guard wanted != awake?.options else { return }
        if let activity = awake { ProcessInfo.processInfo.endActivity(activity.token) }
        awake = wanted.map { ($0, ProcessInfo.processInfo.beginActivity(options: $0, reason: watching ? "Jam Malam sedang ditonton" : "Room Jam Malam sedang dibagikan")) }
    }

    private func show(_ error: Error, retry: @escaping () -> Void) {
        let alert = NSAlert(error: error)
        alert.addButton(withTitle: "Coba Lagi")
        alert.addButton(withTitle: "Gabung lewat Link…")
        alert.addButton(withTitle: "Nanti")
        alert.beginSheetModal(for: window) { [weak self] answer in
            if answer == .alertFirstButtonReturn { retry() }
            if answer == .alertSecondButtonReturn { DispatchQueue.main.async { self?.joinByLink(nil) } }
        }
    }

    // MARK: - Perintah menu

    @objc func goHome(_ sender: Any?) {
        Task { @MainActor in
            do {
                try await server.start()
                web.open(server.home)
                if let url = pendingLogin { web.finishLogin(url) }
                pendingLogin = nil
            } catch {
                show(error) { self.goHome(nil) }
            }
        }
    }

    @objc func joinByLink(_ sender: Any?) {
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.placeholderString = "http://192.168.1.5:4000/r/ABCDE"
        if let copied = NSPasteboard.general.string(forType: .string), Self.roomURL(copied) != nil { field.stringValue = copied }
        let alert = NSAlert()
        alert.messageText = "Gabung ke room teman"
        alert.informativeText = "Tempel link undangan dari temanmu."
        alert.accessoryView = field
        alert.addButton(withTitle: "Gabung")
        alert.addButton(withTitle: "Batal")
        alert.window.initialFirstResponder = field
        showWindow(nil)
        alert.beginSheetModal(for: window) { [weak self] answer in
            guard answer == .alertFirstButtonReturn, let self else { return }
            if let url = Self.roomURL(field.stringValue) { return web.open(url) }
            let wrong = NSAlert()
            wrong.messageText = "Link-nya tidak dikenali"
            wrong.informativeText = "Link undangan Jam Malam berakhiran /r/ dan 5 huruf atau angka."
            DispatchQueue.main.async { wrong.beginSheetModal(for: self.window) }
        }
    }

    static func roomURL(_ text: String) -> URL? {
        guard let url = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)),
              ["http", "https"].contains(url.scheme?.lowercased()), url.host()?.isEmpty == false,
              url.path().wholeMatch(of: #/\/r\/[A-Za-z0-9]{5}/#) != nil else { return nil }
        return url
    }

    @objc func showWindow(_ sender: Any?) {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }
    @objc func togglePlay(_ sender: Any?) { web.click("toggle") }
    @objc func skip(_ sender: Any?) { web.click("skip") }
    @objc func toggleKaraoke(_ sender: Any?) { web.click("karaoke") }
    @objc func toggleTv(_ sender: Any?) {
        showWindow(nil)
        web.click(room?.tv == true ? "tvExit" : "tv")
    }
    @objc func showRecap(_ sender: Any?) {
        showWindow(nil)
        web.click("openRecap")
    }
    @objc func toggleMute(_ sender: Any?) { web.click("mute") }
    @objc func invite(_ sender: Any?) {
        showWindow(nil)
        web.click("copyLink")
    }
    @objc func reload(_ sender: Any?) {
        // Kalau servernya sempat mati, muat ulang biasa tidak cukup.
        if web.view.url == nil || web.view.url?.host() == server.home.host() && !server.isOurs { return goHomeKeepingRoom() }
        web.view.reload()
    }
    @objc func zoomIn(_ sender: Any?) { web.view.pageZoom = min(2, web.view.pageZoom + 0.1) }
    @objc func zoomOut(_ sender: Any?) { web.view.pageZoom = max(0.6, web.view.pageZoom - 0.1) }
    @objc func zoomReset(_ sender: Any?) { web.view.pageZoom = 1 }

    private func goHomeKeepingRoom() {
        guard web.view.url != nil else { return goHome(nil) }
        Task { @MainActor in
            do {
                try await server.start()
                web.view.reload()
            } catch {
                show(error) { self.goHomeKeepingRoom() }
            }
        }
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(togglePlay):
            item.title = room?.playing == false && room?.title.isEmpty == false ? "Lanjut" : "Jeda"
            return room?.title.isEmpty == false
        case #selector(skip): return room?.title.isEmpty == false
        case #selector(toggleKaraoke):
            item.state = room?.karaoke == true ? .on : .off
            return room != nil
        case #selector(toggleTv):
            item.state = room?.tv == true ? .on : .off
            return room != nil
        case #selector(invite), #selector(toggleMute), #selector(showRecap): return room != nil
        default: return true
        }
    }

    private func entry(_ title: String, _ action: Selector?, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = modifiers
        if action != nil { item.target = self }
        return item
    }

    private func buildMenu() -> NSMenu {
        func system(_ title: String, _ action: Selector, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = modifiers
            return item
        }
        let menus: [(String, [NSMenuItem])] = [
            ("Jam Malam", [
                system("Tentang Jam Malam", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
                system("Sembunyikan Jam Malam", #selector(NSApplication.hide), "h"),
                system("Sembunyikan yang Lain", #selector(NSApplication.hideOtherApplications), "h", [.command, .option]), .separator(),
                system("Keluar dari Jam Malam", #selector(NSApplication.terminate), "q"),
            ]),
            ("Room", [
                entry("Halaman Awal", #selector(goHome), "n"), entry("Gabung lewat Link…", #selector(joinByLink), "l"),
                entry("Undang Teman…", #selector(invite), "i"), entry("Rekap Malam Ini", #selector(showRecap)), .separator(),
                system("Tutup Jendela", #selector(NSWindow.performClose), "w"),
            ]),
            ("Edit", [
                system("Urungkan", Selector(("undo:")), "z"), system("Ulangi", Selector(("redo:")), "z", [.command, .shift]), .separator(),
                system("Potong", #selector(NSText.cut), "x"), system("Salin", #selector(NSText.copy), "c"),
                system("Tempel", #selector(NSText.paste), "v"), system("Pilih Semua", #selector(NSText.selectAll), "a"),
            ]),
            ("Putar", [
                entry("Jeda", #selector(togglePlay), "p"), entry("Lewati Lagu", #selector(skip), "\u{F703}"), .separator(),
                entry("Karaoke", #selector(toggleKaraoke), "k"), entry("Nyalakan/Matikan Suara", #selector(toggleMute), "m", [.command, .shift]),
            ]),
            ("Tampilan", [
                entry("Muat Ulang", #selector(reload), "r"), .separator(),
                entry("Perbesar", #selector(zoomIn), "+"), entry("Perkecil", #selector(zoomOut), "-"), entry("Ukuran Asli", #selector(zoomReset), "0"), .separator(),
                entry("Mode TV", #selector(toggleTv), "t"), system("Layar Penuh", #selector(NSWindow.toggleFullScreen), "f", [.command, .control]),
            ]),
            ("Jendela", [
                system("Kecilkan", #selector(NSWindow.performMiniaturize), "m"), entry("Jam Malam", #selector(showWindow), "1"),
            ]),
        ]
        let main = NSMenu()
        for (title, items) in menus {
            let holder = NSMenuItem(), menu = NSMenu(title: title)
            items.forEach(menu.addItem)
            holder.submenu = menu
            main.addItem(holder)
            if title == "Jendela" { NSApp.windowsMenu = menu }
        }
        return main
    }
}
