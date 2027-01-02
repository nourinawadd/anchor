import DeviceActivity
import ExpoModulesCore
import FamilyControls
import ManagedSettings
import SwiftUI
import UIKit

private let kSelectionKey = "anchor.screenTime.familyActivitySelection"
private let kStoreSuffix  = "anchor.focus.shield"

@available(iOS 16.0, *)
private enum SelectionStore {
  static func load() -> FamilyActivitySelection? {
    guard let data = UserDefaults.standard.data(forKey: kSelectionKey) else { return nil }
    return try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
  }

  static func save(_ selection: FamilyActivitySelection) {
    if let data = try? PropertyListEncoder().encode(selection) {
      UserDefaults.standard.set(data, forKey: kSelectionKey)
    }
  }

  static func clear() {
    UserDefaults.standard.removeObject(forKey: kSelectionKey)
  }
}

/** Wakes the activity-monitor extension when the Hard lock changes, even if Anchor is closed. */
@available(iOS 16.0, *)
private enum LockSchedule {
  private static let end = DeviceActivityName("anchor.hard.end")
  /// iOS allows about 20 schedules per app. Later breaks are scheduled when
  /// the app next runs, since it sets the lock again at every phase change.
  private static let maxBreaks = 8
  private static let changes = (0..<(maxBreaks * 2)).map { DeviceActivityName("anchor.hard.change.\($0)") }

  /// One wake-up at the end, and one at the start and end of each break.
  static func set(_ lock: HardLock) throws {
    try wake(end, at: lock.endsAt)
    let now = Date()
    let times = lock.breaks
      .filter { $0.until > now && $0.from < lock.endsAt }
      .prefix(maxBreaks)
      .flatMap { [$0.from, $0.until] }
      .filter { $0 > now && $0 < lock.endsAt }
    for (name, time) in zip(changes, times) { try wake(name, at: time) }
    DeviceActivityCenter().stopMonitoring(Array(changes.dropFirst(times.count)))
  }

  static func clear() {
    DeviceActivityCenter().stopMonitoring([end] + changes)
  }

  /// iOS rejects intervals under 15 minutes, so the interval starts at the
  /// moment that matters instead of ending there. Hours, minutes and seconds
  /// only (full dates are unreliable), which means `date` must be under a day
  /// away. A start that isn't in the future would be booked for tomorrow.
  private static func wake(_ name: DeviceActivityName, at date: Date) throws {
    let from  = max(date, Date().addingTimeInterval(5))
    let start = Date(timeIntervalSinceReferenceDate: from.timeIntervalSinceReferenceDate.rounded(.up))
    let parts: Set<Calendar.Component> = [.hour, .minute, .second]
    let schedule = DeviceActivitySchedule(
      intervalStart: Calendar.current.dateComponents(parts, from: start),
      intervalEnd:   Calendar.current.dateComponents(parts, from: start.addingTimeInterval(16 * 60)),
      repeats: false
    )
    try DeviceActivityCenter().startMonitoring(name, during: schedule)
  }
}

/// Under a day, because schedules have no date (see LockSchedule.wake).
private let kMaxLockSeconds: TimeInterval = 23 * 60 * 60

@available(iOS 16.0, *)
private final class SelectionBox: ObservableObject {
  @Published var value: FamilyActivitySelection
  init(_ initial: FamilyActivitySelection) { self.value = initial }
}

@available(iOS 16.0, *)
private struct PickerHost: View {
  @ObservedObject var box: SelectionBox
  let onDone:   () -> Void
  let onCancel: () -> Void

  var body: some View {
    NavigationView {
      FamilyActivityPicker(selection: $box.value)
        .navigationTitle("Block Apps")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Cancel", action: onCancel)
          }
          ToolbarItem(placement: .confirmationAction) {
            Button("Done", action: onDone).bold()
          }
        }
    }
  }
}

