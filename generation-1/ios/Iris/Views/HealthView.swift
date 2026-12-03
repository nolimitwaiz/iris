import SwiftUI

/// Health data dashboard — placeholder for Step 5.
struct HealthView: View {
    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()

            VStack(spacing: 20) {
                Text("health")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.35))

                Text("Coming soon — weight, BP, heart rate, SpO2 trends")
                    .font(.system(size: 13, weight: .light))
                    .foregroundStyle(Color.white.opacity(0.15))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 40)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .preferredColorScheme(.dark)
    }
}

#Preview {
    NavigationStack {
        HealthView()
    }
}
