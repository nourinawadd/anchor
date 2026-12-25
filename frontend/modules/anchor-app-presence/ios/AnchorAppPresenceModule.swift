import ExpoModulesCore
import LocalAuthentication
import UIKit
import notify

// Strict focus mode (docs/focus-modes.md) needs to tell "locked the phone"
// apart from "switched to another app". Both send the app to the background,
// and iOS has no documented API that says which happened.
//
// This module only records facts. The decision (stayed / locked / left /
// unknown) is made in JS by utils/presence.ts, so it can be unit tested.
//
// Facts, all kept in UserDefaults so a fresh process can still read them
// after the app was killed (App.reconcileOrphans, utils/presenceRecorder.ts):
//
// - Lock (fast signal): SpringBoard's "lock complete" Darwin notification. It
//   fires as the screen locks. It is not a documented Apple API, so App Store
//   review may ask about it.
// - Lock (public signal): protectedDataWillBecomeUnavailable. Documented, but
//   it only fires with a passcode set, and about 10 s after the lock.
// - Background / foreground times, from UIApplication's notifications.
// - Coverage: while monitoring, the app asks for a short background task
//   (about 30 s) and ticks once a second. "Observed until" is the last tick.
//   iOS suspends the app when the task runs out, and a Darwin notification
//   that arrives while the app is suspended is only delivered when it wakes,
//   so its time is late. The tick gap tells us that happened: such a lock is
//   stored with the earliest moment it can have happened (the last tick), and
//   "observed until" stops at the first gap.
// - Whether a passcode is set (LocalAuthentication), because both lock
//   signals may depend on it.
// - Closed by the user: UIApplication.willTerminateNotification. iOS sends it
//   when a running app is swiped away in the app switcher (Anchor is running
//   while its background task lasts), but not when iOS kills a paused app or
//   the app crashes.
//
// beginBackgroundTask / endBackgroundTask are also exposed for the Strict
// guard in ActiveSessionScreen, which needs JS to keep running for its 10 s
// timer.
public class AnchorAppPresenceModule: Module {
  private enum Key {
    static let lockAt         = "anchor.lastLockAtMs"
    static let lockEarliestAt = "anchor.presence.lockEarliestAtMs"
    static let dataLockAt     = "anchor.presence.dataLockAtMs"
    static let backgroundAt   = "anchor.presence.backgroundAtMs"
    static let foregroundAt   = "anchor.presence.foregroundAtMs"
    static let observedUntil  = "anchor.presence.observedUntilMs"
    static let terminatedAt   = "anchor.presence.terminatedAtMs"
  }
  private static let lockNotification = "com.apple.springboard.lockcomplete"
  /// A tick later than this after the previous one means the app was suspended in between.
  private static let tickGapMs: Double = 2_500

  private var lockToken: Int32 = 0
  private var lockRegistered = false
  private var monitorCount = 0          // startMonitoring / stopMonitoring pairs (session + test recorder)
  private var observers: [NSObjectProtocol] = []
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
  private var ticker: DispatchSourceTimer?
  private var lastTickMs: Double = 0
  private var coverageBroken = false    // this background period had a suspension
  private var inBackground = false

  public func definition() -> ModuleDefinition {
    Name("AnchorAppPresence")

    Function("startMonitoring") {
      DispatchQueue.main.async { self.startMonitoring() }
    }

    Function("stopMonitoring") {
      DispatchQueue.main.async { self.stopMonitoring() }
    }

    // Milliseconds since 1970 of the last lock seen, or 0 if none.
    Function("lastLockAtMs") { () -> Double in
      UserDefaults.standard.double(forKey: Key.lockAt)
    }

    // Everything utils/presence.ts needs to classify an absence. Times are ms
    // since 1970, 0 = never.
    Function("getFacts") { () -> [String: Any] in
      let d = UserDefaults.standard
      return [
        "monitoring":       self.monitorCount > 0,
        "lockSignal":       self.lockRegistered,
        "passcode":         Self.passcodeState(),
        "lockAtMs":         d.double(forKey: Key.lockAt),
        "lockEarliestAtMs": d.double(forKey: Key.lockEarliestAt),
        "dataLockAtMs":     d.double(forKey: Key.dataLockAt),
        "backgroundAtMs":   d.double(forKey: Key.backgroundAt),
        "foregroundAtMs":   d.double(forKey: Key.foregroundAt),
        "observedUntilMs":  d.double(forKey: Key.observedUntil),
        "terminatedAtMs":   d.double(forKey: Key.terminatedAt),
      ]
    }

    AsyncFunction("beginBackgroundTask") {
      self.beginBackgroundTask()
    }.runOnQueue(.main)

    AsyncFunction("endBackgroundTask") {
      self.endBackgroundTask()
    }.runOnQueue(.main)

    OnDestroy {
      DispatchQueue.main.async {
        self.monitorCount = 1
        self.stopMonitoring()
        self.endBackgroundTask()
      }
    }
  }

