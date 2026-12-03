import Foundation

// MARK: - Chat Request/Response

struct ChatRequest: Codable, Sendable {
    let message: String
    let patientId: String
    var image: String?
    var mimeType: String?
}

struct ChatResponse: Codable, Sendable {
    let response: String
    let patientId: String?
    let status: String?
    let flags: [String]?
    let metricsCaptured: MetricsCaptured?
    let streak: Int?
    let showCareSummary: Bool?

    enum CodingKeys: String, CodingKey {
        case response
        case patientId
        case status
        case flags
        case metricsCaptured
        case streak
        case showCareSummary
    }
}

struct MetricsCaptured: Codable, Sendable {
    let weight: Bool?
    let bloodPressure: Bool?
    let heartRate: Bool?
    let symptoms: Bool?
    let mood: Bool?

    enum CodingKeys: String, CodingKey {
        case weight
        case bloodPressure = "blood_pressure"
        case heartRate = "heart_rate"
        case symptoms
        case mood
    }
}

// MARK: - SSE Events

struct SSEEvent: Sendable {
    let type: SSEEventType
    let data: String

    enum SSEEventType: String, Sendable {
        case metadata
        case text
        case done
        case error
        case unknown
    }
}

struct SSEMetadata: Codable, Sendable {
    let patientId: String?
    let status: String?
    let flags: [String]?
    let metricsCaptured: MetricsCaptured?
}

// MARK: - Chat Message (UI model)

struct ChatMessage: Identifiable, Sendable {
    let id: String
    let role: Role
    let content: String
    let timestamp: Date
    var image: String?

    enum Role: String, Sendable {
        case user
        case assistant
    }

    init(id: String = UUID().uuidString, role: Role, content: String, timestamp: Date = Date(), image: String? = nil) {
        self.id = id
        self.role = role
        self.content = content
        self.timestamp = timestamp
        self.image = image
    }
}

// MARK: - Chat History

struct ChatHistoryResponse: Codable, Sendable {
    let messages: [HistoryMessage]?
}

struct HistoryMessage: Codable, Sendable {
    let id: String?
    let role: String
    let content: String?
    let createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case role
        case content
        case createdAt = "created_at"
    }
}
