import Foundation
import Capacitor
import WebKit

final class BackgroundReportSyncManager: NSObject, URLSessionTaskDelegate, URLSessionDataDelegate {
    static let shared = BackgroundReportSyncManager()

    static let baseURL = "https://safety-zone.app"
    static let cookiePrefsKey = "safety_zone_session_cookie"
    static let bgSessionIdentifier = "app.safetyzone.technician.bgSync"

    var backgroundCompletionHandler: (() -> Void)?

    private let ioQueue = DispatchQueue(label: "app.safetyzone.technician.syncIO")
    private lazy var urlSession: URLSession = {
        let config = URLSessionConfiguration.background(withIdentifier: Self.bgSessionIdentifier)
        config.isDiscretionary = false
        config.sessionSendsLaunchEvents = true
        config.waitsForConnectivity = true
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60 * 60 * 24
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    private override init() {
        super.init()
    }

    func ensureSession() {
        _ = urlSession
    }

    private func appSupportDir() -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        if !FileManager.default.fileExists(atPath: base.path) {
            try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        }
        return base
    }

    private func queueDir() -> URL {
        let dir = appSupportDir().appendingPathComponent("offline_queue", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    private func bodyDir() -> URL {
        let dir = appSupportDir().appendingPathComponent("offline_bodies", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    private func syncedDir() -> URL {
        let dir = appSupportDir().appendingPathComponent("synced_ids", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    static func sanitizeId(_ id: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "._-"))
        return id.unicodeScalars.map { allowed.contains($0) ? Character($0) : "_" }.reduce("") { $0 + String($1) }
    }

    func captureLatestCookie(completion: ((String?) -> Void)? = nil) {
        var foundHeader: String?
        if let url = URL(string: Self.baseURL),
           let cookies = HTTPCookieStorage.shared.cookies(for: url),
           !cookies.isEmpty {
            let header = HTTPCookie.requestHeaderFields(with: cookies)["Cookie"]
            if let header = header, !header.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                UserDefaults.standard.set(header, forKey: Self.cookiePrefsKey)
                foundHeader = header
            }
        }

        DispatchQueue.main.async {
            WKWebsiteDataStore.default().httpCookieStore.getAllCookies { wkCookies in
                let matching = wkCookies.filter { cookie in
                    cookie.domain.contains("safety-zone.app")
                }
                if !matching.isEmpty {
                    let header = HTTPCookie.requestHeaderFields(with: matching)["Cookie"]
                    if let header = header, !header.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        UserDefaults.standard.set(header, forKey: Self.cookiePrefsKey)
                        completion?(header)
                        return
                    }
                }
                completion?(foundHeader ?? UserDefaults.standard.string(forKey: Self.cookiePrefsKey))
            }
        }
    }

    func clearSessionCookie() {
        UserDefaults.standard.removeObject(forKey: Self.cookiePrefsKey)
    }

    func enqueueReport(localId: String, payload: [String: Any], completion: @escaping (Error?) -> Void) {
        captureLatestCookie { [weak self] resolvedCookie in
            guard let self = self else { return }
            self.ioQueue.async {
                do {
                    let safeId = Self.sanitizeId(localId)
                    let wrapper: [String: Any] = [
                        "localId": localId,
                        "queuedAt": Int(Date().timeIntervalSince1970 * 1000),
                        "payload": payload
                    ]
                    let wrapperData = try JSONSerialization.data(withJSONObject: wrapper, options: [])
                    let bodyData = try JSONSerialization.data(withJSONObject: payload, options: [])

                    let qFile = self.queueDir().appendingPathComponent("\(safeId).json")
                    let bFile = self.bodyDir().appendingPathComponent("\(safeId).body")
                    try wrapperData.write(to: qFile, options: .atomic)
                    try bodyData.write(to: bFile, options: .atomic)

                    self.scheduleUpload(safeId: safeId, bodyFile: bFile, cookie: resolvedCookie)
                    completion(nil)
                } catch {
                    completion(error)
                }
            }
        }
    }

    func removeReport(localId: String) {
        ioQueue.async {
            let safeId = Self.sanitizeId(localId)
            let qFile = self.queueDir().appendingPathComponent("\(safeId).json")
            let bFile = self.bodyDir().appendingPathComponent("\(safeId).body")
            try? FileManager.default.removeItem(at: qFile)
            try? FileManager.default.removeItem(at: bFile)
        }
    }

    func triggerSyncNow() {
        captureLatestCookie { [weak self] resolvedCookie in
            guard let self = self else { return }
            self.ioQueue.async {
                guard let files = try? FileManager.default.contentsOfDirectory(at: self.queueDir(), includingPropertiesForKeys: nil) else {
                    return
                }
                self.urlSession.getAllTasks { activeTasks in
                    let activeIds = Set(activeTasks.compactMap { $0.taskDescription })
                    self.ioQueue.async {
                        for file in files where file.pathExtension == "json" {
                            let safeId = file.deletingPathExtension().lastPathComponent
                            if activeIds.contains(safeId) { continue }
                            let bFile = self.bodyDir().appendingPathComponent("\(safeId).body")
                            if !FileManager.default.fileExists(atPath: bFile.path),
                               let raw = try? Data(contentsOf: file),
                               let wrapper = try? JSONSerialization.jsonObject(with: raw) as? [String: Any],
                               let payload = wrapper["payload"],
                               let bodyData = try? JSONSerialization.data(withJSONObject: payload, options: []) {
                                try? bodyData.write(to: bFile, options: .atomic)
                            }
                            if FileManager.default.fileExists(atPath: bFile.path) {
                                self.scheduleUpload(safeId: safeId, bodyFile: bFile, cookie: resolvedCookie)
                            }
                        }
                    }
                }
            }
        }
    }

    func consumeSyncedIds() -> [String] {
        var result: [String] = []
        ioQueue.sync {
            guard let files = try? FileManager.default.contentsOfDirectory(at: self.syncedDir(), includingPropertiesForKeys: nil) else {
                return
            }
            for file in files where file.pathExtension == "ok" {
                let id = (try? String(contentsOf: file, encoding: .utf8)) ?? file.deletingPathExtension().lastPathComponent
                if !id.isEmpty { result.append(id) }
                try? FileManager.default.removeItem(at: file)
            }
        }
        return result
    }

    private func scheduleUpload(safeId: String, bodyFile: URL, cookie: String?) {
        guard let url = URL(string: "\(Self.baseURL)/api/reports") else { return }
        let activeCookie = cookie ?? UserDefaults.standard.string(forKey: Self.cookiePrefsKey) ?? ""
        guard !activeCookie.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json; charset=UTF-8", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(activeCookie, forHTTPHeaderField: "Cookie")

        let task = urlSession.uploadTask(with: request, fromFile: bodyFile)
        task.taskDescription = safeId
        task.resume()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let safeId = task.taskDescription, !safeId.isEmpty else { return }
        let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0

        ioQueue.async {
            let qFile = self.queueDir().appendingPathComponent("\(safeId).json")
            let bFile = self.bodyDir().appendingPathComponent("\(safeId).body")

            if error == nil && ((200...299).contains(status) || status == 400) {
                var originalLocalId = safeId
                if let raw = try? Data(contentsOf: qFile),
                   let wrapper = try? JSONSerialization.jsonObject(with: raw) as? [String: Any],
                   let lid = wrapper["localId"] as? String {
                    originalLocalId = lid
                }
                try? FileManager.default.removeItem(at: qFile)
                try? FileManager.default.removeItem(at: bFile)
                if (200...299).contains(status) {
                    let marker = self.syncedDir().appendingPathComponent("\(safeId).ok")
                    try? originalLocalId.write(to: marker, atomically: true, encoding: .utf8)
                }
            }
        }
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        DispatchQueue.main.async {
            if let handler = self.backgroundCompletionHandler {
                self.backgroundCompletionHandler = nil
                handler()
            }
        }
    }
}

@objc(OfflineSyncPlugin)
public class OfflineSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OfflineSyncPlugin"
    public let jsName = "OfflineSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "syncCookie", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enqueueReport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeReport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "triggerSyncNow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumeSyncedIds", returnType: CAPPluginReturnPromise)
    ]

