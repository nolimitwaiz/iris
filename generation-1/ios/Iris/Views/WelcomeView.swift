import SwiftUI

struct WelcomeView: View {
    @Environment(AuthService.self) private var auth

    @State private var mode: Mode = .welcome
    @State private var email = ""
    @State private var name = ""
    @State private var pin = ""
    @State private var generatedPin = ""
    @State private var error: String?
    @State private var isLoading = false

    enum Mode {
        case welcome
        case register
        case login
        case pinShow
    }

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                Spacer()

                // Breathing orb
                OrbView(phase: .idle, size: 180)
                    .opacity(0.4)
                    .padding(.bottom, 40)

                // Title
                VStack(spacing: 6) {
                    Text("iris")
                        .font(.system(size: 28, weight: .light, design: .default))
                        .foregroundStyle(Color.white.opacity(0.8))

                    Text("your care companion")
                        .font(.system(size: 13, weight: .light))
                        .foregroundStyle(Color.white.opacity(0.2))
                }
                .padding(.bottom, 50)

                // Content
                switch mode {
                case .welcome:
                    welcomeButtons
                case .register:
                    registerForm
                case .login:
                    loginForm
                case .pinShow:
                    pinShowView
                }

                Spacer()

                if let error {
                    Text(error)
                        .font(.system(size: 12, weight: .regular))
                        .foregroundStyle(Theme.statusRed.opacity(0.8))
                        .padding(.bottom, 20)
                }
            }
            .padding(.horizontal, 40)
        }
        .preferredColorScheme(.dark)
    }

    // MARK: - Welcome

    private var welcomeButtons: some View {
        VStack(spacing: 12) {
            Button(action: { withAnimation { mode = .register } }) {
                Text("get started")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
                    .background(Theme.orange)
                    .clipShape(Capsule())
            }

            Button(action: { withAnimation { mode = .login } }) {
                Text("sign in")
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(Color.white.opacity(0.4))
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
                    .background(Color.white.opacity(0.04))
                    .clipShape(Capsule())
            }
        }
        .frame(maxWidth: 300)
    }

    // MARK: - Register

    private var registerForm: some View {
        VStack(spacing: 16) {
            IrisTextField(text: $name, placeholder: "your name", icon: "person")
            IrisTextField(text: $email, placeholder: "email", icon: "envelope", keyboardType: .emailAddress)

            Button(action: doRegister) {
                Group {
                    if isLoading {
                        ProgressView().tint(.white)
                    } else {
                        Text("create account")
                    }
                }
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 48)
                .background(canRegister ? Theme.orange : Theme.orange.opacity(0.3))
                .clipShape(Capsule())
            }
            .disabled(!canRegister || isLoading)

            Button(action: { withAnimation { mode = .welcome } }) {
                Text("back")
                    .font(.system(size: 13, weight: .regular))
                    .foregroundStyle(Color.white.opacity(0.2))
            }
        }
        .frame(maxWidth: 300)
    }

    private var canRegister: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty &&
        !email.trimmingCharacters(in: .whitespaces).isEmpty &&
        email.contains("@")
    }

    private func doRegister() {
        guard canRegister else { return }
        isLoading = true
        error = nil
        Task {
            do {
                let pin = try await auth.register(email: email.lowercased().trimmingCharacters(in: .whitespaces), name: name.trimmingCharacters(in: .whitespaces))
                generatedPin = pin
                withAnimation { mode = .pinShow }
            } catch {
                self.error = "Couldn't create account. Try again."
            }
            isLoading = false
        }
    }

    // MARK: - Login

    private var loginForm: some View {
        VStack(spacing: 16) {
            IrisTextField(text: $email, placeholder: "email", icon: "envelope", keyboardType: .emailAddress)
            IrisTextField(text: $pin, placeholder: "4-digit PIN", icon: "lock", keyboardType: .numberPad)

            Button(action: doLogin) {
                Group {
                    if isLoading {
                        ProgressView().tint(.white)
                    } else {
                        Text("sign in")
                    }
                }
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 48)
                .background(canLogin ? Theme.orange : Theme.orange.opacity(0.3))
                .clipShape(Capsule())
            }
            .disabled(!canLogin || isLoading)

            Button(action: { withAnimation { mode = .welcome } }) {
                Text("back")
                    .font(.system(size: 13, weight: .regular))
                    .foregroundStyle(Color.white.opacity(0.2))
            }
        }
        .frame(maxWidth: 300)
    }

    private var canLogin: Bool {
        !email.trimmingCharacters(in: .whitespaces).isEmpty && pin.count >= 4
    }

    private func doLogin() {
        guard canLogin else { return }
        isLoading = true
        error = nil
        Task {
            do {
                try await auth.login(email: email.lowercased().trimmingCharacters(in: .whitespaces), pin: pin)
            } catch {
                self.error = "Invalid email or PIN."
            }
            isLoading = false
        }
    }

    // MARK: - PIN Show

    private var pinShowView: some View {
        VStack(spacing: 20) {
            Text("your PIN")
                .font(.system(size: 13, weight: .regular))
                .foregroundStyle(Color.white.opacity(0.3))

            Text(generatedPin)
                .font(.system(size: 36, weight: .semibold, design: .monospaced))
                .foregroundStyle(Theme.orange)
                .tracking(8)

            Text("save this — you'll need it to sign in")
                .font(.system(size: 12, weight: .light))
                .foregroundStyle(Color.white.opacity(0.2))
                .multilineTextAlignment(.center)

            Button(action: { /* Auth is already set, view will dismiss */ }) {
                Text("continue")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
                    .background(Theme.orange)
                    .clipShape(Capsule())
            }
        }
        .frame(maxWidth: 300)
    }
}

// MARK: - Text Field

struct IrisTextField: View {
    @Binding var text: String
    let placeholder: String
    var icon: String = ""
    var keyboardType: UIKeyboardType = .default

    var body: some View {
        HStack(spacing: 10) {
            if !icon.isEmpty {
                Image(systemName: icon)
                    .font(.system(size: 14))
                    .foregroundStyle(Color.white.opacity(0.15))
                    .frame(width: 20)
            }
            TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Color.white.opacity(0.15)))
                .font(.system(size: 15, weight: .light))
                .foregroundStyle(Color.white.opacity(0.6))
                .keyboardType(keyboardType)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
        }
        .padding(.horizontal, 16)
        .frame(height: 48)
        .background(
            RoundedRectangle(cornerRadius: 9999)
                .fill(Color.white.opacity(0.03))
                .strokeBorder(Color.white.opacity(0.05), lineWidth: 1)
        )
    }
}

#Preview {
    WelcomeView()
        .environment(AuthService())
}