public class AnchorScreenTimeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AnchorScreenTime")

    // Lifts a Hard lock that ended while iOS failed to wake the extension.
    OnCreate {
      if #available(iOS 16.0, *) { AnchorShieldState.reconcile() }
    }

    AsyncFunction("getAuthorizationStatus") { () -> String in
      if #available(iOS 16.0, *) {
        return Self.statusString(AuthorizationCenter.shared.authorizationStatus)
      }
      return "unsupported"
    }

    AsyncFunction("requestAuthorization") { (promise: Promise) in
      if #available(iOS 16.0, *) {
        Task { @MainActor in
          do {
            try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
            promise.resolve(Self.statusString(AuthorizationCenter.shared.authorizationStatus))
          } catch {
            promise.reject("ERR_FAMILY_CONTROLS_AUTH", error.localizedDescription)
          }
        }
      } else {
        promise.resolve("unsupported")
      }
    }

    AsyncFunction("presentPicker") { (promise: Promise) in
      if #available(iOS 16.0, *) {
        Task { @MainActor in
          guard let presenter = Self.topViewController() else {
            promise.reject("ERR_NO_PRESENTER", "No view controller to present from")
            return
          }
          let box = SelectionBox(SelectionStore.load() ?? FamilyActivitySelection())
          var holder: UIHostingController<PickerHost>?
          var resolved = false
          let view = PickerHost(
            box: box,
            onDone: {
              if resolved { return }
              resolved = true
              holder?.dismiss(animated: true) {
                SelectionStore.save(box.value)
                promise.resolve(Self.summarize(box.value))
              }
            },
            onCancel: {
              if resolved { return }
              resolved = true
              holder?.dismiss(animated: true) {
                promise.resolve(NSNull())
              }
            }
          )
          let host = UIHostingController(rootView: view)
          host.modalPresentationStyle = .formSheet
          host.isModalInPresentation = true   // a swipe would close it with no answer
          holder = host
          presenter.present(host, animated: true)
        }
      } else {
        promise.reject("ERR_UNSUPPORTED", "Family Controls requires iOS 16+")
      }
    }

    AsyncFunction("getSelectionSummary") { () -> Any in
      if #available(iOS 16.0, *), let selection = SelectionStore.load() {
        return Self.summarize(selection)
      }
      return NSNull()
    }

    AsyncFunction("hasSelection") { () -> Bool in
      if #available(iOS 16.0, *), let selection = SelectionStore.load() {
        return !selection.applicationTokens.isEmpty
            || !selection.categoryTokens.isEmpty
            || !selection.webDomainTokens.isEmpty
      }
      return false
    }

    AsyncFunction("clearSelection") {
      if #available(iOS 16.0, *) {
        SelectionStore.clear()
      }
    }

    AsyncFunction("applyShield") { (promise: Promise) in
      if #available(iOS 16.0, *) {
        guard AuthorizationCenter.shared.authorizationStatus == .approved else {
          promise.reject("ERR_NOT_AUTHORIZED", "Screen Time authorization not approved")
          return
        }
        guard let selection = SelectionStore.load() else {
          promise.reject("ERR_NO_SELECTION", "No apps selected to block")
          return
        }
        let store = ManagedSettingsStore(named: ManagedSettingsStore.Name(kStoreSuffix))
        AnchorShieldState.apply(selection, to: store)
        promise.resolve(nil)
      } else {
        promise.reject("ERR_UNSUPPORTED", "Family Controls requires iOS 16+")
      }
    }

    AsyncFunction("clearShield") {
      if #available(iOS 16.0, *) {
        let store = ManagedSettingsStore(named: ManagedSettingsStore.Name(kStoreSuffix))
        AnchorShieldState.clear(store)
      }
    }

    // MARK: Hard lock

    // Blocks the selected apps until endsAtMs, even if Anchor is killed, except
    // during `breaks` ([fromMs, untilMs] pairs). Call it again with the same key
    // whenever the end or the breaks change: it replaces the whole plan.
    AsyncFunction("setHardLock") { (sessionKey: String, endsAtMs: Double, breaks: [[Double]], promise: Promise) in
      guard #available(iOS 16.0, *) else {
        promise.reject("ERR_UNSUPPORTED", "Family Controls requires iOS 16+")
        return
      }
      guard AuthorizationCenter.shared.authorizationStatus == .approved else {
        promise.reject("ERR_NOT_AUTHORIZED", "Screen Time authorization not approved")
        return
      }
      // Without the App Group the extensions couldn't see the lock.
      guard FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: AnchorShieldState.appGroup) != nil else {
        promise.reject("ERR_APP_GROUP", "The App Group is missing from this build")
        return
      }
      let current = Self.activeLock()
      if let current = current, current.sessionKey != sessionKey {
        promise.reject("ERR_LOCK_ACTIVE", "Apps are still blocked by an earlier Hard session")
        return
      }
      guard let selection = current?.selection ?? SelectionStore.load(),
            !selection.applicationTokens.isEmpty
              || !selection.categoryTokens.isEmpty
              || !selection.webDomainTokens.isEmpty else {
        promise.reject("ERR_NO_SELECTION", "No apps selected to block")
        return
      }
      let lock = HardLock(
        sessionKey: sessionKey,
        endsAt: Self.date(endsAtMs),
        breaks: breaks.filter { $0.count == 2 }.map { OpenBreak(from: Self.date($0[0]), until: Self.date($0[1])) },
        selection: selection)
      Self.setLock(lock, replacing: current, promise)
    }

    // The session ended with the NFC tag, or completed. Never after a strike.
    AsyncFunction("endHardLock") {
      if #available(iOS 16.0, *) {
        AnchorShieldState.saveLock(nil)
        AnchorShieldState.reconcile()
        LockSchedule.clear()
      }
    }

    AsyncFunction("getHardLock") { () -> [String: Any]? in
      guard #available(iOS 16.0, *), let lock = Self.activeLock() else { return nil }
      return ["sessionKey": lock.sessionKey, "endsAtMs": Self.ms(lock.endsAt)]
    }

    // MARK: Attempts

    // Starts counting taps on the shield. The same key keeps the count (a resumed session).
    AsyncFunction("beginAttempts") { (sessionKey: String, maxAttempts: Int?) in
      if #available(iOS 16.0, *), AnchorShieldState.loadAttempts()?.sessionKey != sessionKey {
        AnchorShieldState.saveAttempts(
          AttemptLog(sessionKey: sessionKey, maxAttempts: maxAttempts, times: []))
      }
    }

    AsyncFunction("getAttempts") { () -> [String: Any]? in
      guard #available(iOS 16.0, *), let log = AnchorShieldState.loadAttempts() else { return nil }
      var result: [String: Any] = ["sessionKey": log.sessionKey, "attemptsMs": log.times.map(Self.ms)]
      if let targets = log.targets { result["targets"] = targets.map { $0.encoded } }
      return result
    }

    AsyncFunction("endAttempts") {
      if #available(iOS 16.0, *) { AnchorShieldState.saveAttempts(nil) }
    }

    // The blocked-app screen's look: "light", "dark", or nil to follow the phone.
    AsyncFunction("setAppearance") { (look: String?) in
      if #available(iOS 16.0, *) { AnchorShieldState.saveAppearance(look) }
    }
  }

  private static func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
  private static func ms(_ date: Date) -> Double { (date.timeIntervalSince1970 * 1000).rounded() }

  @available(iOS 16.0, *)
  private static func activeLock() -> HardLock? {
    guard let lock = AnchorShieldState.loadLock(), !lock.isOver() else { return nil }
    return lock
  }

  /// Saves the lock, schedules its changes, then applies it. If iOS refuses the
  /// schedule nothing changes: a lock must never exist without its end.
  @available(iOS 16.0, *)
  private static func setLock(_ lock: HardLock, replacing old: HardLock?, _ promise: Promise) {
    guard !lock.isOver(), lock.endsAt.timeIntervalSinceNow <= kMaxLockSeconds else {
      promise.reject("ERR_BAD_END", "The end must be in the future and less than 23 hours away")
      return
    }
    // Saved first: replacing a schedule wakes the extension, which reads this.
    AnchorShieldState.saveLock(lock)
    do {
      try LockSchedule.set(lock)
    } catch {
      AnchorShieldState.saveLock(old)
      if let old = old {
        try? LockSchedule.set(old)
      } else {
        LockSchedule.clear()
      }
      AnchorShieldState.reconcile()
      promise.reject("ERR_SCHEDULE", error.localizedDescription)
      return
    }
    AnchorShieldState.reconcile()
    promise.resolve(nil)
  }

  @available(iOS 16.0, *)
  private static func statusString(_ status: AuthorizationStatus) -> String {
    switch status {
    case .notDetermined: return "notDetermined"
    case .denied:        return "denied"
    case .approved:      return "approved"
    @unknown default:    return "unknown"
    }
  }

  @available(iOS 16.0, *)
  private static func summarize(_ selection: FamilyActivitySelection) -> [String: Int] {
    [
      "applicationCount": selection.applicationTokens.count,
      "categoryCount":    selection.categoryTokens.count,
      "webDomainCount":   selection.webDomainTokens.count,
    ]
  }

  @MainActor
  private static func topViewController(base: UIViewController? = nil) -> UIViewController? {
    let root = base ?? UIApplication.shared.connectedScenes
      .compactMap { ($0 as? UIWindowScene)?.keyWindow }
      .first?.rootViewController
    if let nav = root as? UINavigationController {
      return topViewController(base: nav.visibleViewController)
    }
    if let tab = root as? UITabBarController, let selected = tab.selectedViewController {
      return topViewController(base: selected)
    }
    if let presented = root?.presentedViewController {
      return topViewController(base: presented)
    }
    return root
  }
}
