import ActivityKit
import SwiftUI
import WidgetKit

// Brand palette (mirrors frontend/constants/theme.ts — Dust Grey retired)
private let anchorIndigo    = Color(red: 0x31 / 255, green: 0x38 / 255, blue: 0x52 / 255) // Twilight Indigo
private let anchorSlate     = Color(red: 0xC3 / 255, green: 0xCA / 255, blue: 0xD4 / 255) // Pale Slate
private let anchorPorcelain = Color(red: 0xF6 / 255, green: 0xF7 / 255, blue: 0xF1 / 255) // Porcelain

/// Tapping any surface (Lock Screen, Dynamic Island, Watch) opens this. It
/// carries no data — the app only navigates to the session already running.
/// Must match OPEN_SESSION_URL in frontend/utils/deepLink.ts.
private let openSessionURL = URL(string: "anchor://session")

/// What the widget shows: the app's ContentState plus whether it went stale.
/// The app sets staleDate = the phase deadline, so `isStale` while running
/// means the phase ran out while the app was suspended and couldn't update us.
/// Every stored field (round, paused, endDate, …) reads through to the state.
@dynamicMemberLookup
private struct Shown {
  let raw: AnchorSessionAttributes.ContentState
  let isStale: Bool

  init(_ context: ActivityViewContext<AnchorSessionAttributes>) {
    raw = context.state
    isStale = context.isStale
  }

  subscript<T>(dynamicMember keyPath: KeyPath<AnchorSessionAttributes.ContentState, T>) -> T {
    raw[keyPath: keyPath]
  }

  /// Running phase whose deadline passed with no update from the app.
  var ranOut: Bool { isStale && !raw.paused }

  // The pause button is disabled at 0 remaining, so paused+0 can only mean the
  // timer ran out — the app sends that as paused with remainingSecs = 0. A
  // session's last phase running out unattended is complete too.
  var isComplete: Bool {
    (raw.paused && raw.remainingSecs <= 0) || (ranOut && raw.endsSession)
  }

  /// A non-final phase (Pomodoro phase, Custom Break) ran out unattended: the
  /// next phase starts only when the app runs, so ask the user to open it.
  var needsApp: Bool { ranOut && !raw.endsSession }

  /// Show a fixed time instead of a ticking one.
  var isFrozen: Bool { raw.paused || ranOut }

  var isBreak: Bool { raw.phase == "break" }

  var label: String {
    if isComplete { return "Complete" }
    if needsApp { return "Open Anchor" }
    if raw.paused { return "Paused" }
    return isBreak ? "Break" : "Focus"
  }

  var symbolName: String {
    if isComplete { return "checkmark.circle.fill" }
    if needsApp { return "arrow.up.forward.app.fill" }
    if raw.paused { return "pause.circle.fill" }
    return isBreak ? "cup.and.saucer.fill" : "timer"
  }

  /// Range for Text(timerInterval:)/ProgressView(timerInterval:) — must be
  /// valid even if the deadline already passed when the update lands.
  var timerRange: ClosedRange<Date> {
    let now = Date()
    return min(now, raw.endDate)...max(raw.endDate, now)
  }

  var frozenText: String {
    let secs = ranOut ? 0 : max(0, raw.remainingSecs)
    return String(format: "%02d:%02d", secs / 60, secs % 60)
  }
}

/// Ticks natively via Text(timerInterval:) while running; frozen mm:ss while
/// paused, complete or run out. No pushes or JS wakeups needed.
private struct CountdownText: View {
  let state: Shown

  var body: some View {
    if state.isFrozen {
      Text(state.frozenText)
    } else {
      Text(timerInterval: state.timerRange, countsDown: true, showsHours: false)
    }
  }
}

/// Phase pill. `tint` is passed per-surface so it stays legible on both the
/// light Lock Screen card and the black Dynamic Island.
private struct PhaseBadge: View {
  let state: Shown
  var tint: Color

