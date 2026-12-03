import Foundation

@MainActor
@Observable
final class ChatViewModel {
    var messages: [ChatMessage] = []
    var isLoading = false
    var streamingText = ""

    private let api = APIClient.shared

    func loadHistory(patientId: String) async {
        do {
            let response = try await api.getChatHistory(patientId)
            messages = (response.messages ?? []).suffix(10).map { msg in
                ChatMessage(
                    id: msg.id ?? UUID().uuidString,
                    role: msg.role == "model" || msg.role == "assistant" ? .assistant : .user,
                    content: msg.content ?? "",
                    timestamp: parseDate(msg.createdAt) ?? Date()
                )
            }
        } catch {
            // Silent — history is non-critical
        }
    }

    /// Send a message and stream the response via SSE.
    func sendMessage(_ text: String, patientId: String) async {
        let userMsg = ChatMessage(role: .user, content: text)
        messages.append(userMsg)
        isLoading = true
        streamingText = ""

        // Create a placeholder assistant message
        let assistantId = UUID().uuidString
        messages.append(ChatMessage(id: assistantId, role: .assistant, content: ""))

        do {
            for try await event in api.streamMessage(text, patientId: patientId) {
                switch event.type {
                case .text:
                    if let content = SSEParser.extractContent(event) {
                        streamingText += content
                        updateLastAssistantMessage(id: assistantId, content: streamingText)
                    }
                case .done:
                    if let content = SSEParser.extractContent(event), !content.isEmpty {
                        updateLastAssistantMessage(id: assistantId, content: content)
                    }
                case .metadata:
                    // Could extract status/flags here for cards
                    break
                case .error:
                    let errorMsg = SSEParser.extractContent(event) ?? "Something went wrong."
                    updateLastAssistantMessage(id: assistantId, content: errorMsg)
                case .unknown:
                    break
                }
            }
        } catch {
            updateLastAssistantMessage(id: assistantId, content: "Having trouble connecting.")
        }

        isLoading = false
        streamingText = ""
    }

    /// Send without streaming (simpler, for voice pipeline).
    func sendSimple(_ text: String, patientId: String) async -> ChatResponse? {
        do {
            let response = try await api.sendMessage(text, patientId: patientId)
            let userMsg = ChatMessage(role: .user, content: text)
            let assistantMsg = ChatMessage(role: .assistant, content: response.response)
            messages.append(contentsOf: [userMsg, assistantMsg])
            return response
        } catch {
            return nil
        }
    }

    private func updateLastAssistantMessage(id: String, content: String) {
        if let index = messages.lastIndex(where: { $0.id == id }) {
            messages[index] = ChatMessage(id: id, role: .assistant, content: content, timestamp: messages[index].timestamp)
        }
    }

    private func parseDate(_ string: String?) -> Date? {
        guard let string else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: string) ?? ISO8601DateFormatter().date(from: string)
    }
}
