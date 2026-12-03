import SwiftUI

/// Full-screen voice overlay — the orb fills the screen, reacts to voice.
/// Voice pipeline (STT/TTS) will be wired in Step 4.
/// For now this is a visual placeholder that shows the orb in listening state.
struct VoiceSessionView: View {
    let patientId: String
    @Bindable var chatVM: ChatViewModel
    var onDismiss: () -> Void

    @State private var phase: IrisPhase = .listening
    @State private var partialTranscript = ""
    @State private var statusText = "tap to speak"

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()

            // Dismiss tap area
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture {
                    // Will toggle voice state when pipeline is wired
                }

            // Close button
            VStack {
                HStack {
                    Spacer()
                    Button(action: onDismiss) {
                        Circle()
                            .fill(Color.white.opacity(0.04))
                            .frame(width: 32, height: 32)
                            .overlay(
                                Image(systemName: "xmark")
                                    .font(.system(size: 12, weight: .medium))
                                    .foregroundStyle(Color.white.opacity(0.25))
                            )
                    }
                    .padding(.trailing, 20)
                    .padding(.top, 20)
                }
                Spacer()
            }

            // Orb
            OrbView(phase: phase, size: 280)

            // Partial transcript (above center)
            if !partialTranscript.isEmpty {
                VStack {
                    Spacer()
                        .frame(height: UIScreen.main.bounds.height * 0.18)

                    Text(partialTranscript)
                        .font(.system(size: 14, weight: .light))
                        .italic()
                        .foregroundStyle(Color.white.opacity(0.4))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 40)
                        .padding(.vertical, 10)
                        .background(
                            RoundedRectangle(cornerRadius: 16)
                                .fill(Color.white.opacity(0.04))
                        )

                    Spacer()
                }
            }

            // Status label (below center)
            VStack {
                Spacer()

                Text(statusText)
                    .font(.system(size: 11, weight: .light))
                    .tracking(1.2)
                    .foregroundStyle(Color.white.opacity(0.08))
                    .padding(.bottom, UIScreen.main.bounds.height * 0.22)
            }
        }
        .preferredColorScheme(.dark)
        .statusBarHidden()
    }
}

#Preview {
    VoiceSessionView(
        patientId: "test",
        chatVM: ChatViewModel(),
        onDismiss: {}
    )
}