  var body: some View {
    HStack(spacing: 5) {
      Circle()
        .fill(tint)
        .frame(width: 7, height: 7)
      Text(state.label)
        .font(.caption.weight(.semibold))
        .foregroundStyle(tint)
    }
  }
}

/// Pomodoro round dots. `tint` marks done/active rounds, `dim` is for upcoming
/// rounds and the caption — both supplied per-surface for contrast.
private struct RoundDots: View {
  let attributes: AnchorSessionAttributes
  let state: Shown
  var tint: Color
  var dim: Color

  var body: some View {
    HStack(spacing: 5) {
      ForEach(0..<attributes.maxRounds, id: \.self) { i in
        let isActive = i == state.round - 1 && !state.isComplete
        Circle()
          .fill(
            i < state.round - 1 || state.isComplete
              ? tint
              : isActive ? tint : dim.opacity(0.4)
          )
          .frame(width: isActive ? 8 : 6, height: isActive ? 8 : 6)
      }
      Text("Round \(state.round)/\(attributes.maxRounds)")
        .font(.caption2)
        .foregroundStyle(dim)
        .padding(.leading, 2)
    }
  }
}

// ─── Lock Screen / banner card (indigo background, light time + anchor mark) ──

private struct LockScreenCard: View {
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    let state = Shown(context)
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .top) {
        VStack(alignment: .leading, spacing: 4) {
          HStack(spacing: 6) {
            Image("AnchorLogo")
              .renderingMode(.template)
              .resizable()
              .scaledToFit()
              .frame(width: 16, height: 16)
              .foregroundStyle(anchorPorcelain)
            Text(context.attributes.sessionName)
              .font(.headline)
              .foregroundStyle(anchorPorcelain)
              .lineLimit(1)
          }
          PhaseBadge(state: state, tint: anchorSlate)
        }
        Spacer()
        CountdownText(state: state)
          .font(.system(size: 34, weight: .bold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(anchorPorcelain)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 124)
      }

      if state.isComplete {
        Text("Great work — open Anchor to see your results.")
          .font(.caption)
          .foregroundStyle(anchorSlate)
      } else if state.needsApp {
        Text("Open Anchor to continue your session.")
          .font(.caption)
          .foregroundStyle(anchorSlate)
      } else if context.attributes.isPomo {
        RoundDots(attributes: context.attributes, state: state, tint: anchorPorcelain, dim: anchorSlate)
      } else if !state.isFrozen {
        ProgressView(timerInterval: state.timerRange, countsDown: false)
          .progressViewStyle(.linear)
          .tint(anchorSlate)
          .labelsHidden()
      }
    }
    .padding(16)
    .activityBackgroundTint(anchorIndigo)
    .activitySystemActionForegroundColor(anchorPorcelain)
    .widgetURL(openSessionURL)
  }
}

// ─── Apple Watch Smart Stack (iOS 18 / watchOS 11, `.small` family) ───────────
// Mirrored from the iPhone — there is no watch app. Read-only on purpose: no
// buttons or App Intents, so a session can't be ended without the app's NFC
// gate. Black watch background → Pale Slate / white text, as in the Island.

private struct WatchSmallView: View {
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    let state = Shown(context)
    VStack(alignment: .leading, spacing: 2) {
      HStack(spacing: 4) {
        Image("AnchorLogo")
          .renderingMode(.template)
          .resizable()
          .scaledToFit()
          .frame(width: 12, height: 12)
          .foregroundStyle(anchorSlate)
        Image(systemName: state.symbolName)
          .font(.caption2)
          .foregroundStyle(anchorSlate)
        Text(state.label)
          .font(.caption2.weight(.semibold))
          .foregroundStyle(anchorSlate)
          .lineLimit(1)
        Spacer(minLength: 0)
        if context.attributes.isPomo && !state.isComplete {
          Text("\(state.round)/\(context.attributes.maxRounds)")
            .font(.caption2)
            .monospacedDigit()
            .foregroundStyle(.white.opacity(0.6))
        }
      }

      if state.isComplete {
        Text("Session complete")
          .font(.system(size: 17, weight: .bold, design: .rounded))
          .foregroundStyle(.white)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      } else if state.needsApp {
        Text("Open Anchor")
          .font(.system(size: 17, weight: .bold, design: .rounded))
          .foregroundStyle(.white)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      } else {
        CountdownText(state: state)
          .font(.system(size: 28, weight: .bold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(.white)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
      }

      Text(context.attributes.sessionName)
        .font(.caption2)
        .foregroundStyle(anchorSlate)
        .lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .widgetURL(openSessionURL)
  }
}

/// Picks the layout for the surface: `.small` is the Watch Smart Stack (and
/// other small hosts), everything else the Lock Screen card. iOS 16.2–17 has
/// no activity families and always gets the Lock Screen card.
private struct ActivityContentView: View {
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    if #available(iOS 18.0, *) {
      FamilyAwareContent(context: context)
    } else {
      LockScreenCard(context: context)
    }
  }
}

