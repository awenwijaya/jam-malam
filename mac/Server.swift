import Foundation

/// Menyalakan server Jam Malam (Node.js) yang ikut di dalam app, atau memakai yang sudah menyala.
final class Server {
    enum Failure: LocalizedError {
        case noNode, oldNode(String), portTaken(Int), crashed(String)

        var errorDescription: String? {
            switch self {
            case .noNode: "Node.js belum terpasang di Mac ini."
            case .oldNode(let v): "Node.js \(v) terlalu lama. Jam Malam butuh versi 22.9 atau lebih baru."
            case .portTaken(let port): "Port \(port) sedang dipakai program lain."
            case .crashed(let log): "Server Jam Malam berhenti.\n\n\(log)"
            }
        }
        var recoverySuggestion: String? {
            switch self {
            case .noNode, .oldNode: "Pasang dari nodejs.org, lalu coba lagi. Tanpa Node.js kamu tetap bisa gabung ke room teman lewat link."
            case .portTaken: "Tutup program itu, lalu coba lagi. Alamat ini harus tetap karena terdaftar di Spotify."
            case .crashed: nil
            }
        }
    }

    let port: Int
    var home: URL { URL(string: "http://127.0.0.1:\(port)/")! }
    /// Benar kalau server dinyalakan oleh app ini, jadi ikut mati saat app ditutup.
    var isOurs: Bool { process?.isRunning == true }

    private var process: Process?
    private var lifeline: Pipe?

    init(port: Int) { self.port = port }

    func start() async throws {
        switch await probe() {
        case .jamMalam: return
        case .other: throw Failure.portTaken(port)
        case .nothing: break
        }
        let node = try Self.findNode()
        let folder = Bundle.main.resourceURL!.appending(path: "server")
        let log = Pipe(), input = Pipe()
        let task = Process()
        task.executableURL = node
        task.currentDirectoryURL = folder
        // Kalau app mati mendadak, pipa ini putus dan server ikut berhenti.
        task.arguments = ["--env-file-if-exists=.env", "--import", "./lifeline.mjs", "server.js"]
        task.environment = ProcessInfo.processInfo.environment.merging(["PORT": String(port)]) { _, new in new }
        task.standardInput = input
        task.standardOutput = log
        task.standardError = log
        let output = Output()
        log.fileHandleForReading.readabilityHandler = { handle in output.append(handle.availableData) }
        try task.run()
        process = task
        lifeline = input

        for _ in 0..<100 {
            try await Task.sleep(for: .milliseconds(100))
            if !task.isRunning { throw Failure.crashed(output.tail) }
            if await probe() == .jamMalam { return }
        }
        stop()
        throw Failure.crashed(output.tail)
    }

    func stop() {
        process?.terminate()
        process = nil
        lifeline = nil
    }

    // MARK: - Pemeriksaan

    private enum Occupant { case nothing, jamMalam, other }

    private func probe() async -> Occupant {
        var request = URLRequest(url: home.appending(path: "api/config"), cachePolicy: .reloadIgnoringLocalCacheData)
        request.timeoutInterval = 2
        do {
            let (data, _) = try await URLSession.shared.data(for: request)
            let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            return json?.keys.contains("spotifyClientId") == true ? .jamMalam : .other
        } catch let error as URLError where error.code == .cannotConnectToHost {
            return .nothing
        } catch {
            return .other
        }
    }

    private static func findNode() throws -> URL {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let nvm = "\(home)/.nvm/versions/node"
        let versions = ((try? FileManager.default.contentsOfDirectory(atPath: nvm)) ?? [])
            .sorted { $0.compare($1, options: .numeric) == .orderedDescending }
        let paths = ["/opt/homebrew/bin/node", "/usr/local/bin/node", "\(home)/.volta/bin/node"] + versions.map { "\(nvm)/\($0)/bin/node" }
        var newest: String?
        for path in paths where FileManager.default.isExecutableFile(atPath: path) {
            guard let version = version(of: path) else { continue }
            if version.compare("22.9", options: .numeric) != .orderedAscending { return URL(filePath: path) }
            newest = newest ?? version
        }
        throw newest.map(Failure.oldNode) ?? Failure.noNode
    }

    private static func version(of path: String) -> String? {
        let task = Process(), out = Pipe()
        task.executableURL = URL(filePath: path)
        task.arguments = ["-p", "process.versions.node"]
        task.standardOutput = out
        task.standardError = FileHandle.nullDevice
        guard (try? task.run()) != nil else { return nil }
        let data = out.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        let text = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : text
    }

    /// Beberapa baris terakhir keluaran server, untuk pesan kesalahan.
    private final class Output: @unchecked Sendable {
        private let lock = NSLock()
        private var text = ""
        func append(_ data: Data) {
            lock.withLock { text = String((text + String(decoding: data, as: UTF8.self)).suffix(4000)) }
        }
        var tail: String { lock.withLock { text.split(separator: "\n").suffix(6).joined(separator: "\n") } }
    }
}
