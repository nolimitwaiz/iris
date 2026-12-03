import Foundation

/// Parses Server-Sent Events from a text stream.
/// Format: "data: {json}\n\n"
struct SSEParser: Sendable {
    static func parse(line: String) -> SSEEvent? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("data: ") else { return nil }

        let jsonString = String(trimmed.dropFirst(6))
        guard let data = jsonString.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let typeStr = json["type"] as? String else {
            return nil
        }

        let type = SSEEvent.SSEEventType(rawValue: typeStr) ?? .unknown
        return SSEEvent(type: type, data: jsonString)
    }

    static func extractContent(_ event: SSEEvent) -> String? {
        guard let data = event.data.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }

        switch event.type {
        case .text:
            return json["content"] as? String
        case .metadata:
            return nil
        case .done:
            return json["response"] as? String
        case .error:
            return json["error"] as? String
        case .unknown:
            return nil
        }
    }

    static func extractMetadata(_ event: SSEEvent) -> SSEMetadata? {
        guard event.type == .metadata || event.type == .done,
              let data = event.data.data(using: .utf8) else {
            return nil
        }
        return try? JSONDecoder().decode(SSEMetadata.self, from: data)
    }
}
