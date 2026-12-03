import SwiftUI

/// Glass-morphism search bar with orange glow bloom.
struct SearchPill: View {
    @Binding var text: String
    var placeholder: String = "ask iris anything..."
    var onSubmit: () -> Void = {}
    var onMicTap: () -> Void = {}
    var onAttachTap: () -> Void = {}
    var isLoading: Bool = false

    @FocusState private var isFocused: Bool

    var body: some View {
        HStack(spacing: 6) {
            // Attach button
            Button(action: onAttachTap) {
                Circle()
                    .fill(Theme.orange.opacity(0.08))
                    .frame(width: Theme.buttonSize, height: Theme.buttonSize)
                    .overlay(
                        Image(systemName: "paperclip")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Theme.orange.opacity(0.5))
                    )
            }

            // Text field
            TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Color.white.opacity(0.15)))
                .font(.system(size: 15, weight: .light))
                .foregroundStyle(Color.white.opacity(0.6))
                .focused($isFocused)
                .onSubmit(onSubmit)
                .autocorrectionDisabled()

            // Mic button
            Button(action: onMicTap) {
                Circle()
                    .fill(Theme.orange.opacity(0.08))
                    .frame(width: Theme.buttonSize, height: Theme.buttonSize)
                    .overlay(
                        Image(systemName: "mic.fill")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Theme.orange.opacity(0.5))
                    )
            }

            // Send button
            Button(action: onSubmit) {
                Circle()
                    .fill(text.trimmingCharacters(in: .whitespaces).isEmpty && !isLoading
                          ? Theme.orange.opacity(0.08)
                          : Theme.orange)
                    .frame(width: Theme.buttonSize, height: Theme.buttonSize)
                    .overlay(
                        Group {
                            if isLoading {
                                Image(systemName: "stop.fill")
                                    .font(.system(size: 10))
                                    .foregroundStyle(.white)
                            } else {
                                Image(systemName: "arrow.up")
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(.white)
                            }
                        }
                    )
            }
        }
        .padding(.horizontal, 8)
        .frame(height: Theme.pillHeight)
        .background(
            RoundedRectangle(cornerRadius: 9999)
                .fill(Color.white.opacity(0.02))
                .strokeBorder(Color.white.opacity(0.04), lineWidth: 1)
        )
        // Orange glow bloom (matches .search-glow CSS)
        .background(
            ZStack {
                // Thin border glow
                RoundedRectangle(cornerRadius: 9999)
                    .fill(Theme.orange.opacity(0.15))
                    .blur(radius: 1)
                    .padding(-1)

                // Wide radial bloom
                Ellipse()
                    .fill(
                        RadialGradient(
                            colors: [
                                Theme.orange.opacity(0.25),
                                Theme.orange.opacity(0.15),
                                Theme.orange.opacity(0.06),
                                Theme.orange.opacity(0.02),
                                .clear
                            ],
                            center: .center,
                            startRadius: 0,
                            endRadius: 120
                        )
                    )
                    .frame(height: 160)
                    .padding(.horizontal, -50)
            }
        )
    }
}

#Preview {
    ZStack {
        Color.black.ignoresSafeArea()
        SearchPill(text: .constant(""), placeholder: "ask iris anything...")
            .padding(.horizontal, 20)
    }
}
