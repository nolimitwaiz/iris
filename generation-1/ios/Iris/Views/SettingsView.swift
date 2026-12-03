import SwiftUI

struct SettingsView: View {
    @Environment(AuthService.self) private var auth

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()

            VStack(spacing: 24) {
                Text("settings")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.35))
                    .padding(.top, 20)

                // Account info
                VStack(alignment: .leading, spacing: 8) {
                    settingRow("name", value: auth.patientName ?? "—")
                    settingRow("email", value: KeychainHelper.email ?? "—")
                    settingRow("patient id", value: String((auth.patientId ?? "—").prefix(8)) + "...")
                }
                .padding(.horizontal, 24)

                Spacer()

                // Sign out
                Button(action: { auth.signOut() }) {
                    Text("sign out")
                        .font(.system(size: 14, weight: .regular))
                        .foregroundStyle(Theme.statusRed.opacity(0.7))
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
                        .background(Theme.statusRed.opacity(0.06))
                        .clipShape(Capsule())
                }
                .padding(.horizontal, 40)
                .padding(.bottom, 40)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .preferredColorScheme(.dark)
    }

    private func settingRow(_ label: String, value: String) -> some View {
        HStack {
            Text(label)
                .font(.system(size: 12, weight: .light))
                .foregroundStyle(Color.white.opacity(0.15))
            Spacer()
            Text(value)
                .font(.system(size: 13, weight: .regular))
                .foregroundStyle(Color.white.opacity(0.4))
        }
        .padding(.vertical, 8)
    }
}

#Preview {
    NavigationStack {
        SettingsView()
            .environment(AuthService())
    }
}