@available(iOS 18.0, *)
private struct FamilyAwareContent: View {
  @Environment(\.activityFamily) private var family
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    switch family {
    case .small:
      WatchSmallView(context: context)
    default:
      LockScreenCard(context: context)
    }
  }
}

private extension WidgetConfiguration {
  /// Opt into the `.small` family (Watch Smart Stack) on iOS 18+. Older iOS
  /// versions keep the Lock Screen and Dynamic Island only. The widget target
  /// stays at 16.2; the differing return types under `if #available` are
  /// allowed for opaque results (SE-0360).
  func watchSmartStackIfAvailable() -> some WidgetConfiguration {
    if #available(iOS 18.0, *) {
      return self.supplementalActivityFamilies([.small])
    } else {
      return self
    }
  }
}

// ─── Widget configuration ─────────────────────────────────────────────────────
// Note: the Dynamic Island is rendered on the device's black hardware pill and
// its background can't be themed (an iOS limitation — unlike the Lock Screen
// card, there is no indigo fill) — so its text uses Pale Slate (the light brand
// tint) for legibility, with a lighter Pale Slate keyline for the brand glow.

struct AnchorSessionLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AnchorSessionAttributes.self) { context in
      ActivityContentView(context: context)
    } dynamicIsland: { context in
      let state = Shown(context)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          VStack(alignment: .leading, spacing: 4) {
            PhaseBadge(state: state, tint: anchorSlate)
            HStack(spacing: 5) {
              Image("AnchorLogo")
                .renderingMode(.template)
                .resizable()
                .scaledToFit()
                .frame(width: 13, height: 13)
                .foregroundStyle(anchorSlate)
              Text(context.attributes.sessionName)
                .font(.caption)
                .foregroundStyle(anchorSlate)
                .lineLimit(1)
            }
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          CountdownText(state: state)
            .font(.system(size: 28, weight: .bold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(.white)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 96)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          if state.isComplete {
            Text("Session complete 🎯")
              .font(.caption)
              .foregroundStyle(anchorSlate)
          } else if state.needsApp {
            Text("Open Anchor to continue")
              .font(.caption)
              .foregroundStyle(anchorSlate)
          } else if context.attributes.isPomo {
            RoundDots(attributes: context.attributes, state: state, tint: anchorSlate, dim: .white.opacity(0.6))
          } else if !state.isFrozen {
            ProgressView(timerInterval: state.timerRange, countsDown: false)
              .progressViewStyle(.linear)
              .tint(anchorSlate)
              .labelsHidden()
          }
        }
      } compactLeading: {
        Image(systemName: state.symbolName)
          .foregroundStyle(anchorSlate)
      } compactTrailing: {
        CountdownText(state: state)
          .monospacedDigit()
          .foregroundStyle(anchorSlate)
          .frame(maxWidth: 46)
          .multilineTextAlignment(.trailing)
      } minimal: {
        Image(systemName: state.symbolName)
          .foregroundStyle(anchorSlate)
      }
      .keylineTint(anchorSlate)
      .widgetURL(openSessionURL)
    }
    .watchSmartStackIfAvailable()
  }
}
