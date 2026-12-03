import Foundation

struct Patient: Codable, Identifiable, Sendable {
    let id: String
    var name: String
    var age: Int?
    var gender: String?
    var preferredName: String?

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case age
        case gender
        case preferredName = "preferred_name"
    }
}

// MARK: - Auth

struct RegisterRequest: Codable, Sendable {
    let email: String
    let name: String
    let phone: String?
}

struct RegisterResponse: Codable, Sendable {
    let patientId: String
    let pin: String
}

struct LoginRequest: Codable, Sendable {
    let email: String
    let pin: String
}

struct LoginResponse: Codable, Sendable {
    let patientId: String
    let name: String
}

struct PatientCheckResponse: Codable, Sendable {
    let exists: Bool
    let name: String?
}

struct VerifyCodeRequest: Codable, Sendable {
    let code: String
}

struct VerifyCodeResponse: Codable, Sendable {
    let patientId: String
    let name: String
}
