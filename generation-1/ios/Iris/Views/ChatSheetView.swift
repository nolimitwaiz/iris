import SwiftUI

struct ChatSheetView: View {
    @Bindable var chatVM: ChatViewModel
    let patientId: String
    @State private var text = ""
    @FocusState private var isFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack {
                Text("iris")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.25))
                Spacer()
            }
            .padding(.horizontal, 20)
            .padding(.top, 16)
            .padding(.bottom, 8)

            // Messages
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(chatVM.messages) { msg in
                            HStack {
                                if msg.role == .user { Spacer(minLength: 60) }

                                Text(msg.content)
                                    .font(.system(size: 13, weight: .regular))
                                    .foregroundStyle(msg.role == .user ? Color.white.opacity(0.75) : Color.white.opacity(0.5))
                                    .lineSpacing(4)
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 10)
                                    .background(
                                        msg.role == .user
                                        ? RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.06))
                                        : nil
                                    )

                                if msg.role == .assistant { Spacer(minLength: 40) }
                            }
                            .id(msg.id)
                        }

                        if chatVM.isLoading && chatVM.streamingText.isEmpty {
                            HStack {
                                Text("thinking...")
                                    .font(.system(size: 12, weight: .light))
                                    .foregroundStyle(Color.white.opacity(0.1))
                                Spacer()
                            }
                            .padding(.horizontal, 16)
                        }
                    }
                    .padding(.horizontal, 20)
                }
                .onChange(of: chatVM.messages.count) { _, _ in
                    if let last = chatVM.messages.last {
                        withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
            }

            // Input
            HStack(spacing: 8) {
                TextField("", text: $text, prompt: Text("message iris...").foregroundStyle(Color.white.opacity(0.15)))
                    .font(.system(size: 14, weight: .light))
                    .foregroundStyle(Color.white.opacity(0.6))
                    .focused($isFocused)
                    .onSubmit(send)

                Button(action: send) {
                    Circle()
                        .fill(text.trimmingCharacters(in: .whitespaces).isEmpty
                              ? Theme.orange.opacity(0.08)
                              : Theme.orange)
                        .frame(width: 32, height: 32)
                        .overlay(
                            Image(systemName: chatVM.isLoading ? "stop.fill" : "arrow.up")
                                .font(.system(size: chatVM.isLoading ? 10 : 13, weight: .semibold))
                                .foregroundStyle(.white)
                        )
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .onAppear { isFocused = true }
    }

    private func send() {
        let msg = text.trimmingCharacters(in: .whitespaces)
        guard !msg.isEmpty else { return }
        text = ""
        Task { await chatVM.sendMessage(msg, patientId: patientId) }
    }
}
