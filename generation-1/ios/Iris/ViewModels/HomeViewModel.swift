import Foundation

@MainActor
@Observable
final class HomeViewModel {
    var proactiveEvents: [ProactiveEvent] = []
    var greeting: String = ""
    var firstName: String = ""

    private let api = APIClient.shared
    private var pollingTask: Task<Void, Never>?

    func setup(patientId: String, patientName: String?) {
        firstName = patientName?.components(separatedBy: " ").first ?? ""
        greeting = contextualGreeting()
        startPolling(patientId: patientId)
    }

    func startPolling(patientId: String) {
        pollingTask?.cancel()
        pollingTask = Task {
            while !Task.isCancelled {
                await fetchEvents(patientId: patientId)
                try? await Task.sleep(for: .seconds(30))
            }
        }
    }

    func stopPolling() {
        pollingTask?.cancel()
        pollingTask = nil
    }

    func fetchEvents(patientId: String) async {
        do {
            let response = try await api.getProactiveEvents(patientId)
            proactiveEvents = response.events ?? []
        } catch {
            // Silent fail — events are non-critical
        }
    }

    func acknowledgeEvent(_ eventId: String, patientId: String) async {
        do {
            try await api.acknowledgeEvent(eventId, patientId: patientId)
            proactiveEvents.removeAll { $0.id == eventId }
        } catch {
            // Silent fail
        }
    }

    private func contextualGreeting() -> String {
        let hour = Calendar.current.component(.hour, from: Date())
        switch hour {
        case 5..<12:  return "good morning"
        case 12..<17: return "good afternoon"
        case 17..<22: return "good evening"
        default:      return "good evening"
        }
    }
}
