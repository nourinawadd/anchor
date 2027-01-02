import ExpoModulesCore
import WidgetKit

// The widgets run without the app. The app leaves what they show in the storage both share (the App Group),
// as one JSON text, and asks iOS to draw them again. Nothing here is sent anywhere.
//
// It also brings in taps on the Start button (Lock Screen, Control Center): that button can't open a link, so
// it leaves a word in the same storage (targets/widget/_shared/StartSessionIntent.swift).
public class AnchorWidgetsModule: Module {
  // The same three names as in AnchorWidgetStore in that file. utils/widgets.test.ts checks them.
  private static let group = "group.dev.gradproject.anchor"
  private static let dataKey = "anchor.widget.data"
  private static let linkKey = "anchor.widget.link"

  private var observer: NSObjectProtocol?

  private static var store: UserDefaults? { UserDefaults(suiteName: group) }

  public func definition() -> ModuleDefinition {
    Name("AnchorWidgets")

    Events("onLink")

    OnCreate {
      self.observer = NotificationCenter.default.addObserver(
        forName: Notification.Name(Self.linkKey), object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onLink")
      }
    }

    OnDestroy {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }

    // Saves the JSON and draws the widgets again, only when something changed: iOS limits how often a
    // widget may be drawn.
    AsyncFunction("save") { (json: String) -> Void in
      guard let store = Self.store, store.string(forKey: Self.dataKey) != json else { return }
      store.set(json, forKey: Self.dataKey)
      WidgetCenter.shared.reloadAllTimelines()
    }

    // Signed out: nothing of the account stays on the Home Screen.
    AsyncFunction("clear") { () -> Void in
      guard let store = Self.store, store.object(forKey: Self.dataKey) != nil else { return }
      store.removeObject(forKey: Self.dataKey)
      WidgetCenter.shared.reloadAllTimelines()
    }

    // The word the Start button left, once. nil when there is none.
    Function("takeLink") { () -> String? in
      guard let store = Self.store, let link = store.string(forKey: Self.linkKey) else { return nil }
      store.removeObject(forKey: Self.linkKey)
      return link
    }
  }
}
