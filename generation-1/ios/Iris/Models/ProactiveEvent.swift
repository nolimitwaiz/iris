import Foundation

struct ProactiveEvent: Codable, Identifiable, Sendable {
    let id: String
    let eventType: String?
    let priority: String?
    let message: String?
    let messageForPatient: String?
    let status: String?

    enum CodingKeys: String, CodingKey {
        case id
        case eventType = "event_type"
        case priority
        case message
        case messageForPatient = "message_for_patient"
        case status
    }

    var displayMessage: String {
        messageForPatient ?? message ?? ""
    }
}

struct ProactiveEventsResponse: Codable, Sendable {
    let events: [ProactiveEvent]?
}
