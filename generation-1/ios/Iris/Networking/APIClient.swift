import Foundation

actor APIClient {
    static let shared = APIClient()

    private let session: URLSession
    private let baseURL: String

    init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 120
        self.session = URLSession(configuration: config)

        #if DEBUG
        self.baseURL = "http://localhost:3001"
        #else
        self.baseURL = "https://backend-production-1a0b.up.railway.app"
        #endif
    }

    // MARK: - Generic Request

    private func request<T: Decodable>(
        method: String,
        path: String,
        body: (any Encodable)? = nil,
        headers: [String: String] = [:]
    ) async throws -> T {
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw APIError.invalidURL
        }

        var req = URLRequest(url: url)
        req.httpMethod = method

        var allHeaders = headers
        allHeaders["Content-Type"] = "application/json"
        for (key, value) in allHeaders {
            req.setValue(value, forHTTPHeaderField: key)
        }

        if let body {
            req.httpBody = try JSONEncoder().encode(body)
        }

        let (data, response) = try await session.data(for: req)

        guard let http = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }

        guard (200...299).contains(http.statusCode) else {
            throw APIError.httpError(http.statusCode, String(data: data, encoding: .utf8))
        }

        return try JSONDecoder().decode(T.self, from: data)
    }

    private func post<T: Decodable>(_ path: String, body: some Encodable, headers: [String: String] = [:]) async throws -> T {
        try await request(method: "POST", path: path, body: body, headers: headers)
    }

    private func get<T: Decodable>(_ path: String, headers: [String: String] = [:]) async throws -> T {
        try await request(method: "GET", path: path, headers: headers)
    }

    // MARK: - Auth

    func register(_ req: RegisterRequest) async throws -> RegisterResponse {
        try await post("/api/auth/register", body: req)
    }

    func login(_ req: LoginRequest) async throws -> LoginResponse {
        try await post("/api/auth/login", body: req)
    }

    func checkPatient(_ patientId: String) async throws -> PatientCheckResponse {
        try await get("/api/patient/check/\(patientId)")
    }

    func verifyCode(_ code: String) async throws -> VerifyCodeResponse {
        try await post("/api/patient/verify-code", body: VerifyCodeRequest(code: code))
    }

    // MARK: - Chat

    func sendMessage(_ message: String, patientId: String) async throws -> ChatResponse {
        let headers = ["x-user-role": "patient", "x-user-id": patientId]
        return try await post("/api/chat", body: ChatRequest(message: message, patientId: patientId), headers: headers)
    }

    func getChatHistory(_ patientId: String) async throws -> ChatHistoryResponse {
        try await get("/api/chat/history/\(patientId)")
    }

    // MARK: - SSE Streaming

    func streamMessage(_ message: String, patientId: String) -> AsyncThrowingStream<SSEEvent, Error> {
        AsyncThrowingStream { continuation in
            Task {
                do {
                    guard let url = URL(string: "\(baseURL)/api/chat/stream") else {
                        continuation.finish(throwing: APIError.invalidURL)
                        return
                    }

                    var req = URLRequest(url: url)
                    req.httpMethod = "POST"
                    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    req.setValue("patient", forHTTPHeaderField: "x-user-role")
                    req.setValue(patientId, forHTTPHeaderField: "x-user-id")
                    req.httpBody = try JSONEncoder().encode(ChatRequest(message: message, patientId: patientId))

                    let (bytes, response) = try await session.bytes(for: req)

                    guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                        continuation.finish(throwing: APIError.invalidResponse)
                        return
                    }

                    var buffer = ""
                    for try await line in bytes.lines {
                        if line.hasPrefix("data: ") {
                            let jsonStr = String(line.dropFirst(6))
                            if let data = jsonStr.data(using: .utf8),
                               let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                               let type = json["type"] as? String {
                                let event = SSEEvent(
                                    type: SSEEvent.SSEEventType(rawValue: type) ?? .unknown,
                                    data: jsonStr
                                )
                                continuation.yield(event)

                                if type == "done" || type == "error" {
                                    continuation.finish()
                                    return
                                }
                            }
                        }
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
        }
    }

    // MARK: - Proactive Events

    func getProactiveEvents(_ patientId: String) async throws -> ProactiveEventsResponse {
        let headers = ["x-user-role": "patient", "x-user-id": patientId]
        return try await get("/api/proactive/pending", headers: headers)
    }

    func acknowledgeEvent(_ eventId: String, patientId: String) async throws {
        let headers = ["x-user-role": "patient", "x-user-id": patientId]
        let _: [String: String] = try await post("/api/proactive/\(eventId)/acknowledge", body: EmptyBody(), headers: headers)
    }

    // MARK: - TTS

    func fetchTTS(_ text: String) async throws -> Data {
        guard let url = URL(string: "\(baseURL)/api/tts") else {
            throw APIError.invalidURL
        }

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(["text": text])

        let (data, response) = try await session.data(for: req)

        guard let http = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }

        if http.statusCode == 204 || data.isEmpty {
            throw APIError.noTTSAudio
        }

        guard (200...299).contains(http.statusCode) else {
            throw APIError.httpError(http.statusCode, nil)
        }

        return data
    }

    // MARK: - Health Data

    func ingestHealthData(_ request: HealthIngestRequest) async throws {
        let _: [String: String] = try await post("/api/health-data/ingest", body: request)
    }

    func getHealthSummary(_ patientId: String, days: Int = 7) async throws -> HealthSummaryResponse {
        try await get("/api/health-data/\(patientId)/summary?days=\(days)")
    }

    // MARK: - Settings

    func getSettings(_ patientId: String) async throws -> PatientSettings {
        try await get("/api/patient/\(patientId)/settings")
    }

    func updateSettings(_ patientId: String, settings: PatientSettingsUpdate) async throws {
        let _: [String: String] = try await post("/api/patient/\(patientId)/settings", body: settings)
    }
}

// MARK: - Supporting Types

struct EmptyBody: Codable, Sendable {}

struct PatientSettings: Codable, Sendable {
    let autonomyLevel: String?
    let notificationPreferences: [String: Bool]?

    enum CodingKeys: String, CodingKey {
        case autonomyLevel = "autonomy_level"
        case notificationPreferences = "notification_preferences"
    }
}

struct PatientSettingsUpdate: Codable, Sendable {
    let autonomyLevel: String?

    enum CodingKeys: String, CodingKey {
        case autonomyLevel = "autonomy_level"
    }
}

// MARK: - Errors

enum APIError: LocalizedError, Sendable {
    case invalidURL
    case invalidResponse
    case httpError(Int, String?)
    case noTTSAudio
    case decodingError(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL: return "Invalid URL"
        case .invalidResponse: return "Invalid response"
        case .httpError(let code, let body): return "HTTP \(code): \(body ?? "Unknown error")"
        case .noTTSAudio: return "No TTS audio available"
        case .decodingError(let msg): return "Decoding error: \(msg)"
        }
    }
}
