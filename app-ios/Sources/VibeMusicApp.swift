import SwiftUI

@main
struct VibeMusicApp: App {
    @State private var viewModel = EditorViewModel()

    var body: some Scene {
        WindowGroup {
            EditorView(viewModel: viewModel)
        }
    }
}
