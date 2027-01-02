import AppIntents
import Foundation

// This file is part of two targets: the app and the widgets (the folder name `_shared` does that).
// It has to be: a button that opens the app only works when iOS finds its intent in both.

/// The App Group storage that the app and the widgets share.
/// modules/anchor-widgets uses the same three names: utils/widgets.test.ts checks that they match.
enum AnchorWidgetStore {
  static let group = "group.dev.gradproject.anchor"
  static let dataKey = "anchor.widget.data"
  static let linkKey = "anchor.widget.link"
}

/// The Start button (Lock Screen, Control Center, Action button).
/// iOS opens Anchor and runs this inside it. Custom links like anchor://start aren't allowed from a
/// control, so it leaves the word "start" in the shared storage and tells the app to look.
/// It never starts a session by itself: the app opens New session, and the tag is scanned there.
@available(iOS 18.0, *)
struct StartSessionIntent: AppIntent {
  static let title: LocalizedStringResource = "Start a session"
  static let description = IntentDescription("Opens Anchor ready to start a focus session.")
  static let openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    UserDefaults(suiteName: AnchorWidgetStore.group)?.set("start", forKey: AnchorWidgetStore.linkKey)
    NotificationCenter.default.post(name: Notification.Name(AnchorWidgetStore.linkKey), object: nil)
    return .result()
  }
}
