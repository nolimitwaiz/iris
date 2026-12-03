import SwiftUI

struct HomeView: View {
    @Environment(AuthService.self) private var auth

    @State private var homeVM = HomeViewModel()
    @State private var chatVM = ChatViewModel()
    @State private var text = ""
    @State private var showChat = false
    @State private var showVoice = false
    @State private var voicePhase: IrisPhase = .idle

    private var patientId: String { auth.patientId ?? "" }

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()

            // Main content
            VStack(spacing: 0) {
                // Header
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(homeVM.greeting)
                            .font(.system(size: 11, weight: .light))
                            .foregroundStyle(Color.white.opacity(0.1))

                        Text(homeVM.firstName.isEmpty ? "iris" : homeVM.firstName)
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Color.white.opacity(0.35))
                    }

                    Spacer()

                    NavigationLink(destination: SettingsView()) {
                        Circle()
                            .fill(Color.white.opacity(0.03))
                            .frame(width: 32, height: 32)
                            .overlay(
                                Image(systemName: "gearshape")
                                    .font(.system(size: 14))
                                    .foregroundStyle(Color.white.opacity(0.15))
                            )
                    }
                }
                .padding(.horizontal, 24)
                .padding(.top, 16)

                Spacer()

                // Orb
                OrbView(phase: .idle, size: 220)
                    .opacity(0.35)
                    .onTapGesture {
                        showVoice = true
                    }

                Spacer()

                // Search pill
                SearchPill(
                    text: $text,
                    onSubmit: {
                        guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { return }
                        showChat = true
                        let msg = text
                        text = ""
                        Task { await chatVM.sendMessage(msg, patientId: patientId) }
                    },
                    onMicTap: { showVoice = true },
                    onAttachTap: { /* TODO: file picker */ },
                    isLoading: chatVM.isLoading
                )
                .padding(.horizontal, 20)
                .padding(.bottom, 16)

                // Proactive cards
                if let event = homeVM.proactiveEvents.first {
                    ProactiveCard(event: event) {
                        Task { await homeVM.acknowledgeEvent(event.id, patientId: patientId) }
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                }

                // Nav
                HStack(spacing: 40) {
                    navItem("home", icon: "house", active: true)
                    NavigationLink(destination: HealthView()) {
                        navItem("health", icon: "heart")
                    }
                    NavigationLink(destination: SettingsView()) {
                        navItem("settings", icon: "gearshape")
                    }
                }
                .padding(.bottom, 8)
            }
        }
        .navigationBarHidden(true)
        .preferredColorScheme(.dark)
        .task {
            homeVM.setup(patientId: patientId, patientName: auth.patientName)
            await chatVM.loadHistory(patientId: patientId)
        }
        .sheet(isPresented: $showChat) {
            ChatSheetView(chatVM: chatVM, patientId: patientId)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.background.opacity(0.97))
        }
        .fullScreenCover(isPresented: $showVoice) {
            VoiceSessionView(
                patientId: patientId,
                chatVM: chatVM,
                onDismiss: { showVoice = false }
            )
        }
    }

    private func navItem(_ label: String, icon: String, active: Bool = false) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 14))
            Text(label)
                .font(.system(size: 10, weight: .light))
        }
        .foregroundStyle(Color.white.opacity(active ? 0.2 : 0.08))
    }
}

#Preview {
    NavigationStack {
        HomeView()
            .environment(AuthService())
    }
}
