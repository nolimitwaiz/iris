import SwiftUI

/// Card for Iris responses and alerts — slides up from bottom.
struct ResponseCard: View {
    let content: String
    var type: CardType = .response
    var onDismiss: (() -> Void)?

    enum CardType {
        case response
        case alert
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(content)
                .font(.system(size: 13, weight: .regular))
                .foregroundStyle(type == .alert ? Color.white.opacity(0.6) : Color.white.opacity(0.45))
                .lineSpacing(4)

            if let onDismiss {
                Button(action: onDismiss) {
                    Text("got it")
                        .font(.system(size: 10, weight: .regular))
                        .foregroundStyle(Color.white.opacity(0.1))
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 16)
                .fill(type == .alert
                      ? Theme.statusRed.opacity(0.08)
                      : Color.white.opacity(0.025))
                .strokeBorder(type == .alert
                              ? Theme.statusRed.opacity(0.12)
                              : Color.white.opacity(0.03), lineWidth: 1)
        )
        .transition(.asymmetric(
            insertion: .move(edge: .bottom).combined(with: .opacity),
            removal: .opacity
        ))
    }
}

/// Card for proactive events from Iris.
struct ProactiveCard: View {
    let event: ProactiveEvent
    var onDismiss: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(event.displayMessage)
                .font(.system(size: 13, weight: .regular))
                .foregroundStyle(Color.white.opacity(0.35))
                .lineSpacing(4)

            Button(action: onDismiss) {
                Text("dismiss")
                    .font(.system(size: 10, weight: .regular))
                    .foregroundStyle(Color.white.opacity(0.1))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 16)
                .fill(Color.white.opacity(0.025))
                .strokeBorder(Color.white.opacity(0.03), lineWidth: 1)
        )
    }
}

#Preview {
    ZStack {
        Color.black.ignoresSafeArea()
        VStack(spacing: 12) {
            ResponseCard(content: "Your weight looks stable at 192. Keep it up.", onDismiss: {})
            ResponseCard(content: "Your blood pressure is elevated. Please sit down and rest.", type: .alert, onDismiss: {})
        }
        .padding()
    }
}