    @objc func syncCookie(_ call: CAPPluginCall) {
        BackgroundReportSyncManager.shared.captureLatestCookie { _ in
            call.resolve()
        }
    }

    @objc func clearSession(_ call: CAPPluginCall) {
        BackgroundReportSyncManager.shared.clearSessionCookie()
        call.resolve()
    }

    @objc func enqueueReport(_ call: CAPPluginCall) {
        guard let localId = call.getString("localId"), !localId.isEmpty,
              let payload = call.getObject("payload") else {
            call.reject("Missing localId or payload")
            return
        }

        BackgroundReportSyncManager.shared.enqueueReport(localId: localId, payload: payload) { err in
            if let err = err {
                call.reject("Failed to enqueue offline report: \(err.localizedDescription)", nil, err)
            } else {
                call.resolve(["queued": true])
            }
        }
    }

    @objc func removeReport(_ call: CAPPluginCall) {
        if let localId = call.getString("localId"), !localId.isEmpty {
            BackgroundReportSyncManager.shared.removeReport(localId: localId)
        }
        call.resolve(["removed": true])
    }

    @objc func triggerSyncNow(_ call: CAPPluginCall) {
        BackgroundReportSyncManager.shared.triggerSyncNow()
        call.resolve()
    }

    @objc func consumeSyncedIds(_ call: CAPPluginCall) {
        let ids = BackgroundReportSyncManager.shared.consumeSyncedIds()
        call.resolve(["ids": ids])
    }
}
