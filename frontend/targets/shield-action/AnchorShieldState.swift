import FamilyControls
import Foundation
import ManagedSettings

// Hard lock and blocked-app attempts, shared by the app and its Screen Time
// extensions through the App Group. Rules: docs/focus-modes.md ("Hard").
//
// ⚠️ This file exists four times and must stay identical:
//   modules/anchor-screen-time/ios, targets/activity-monitor,
//   targets/shield-action, targets/shield-config
// (utils/shieldState.test.ts checks it). Extensions can't import the app's pod.

/** A break during which the apps are unlocked. */
struct OpenBreak: Codable {
  var from: Date
  var until: Date
}

/** Apps stay blocked until `endsAt`, whatever happens to the app. */
@available(iOS 16.0, *)
struct HardLock: Codable {
  var sessionKey: String
  var endsAt: Date
  /** Breaks that unlock apps, the current one and any already known (Pomodoro). */
  var breaks: [OpenBreak]
  /** What was selected at the start, so editing the selection can't weaken the lock. */
  var selection: FamilyActivitySelection

  // iOS may call an extension a moment early.
  private static let tolerance: TimeInterval = 5

  func isOver(at now: Date = Date()) -> Bool {
    now >= endsAt.addingTimeInterval(-Self.tolerance)
  }

  func isOpen(at now: Date = Date()) -> Bool {
    breaks.contains {
      now >= $0.from.addingTimeInterval(-Self.tolerance) && now < $0.until.addingTimeInterval(-Self.tolerance)
    }
  }
}

/**
 What a tap was on: one of these, or none if unknown. iOS gives only opaque
 tokens, never a name. They stay on the phone (docs/gamification.md §2).
 */
@available(iOS 16.0, *)
struct AttemptTarget: Codable {
  var application: ApplicationToken?
  var category: ActivityCategoryToken?
  var webDomain: WebDomainToken?
}

@available(iOS 16.0, *)
extension AttemptTarget {
  /** The same target always gives the same text, so the app can group by it. "" = unknown. */
  var encoded: String {
    guard application != nil || category != nil || webDomain != nil else { return "" }
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    return (try? encoder.encode(self))?.base64EncodedString() ?? ""
  }

  init?(encoded: String) {
    guard let data = Data(base64Encoded: encoded),
          let target = try? JSONDecoder().decode(AttemptTarget.self, from: data) else { return nil }
    self = target
  }
}

/** Taps on the shield's button during one session. */
@available(iOS 16.0, *)
struct AttemptLog: Codable {
  var sessionKey: String
  /** Attempts that end the session with a strike (Hard); nil = only counted. */
  var maxAttempts: Int?
  var times: [Date]
  /** What each tap was on, in the order of `times`. nil in a log from an older build. */
  var targets: [AttemptTarget]? = nil

  var limitReached: Bool {
    guard let maxAttempts = maxAttempts else { return false }
    return times.count >= maxAttempts
  }
}

@available(iOS 16.0, *)
enum AnchorShieldState {
  static let appGroup = "group.dev.gradproject.anchor"

  private static let lockKey = "anchor.hard.lock"
  private static let attemptsKey = "anchor.shield.attempts"
  private static let appearanceKey = "anchor.shield.appearance"
  /** Two taps this close together are one attempt. */
  private static let doubleTap: TimeInterval = 1.5

  // Hard has its own store, so clearing the normal shield never lifts it.
  private static var hardStore: ManagedSettingsStore {
    ManagedSettingsStore(named: ManagedSettingsStore.Name("anchor.hard.shield"))
  }

  // MARK: Hard lock

  static func loadLock() -> HardLock? { load(HardLock.self, lockKey) }
  static func saveLock(_ lock: HardLock?) { save(lock, lockKey) }

  /**
   Makes the Hard shield match the saved lock. Safe to call at any time and any
   number of times: iOS delivers schedule callbacks late, twice, or because a
   schedule was replaced, so they all just call this.
   */
  static func reconcile(at now: Date = Date()) {
    guard let lock = loadLock() else {
      clear(hardStore)
      return
    }
    if lock.isOver(at: now) {
      saveLock(nil)
      clear(hardStore)
    } else if lock.isOpen(at: now) {
      clear(hardStore)
    } else {
      apply(lock.selection, to: hardStore)
    }
  }

  // MARK: Attempts

  static func loadAttempts() -> AttemptLog? { load(AttemptLog.self, attemptsKey) }
  static func saveAttempts(_ log: AttemptLog?) { save(log, attemptsKey) }

  static func recordAttempt(on target: AttemptTarget = AttemptTarget(), at now: Date = Date()) {
    guard var log = loadAttempts(), !log.limitReached else { return }
    // A shield left on screen while a break has the apps unlocked, or after the end.
    if let lock = loadLock(), lock.isOpen(at: now) || lock.isOver(at: now) { return }
    if let last = log.times.last, abs(now.timeIntervalSince(last)) < doubleTap { return }
    log.targets = (log.targets ?? log.times.map { _ in AttemptTarget() }) + [target]
    log.times.append(now)
    saveAttempts(log)
  }

  // MARK: Appearance

  /** Settings → Appearance: "light" or "dark", nil = same as the phone. */
  static func loadAppearance() -> String? { defaults?.string(forKey: appearanceKey) }
  static func saveAppearance(_ look: String?) { defaults?.set(look, forKey: appearanceKey) }

  // MARK: Helpers

  static func apply(_ selection: FamilyActivitySelection, to store: ManagedSettingsStore) {
    store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
    store.shield.applicationCategories = selection.categoryTokens.isEmpty
      ? nil
      : .specific(selection.categoryTokens, except: [])
    store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
  }

  static func clear(_ store: ManagedSettingsStore) {
    store.shield.applications = nil
    store.shield.applicationCategories = nil
    store.shield.webDomains = nil
  }

  private static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }

  private static func load<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
    guard let data = defaults?.data(forKey: key) else { return nil }
    return try? PropertyListDecoder().decode(type, from: data)
  }

  private static func save<T: Encodable>(_ value: T?, _ key: String) {
    if let value = value, let data = try? PropertyListEncoder().encode(value) {
      defaults?.set(data, forKey: key)
    } else {
      defaults?.removeObject(forKey: key)
    }
  }
}
