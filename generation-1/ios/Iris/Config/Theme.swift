import SwiftUI

enum IrisPhase: String, CaseIterable {
    case idle
    case listening
    case thinking
    case speaking
}

enum Theme {
    // MARK: - Brand Colors
    static let orange = Color(red: 232/255, green: 120/255, blue: 58/255)   // #E8783A
    static let background = Color(red: 0.02, green: 0.02, blue: 0.02)       // near-black
    static let cardBackground = Color.white.opacity(0.04)
    static let cardBorder = Color.white.opacity(0.06)
    static let textPrimary = Color.white.opacity(0.85)
    static let textSecondary = Color.white.opacity(0.45)
    static let textTertiary = Color.white.opacity(0.15)
    static let textMuted = Color.white.opacity(0.10)

    // MARK: - Phase Colors (matching WaveBar.tsx)
    static func phaseColor(_ phase: IrisPhase) -> Color {
        switch phase {
        case .idle:      return .white
        case .listening: return Color(red: 80/255, green: 220/255, blue: 130/255)
        case .thinking:  return Color(red: 200/255, green: 200/255, blue: 255/255)
        case .speaking:  return orange
        }
    }

    static func phaseRGB(_ phase: IrisPhase) -> (r: Double, g: Double, b: Double) {
        switch phase {
        case .idle:      return (1.0, 1.0, 1.0)
        case .listening: return (80/255, 220/255, 130/255)
        case .thinking:  return (200/255, 200/255, 255/255)
        case .speaking:  return (255/255, 165/255, 50/255)
        }
    }

    // MARK: - Status Colors
    static let statusGreen = Color(red: 91/255, green: 138/255, blue: 111/255)
    static let statusRed = Color(red: 212/255, green: 119/255, blue: 107/255)
    static let statusYellow = Color(red: 212/255, green: 167/255, blue: 106/255)
    static let statusBlue = Color(red: 107/255, green: 155/255, blue: 210/255)

    // MARK: - Dimensions
    static let cornerRadius: CGFloat = 24
    static let pillHeight: CGFloat = 48
    static let buttonSize: CGFloat = 36
    static let orbRadius: CGFloat = 120
}
