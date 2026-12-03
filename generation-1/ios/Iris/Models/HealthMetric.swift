import Foundation

struct HealthMetric: Codable, Sendable {
    let metricType: String
    let value: Double
    let unit: String
    let source: String
    let measuredAt: String

    enum CodingKeys: String, CodingKey {
        case metricType = "metric_type"
        case value
        case unit
        case source
        case measuredAt = "measured_at"
    }
}

struct HealthIngestRequest: Codable, Sendable {
    let patientId: String
    let source: String
    let metrics: [HealthMetric]

    enum CodingKeys: String, CodingKey {
        case patientId = "patient_id"
        case source
        case metrics
    }
}

struct HealthSummaryResponse: Codable, Sendable {
    let summary: HealthSummary?
}

struct HealthSummary: Codable, Sendable {
    let weight: MetricSummary?
    let bloodPressure: MetricSummary?
    let heartRate: MetricSummary?
    let spo2: MetricSummary?

    enum CodingKeys: String, CodingKey {
        case weight
        case bloodPressure = "blood_pressure"
        case heartRate = "heart_rate"
        case spo2
    }
}

struct MetricSummary: Codable, Sendable {
    let latest: Double?
    let unit: String?
    let trend: String?
    let min: Double?
    let max: Double?
    let avg: Double?
}
