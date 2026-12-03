import Foundation
import Security

enum KeychainHelper {
    private static let service = "com.iris.health"

    static func save(key: String, value: String) {
        guard let data = value.data(using: .utf8) else { return }

        // Delete existing
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
        SecItemDelete(deleteQuery as CFDictionary)

        // Add new
        let addQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        ]
        SecItemAdd(addQuery as CFDictionary, nil)
    }

    static func load(key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess,
              let data = result as? Data,
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }
        return string
    }

    static func delete(key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
        SecItemDelete(query as CFDictionary)
    }

    static func clearAll() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

// MARK: - Convenience Keys

extension KeychainHelper {
    static var patientId: String? {
        get { load(key: "patient_id") }
        set {
            if let value = newValue { save(key: "patient_id", value: value) }
            else { delete(key: "patient_id") }
        }
    }

    static var patientName: String? {
        get { load(key: "patient_name") }
        set {
            if let value = newValue { save(key: "patient_name", value: value) }
            else { delete(key: "patient_name") }
        }
    }

    static var email: String? {
        get { load(key: "email") }
        set {
            if let value = newValue { save(key: "email", value: value) }
            else { delete(key: "email") }
        }
    }

    static var pin: String? {
        get { load(key: "pin") }
        set {
            if let value = newValue { save(key: "pin", value: value) }
            else { delete(key: "pin") }
        }
    }
}