  private static func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }

  /// 1 = a passcode is set, 0 = none, -1 = iOS won't say.
  private static func passcodeState() -> Int {
    var error: NSError?
    if LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) { return 1 }
    if let e = error, e.code == LAError.passcodeNotSet.rawValue { return 0 }
    return -1
  }

  // MARK: Monitoring (main queue only)

  private func startMonitoring() {
    monitorCount += 1
    if monitorCount > 1 { return }

    var token: Int32 = 0
    let status = notify_register_dispatch(Self.lockNotification, &token, DispatchQueue.main) { [weak self] _ in
      self?.recordLock()
    }
    // 0 == NOTIFY_STATUS_OK (compared as a literal: the macro and the return
    // value import into Swift with different integer types).
    if status == 0 {
      lockToken = token
      lockRegistered = true
    }

    let nc = NotificationCenter.default
    observers = [
      nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
        self?.didEnterBackground()
      },
      nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
        self?.willEnterForeground()
      },
      nc.addObserver(forName: UIApplication.protectedDataWillBecomeUnavailableNotification, object: nil, queue: .main) { _ in
        UserDefaults.standard.set(Self.nowMs(), forKey: Key.dataLockAt)
      },
      nc.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: .main) { _ in
        UserDefaults.standard.set(Self.nowMs(), forKey: Key.terminatedAt)
        UserDefaults.standard.synchronize()   // the process ends right after this
      },
    ]
    inBackground = UIApplication.shared.applicationState == .background
  }

  private func stopMonitoring() {
    if monitorCount == 0 { return }
    monitorCount -= 1
    if monitorCount > 0 { return }
    if lockRegistered { notify_cancel(lockToken) }
    lockRegistered = false
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    stopTicker()
  }

  private func recordLock() {
    let now = Self.nowMs()
    let d = UserDefaults.standard
    // Delivered after a suspension: the lock happened somewhere between the
    // last tick and now, so keep both ends.
    let late = inBackground && lastTickMs > 0 && now - lastTickMs > Self.tickGapMs
    d.set(now, forKey: Key.lockAt)
    d.set(late ? lastTickMs : now, forKey: Key.lockEarliestAt)
  }

  private func didEnterBackground() {
    inBackground = true
    coverageBroken = false
    let now = Self.nowMs()
    UserDefaults.standard.set(now, forKey: Key.backgroundAt)
    UserDefaults.standard.set(now, forKey: Key.observedUntil)
    beginBackgroundTask()
    startTicker()
  }

  private func willEnterForeground() {
    inBackground = false
    stopTicker()
    UserDefaults.standard.set(Self.nowMs(), forKey: Key.foregroundAt)
    endBackgroundTask()
  }

  private func startTicker() {
    stopTicker()
    lastTickMs = Self.nowMs()
    let t = DispatchSource.makeTimerSource(queue: .main)
    t.schedule(deadline: .now() + 1, repeating: 1)
    t.setEventHandler { [weak self] in
      guard let self = self else { return }
      let now = Self.nowMs()
      // A gap means the app was suspended in between. Coverage is only
      // continuous up to the last tick before it, so observedUntil stops there
      // for the rest of this background period.
      if now - self.lastTickMs > Self.tickGapMs { self.coverageBroken = true }
      if !self.coverageBroken { UserDefaults.standard.set(now, forKey: Key.observedUntil) }
      self.lastTickMs = now
    }
    t.resume()
    ticker = t
  }

  private func stopTicker() {
    ticker?.cancel()
    ticker = nil
  }

  // MARK: Background task (main queue only)

  private func beginBackgroundTask() {
    if backgroundTask != .invalid { return }
    backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "AnchorPresence") { [weak self] in
      // Time's up: iOS suspends the app next. Coverage ends here.
      guard let self = self else { return }
      if self.inBackground && !self.coverageBroken {
        UserDefaults.standard.set(Self.nowMs(), forKey: Key.observedUntil)
      }
      self.coverageBroken = true
      self.stopTicker()
      self.endBackgroundTask()
    }
  }

  private func endBackgroundTask() {
    if backgroundTask == .invalid { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }
}
