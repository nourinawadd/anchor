import ActivityKit
import ExpoModulesCore

// ⚠️ Must stay byte-for-byte identical to the copy in
// targets/widget/Attributes.swift — ActivityKit matches the app's activity to
// the widget extension's UI by the type name and the Codable shape of
// ContentState.
struct AnchorSessionAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// "focus" | "break"
    var phase: String
    var round: Int
    /// Wall-clock end of the current phase; drives the native countdown.
    var endDate: Date
    /// Paused (or finished) — render the frozen remainingSecs instead of ticking.
    var paused: Bool
    var remainingSecs: Int
    /// Length of the current phase. The water starts at endDate - totalSecs, so a pause doesn't empty it.
    var totalSecs: Int
    /// The current phase is the session's last (Countdown focus, or the
    /// break after the final Pomodoro round). Once it goes stale the widget shows Complete
    /// on its own; any other stale phase asks the user to open Anchor.
    var endsSession: Bool
    /// Settings → Appearance: "light" | "dark", nil = same as the phone.
    var appearance: String?
  }

  var sessionName: String
  var isPomo: Bool
  var maxRounds: Int
}

struct LiveActivityContent: Record {
  @Field var phase: String = "focus"
  @Field var round: Int = 1
  @Field var endDateMs: Double = 0
  @Field var paused: Bool = false
  @Field var remainingSecs: Int = 0
  @Field var totalSecs: Int = 0
  @Field var endsSession: Bool = false
}

struct LiveActivityStart: Record {
  @Field var sessionName: String = "Untitled"
  @Field var isPomo: Bool = false
  @Field var maxRounds: Int = 1
  @Field var phase: String = "focus"
  @Field var round: Int = 1
  @Field var endDateMs: Double = 0
  @Field var paused: Bool = false
  @Field var remainingSecs: Int = 0
  @Field var totalSecs: Int = 0
  @Field var endsSession: Bool = false
}

struct LiveActivityEnd: Record {
  /// The session completed: leave a "Session complete" card up for a while
  /// (Lock Screen, Dynamic Island, Watch Smart Stack) instead of removing it.
  @Field var completed: Bool = false
}

/// How long the "Session complete" card stays after a completed session.
private let completeLinger: TimeInterval = 15 * 60

private let appearanceKey = "anchor.liveActivity.appearance"

public class AnchorLiveActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AnchorLiveActivity")

    AsyncFunction("areActivitiesEnabled") { () -> Bool in
      if #available(iOS 16.2, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }

    AsyncFunction("startActivity") { (opts: LiveActivityStart, promise: Promise) in
      guard #available(iOS 16.2, *) else {
        promise.resolve(false)
        return
      }
      Task {
        // A killed process can leave a stale activity behind — clear them all
        // so the new session is the only one on the Lock Screen.
        for activity in Activity<AnchorSessionAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
          promise.resolve(false)
          return
        }
        let attributes = AnchorSessionAttributes(
          sessionName: opts.sessionName,
          isPomo: opts.isPomo,
          maxRounds: opts.maxRounds
        )
        let state = Self.contentState(
          phase: opts.phase, round: opts.round, endDateMs: opts.endDateMs,
          paused: opts.paused, remainingSecs: opts.remainingSecs,
          totalSecs: opts.totalSecs, endsSession: opts.endsSession
        )
        do {
          _ = try Activity.request(
            attributes: attributes,
            content: Self.content(state)
          )
          promise.resolve(true)
        } catch {
          promise.reject("ERR_LIVE_ACTIVITY_START", error.localizedDescription)
        }
      }
    }

    AsyncFunction("updateActivity") { (opts: LiveActivityContent, promise: Promise) in
      guard #available(iOS 16.2, *) else {
        promise.resolve(nil)
        return
      }
      Task {
        let state = Self.contentState(
          phase: opts.phase, round: opts.round, endDateMs: opts.endDateMs,
          paused: opts.paused, remainingSecs: opts.remainingSecs,
          totalSecs: opts.totalSecs, endsSession: opts.endsSession
        )
        for activity in Activity<AnchorSessionAttributes>.activities {
          await activity.update(Self.content(state))
        }
        promise.resolve(nil)
      }
    }

    // "light", "dark", or nil to follow the phone. Kept for the next updates,
    // and shown at once on a card that is already up.
    AsyncFunction("setAppearance") { (look: String?, promise: Promise) in
      UserDefaults.standard.set(look, forKey: appearanceKey)
      guard #available(iOS 16.2, *) else {
        promise.resolve(nil)
        return
      }
      Task {
        for activity in Activity<AnchorSessionAttributes>.activities
        where activity.activityState == .active || activity.activityState == .stale {
          var state = activity.content.state
          guard state.appearance != look else { continue }
          state.appearance = look
          await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
        }
        promise.resolve(nil)
      }
    }

    AsyncFunction("endActivity") { (opts: LiveActivityEnd, promise: Promise) in
      guard #available(iOS 16.2, *) else {
        promise.resolve(nil)
        return
      }
      Task {
        for activity in Activity<AnchorSessionAttributes>.activities {
          if opts.completed {
            // Freeze on the Complete state (paused at 0, last phase) and keep
            // it visible for a while, so the Watch shows "Session complete".
            var finalState = activity.content.state
            finalState.paused = true
            finalState.remainingSecs = 0
            finalState.endsSession = true
            finalState.endDate = Date()
            await activity.end(
              ActivityContent(state: finalState, staleDate: nil),
              dismissalPolicy: .after(Date().addingTimeInterval(completeLinger))
            )
          } else {
            await activity.end(nil, dismissalPolicy: .immediate)
          }
        }
        promise.resolve(nil)
      }
    }
  }

  /// Running content goes stale at the phase deadline, so the widget can flip
  /// to Complete / "Open Anchor" by itself while the app is suspended. Paused
  /// content never goes stale.
  @available(iOS 16.2, *)
  private static func content(
    _ state: AnchorSessionAttributes.ContentState
  ) -> ActivityContent<AnchorSessionAttributes.ContentState> {
    ActivityContent(state: state, staleDate: state.paused ? nil : state.endDate)
  }

  @available(iOS 16.2, *)
  private static func contentState(
    phase: String, round: Int, endDateMs: Double, paused: Bool, remainingSecs: Int,
    totalSecs: Int, endsSession: Bool
  ) -> AnchorSessionAttributes.ContentState {
    AnchorSessionAttributes.ContentState(
      phase: phase,
      round: round,
      endDate: Date(timeIntervalSince1970: endDateMs / 1000),
      paused: paused,
      remainingSecs: remainingSecs,
      totalSecs: totalSecs,
      endsSession: endsSession,
      appearance: UserDefaults.standard.string(forKey: appearanceKey)
    )
  }
}
