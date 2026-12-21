import ExpoModulesCore
import UIKit
import notify

// Strict focus mode (docs/focus-modes.md) needs to tell "locked the phone"
// apart from "switched to another app". Both send the app to the background,
// and iOS has no documented API that says which happened. This module listens
// for SpringBoard's "lock complete" Darwin notification, which fires when the
// screen locks. It is not a documented Apple API: App Store review may ask
// about it.
//
// The last lock instant is kept in UserDefaults so it is still readable in a
// fresh process after the app was killed (App.reconcileOrphans).
//
// It also wraps beginBackgroundTask, so JS keeps running for a short while
// after the app leaves the foreground — long enough for the 10 s Strict timer
// to fire and end the session even if the user never comes back.
public class AnchorAppPresenceModule: Module {
  private static let lockKey = "anchor.lastLockAtMs"
  private static let lockNotification = "com.apple.springboard.lockcomplete"

  private var lockToken: Int32 = 0
  private var monitoring = false
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid

  public func definition() -> ModuleDefinition {
    Name("AnchorAppPresence")

    Function("startMonitoring") {
      self.startMonitoring()
    }

    Function("stopMonitoring") {
      self.stopMonitoring()
    }

    // Milliseconds since 1970 of the last lock seen, or 0 if none.
    Function("lastLockAtMs") { () -> Double in
      UserDefaults.standard.double(forKey: Self.lockKey)
    }

    AsyncFunction("beginBackgroundTask") {
      self.beginBackgroundTask()
    }.runOnQueue(.main)

    AsyncFunction("endBackgroundTask") {
      self.endBackgroundTask()
    }.runOnQueue(.main)

    OnDestroy {
      self.stopMonitoring()
      DispatchQueue.main.async { self.endBackgroundTask() }
    }
  }

  private func startMonitoring() {
    if monitoring { return }
    var token: Int32 = 0
    let status = notify_register_dispatch(Self.lockNotification, &token, DispatchQueue.main) { _ in
      UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: Self.lockKey)
    }
    // 0 == NOTIFY_STATUS_OK (compared as a literal: the macro and the return
    // value import into Swift with different integer types).
    if status == 0 {
      lockToken = token
      monitoring = true
    }
  }

  private func stopMonitoring() {
    if !monitoring { return }
    notify_cancel(lockToken)
    monitoring = false
  }

  // Main queue only (see runOnQueue above / OnDestroy).
  private func beginBackgroundTask() {
    if backgroundTask != .invalid { return }
    backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "AnchorStrictGuard") { [weak self] in
      // Time's up: iOS suspends the app next. The check then happens on return
      // or at the next launch instead.
      self?.endBackgroundTask()
    }
  }

  private func endBackgroundTask() {
    if backgroundTask == .invalid { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }
}
