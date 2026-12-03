import Foundation

enum Environment {
    case development
    case production
}

@MainActor
final class AppConfig: ObservableObject {
    static let shared = AppConfig()

    #if DEBUG
    let environment: Environment = .development
    #else
    let environment: Environment = .production
    #endif

    var apiBaseURL: String {
        switch environment {
        case .development:
            return "http://localhost:3001"
        case .production:
            return "https://backend-production-1a0b.up.railway.app"
        }
    }

    let appName = "Iris"
    let appVersion = "1.0.0"
}
