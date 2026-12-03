import Foundation

@MainActor
@Observable
final class AuthService {
    var isAuthenticated = false
    var patientId: String?
    var patientName: String?
    var isLoading = true

    private let api = APIClient.shared

    init() {
        Task { await checkExistingAuth() }
    }

    func checkExistingAuth() async {
        isLoading = true
        defer { isLoading = false }

        guard let storedId = KeychainHelper.patientId else {
            isAuthenticated = false
            return
        }

        do {
            let check = try await api.checkPatient(storedId)
            if check.exists {
                patientId = storedId
                patientName = check.name ?? KeychainHelper.patientName
                isAuthenticated = true
            } else {
                signOut()
            }
        } catch {
            // Network error — trust stored credentials
            patientId = storedId
            patientName = KeychainHelper.patientName
            isAuthenticated = true
        }
    }

    func register(email: String, name: String, phone: String? = nil) async throws -> String {
        let response = try await api.register(RegisterRequest(email: email, name: name, phone: phone))

        KeychainHelper.patientId = response.patientId
        KeychainHelper.patientName = name
        KeychainHelper.email = email
        KeychainHelper.pin = response.pin

        patientId = response.patientId
        patientName = name
        isAuthenticated = true

        return response.pin
    }

    func login(email: String, pin: String) async throws {
        let response = try await api.login(LoginRequest(email: email, pin: pin))

        KeychainHelper.patientId = response.patientId
        KeychainHelper.patientName = response.name
        KeychainHelper.email = email
        KeychainHelper.pin = pin

        patientId = response.patientId
        patientName = response.name
        isAuthenticated = true
    }

    func verifyCode(_ code: String) async throws {
        let response = try await api.verifyCode(code)

        KeychainHelper.patientId = response.patientId
        KeychainHelper.patientName = response.name

        patientId = response.patientId
        patientName = response.name
        isAuthenticated = true
    }

    func signOut() {
        KeychainHelper.clearAll()
        patientId = nil
        patientName = nil
        isAuthenticated = false
    }
}
