import SwiftUI

@main
struct IrisApp: App {
    @State private var auth = AuthService()

    var body: some Scene {
        WindowGroup {
            Group {
                if auth.isLoading {
                    // Splash
                    ZStack {
                        Theme.background.ignoresSafeArea()
                        OrbView(phase: .idle, size: 160)
                            .opacity(0.3)
                    }
                } else if auth.isAuthenticated {
                    NavigationStack {
                        HomeView()
                    }
                } else {
                    WelcomeView()
                }
            }
            .environment(auth)
            .preferredColorScheme(.dark)
        }
    }
}
