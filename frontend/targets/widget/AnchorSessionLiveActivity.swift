import ActivityKit
import SwiftUI
import WidgetKit

// The Live Activity in the "Inked glass" look. Boards: LockScreen, LockBreak, IslandOpen, HomeScreen, LiveStates.
// iOS moves only two things here by itself: Text(timerInterval:) and a linear ProgressView(timerInterval:).
// The water is that progress bar, made tall and cut to the shape of the waves. Everything else stands still.

private func rgb(_ hex: UInt32, _ alpha: Double = 1) -> Color {
  Color(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
}

private struct Look {
  let night: Bool
  let ink, muted, line, pale, deep, solid: Color
  let top, bottom, glowA, glowB: Color

  static let day = Look(
    night: false, ink: rgb(0x1C2030), muted: rgb(0x434A5E), line: rgb(0x1C2030),
    pale: rgb(0x5A92F5, 0.2), deep: rgb(0x5A92F5, 0.55), solid: rgb(0xFFFFFF, 0.72),
    top: rgb(0xE2EBFE), bottom: rgb(0xE8E6FC), glowA: rgb(0xCBBDF7), glowB: rgb(0xA9C7FC)
  )
  static let night = Look(
    night: true, ink: rgb(0xEDF0F7), muted: rgb(0xC6CDDC), line: rgb(0xBCC7DC),
    pale: rgb(0x6E8ECC, 0.24), deep: rgb(0x5678B8, 0.9), solid: rgb(0xD6E0F2, 0.12),
    top: rgb(0x263049), bottom: rgb(0x1E2639), glowA: rgb(0x415176), glowB: rgb(0x3A3B5E)
  )

  /// Pictures come in two versions: "EmblemDay", "EmblemNight"…
  func picture(_ name: String) -> Image { Image(name + (night ? "Night" : "Day")) }
}

/// Rubik, added to this target (Info.plist → UIAppFonts). Tabular digits, so the time doesn't jump.
private enum Rubik {
  static func light(_ size: CGFloat) -> Font { .custom("Rubik-Light", fixedSize: size).monospacedDigit() }
  static func regular(_ size: CGFloat) -> Font { .custom("Rubik-Regular", fixedSize: size).monospacedDigit() }
  static func medium(_ size: CGFloat) -> Font { .custom("Rubik-Medium", fixedSize: size).monospacedDigit() }
}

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
  let attributes: AnchorSessionAttributes
  let isStale: Bool

  init(_ context: ActivityViewContext<AnchorSessionAttributes>) {
    raw = context.state
    attributes = context.attributes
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
  var isPaused: Bool { raw.paused && !isComplete }
  var isBreak: Bool { raw.phase == "break" }
  /// Complete or needs the app: there is no time to show, the octopus is there instead.
  var isOver: Bool { isComplete || needsApp }

  // ── Words ──
  var title: String {
    if isComplete { return "Session complete" }
    if needsApp { return isBreak ? "Your break is over" : "Time for a break" }
    return attributes.sessionName
  }

  var line: String {
    if isComplete { return "Open Anchor to see your results." }
    if needsApp { return "Open Anchor to keep going." }
    if raw.paused { return "Paused" }
    if isBreak { return "Break" }
    return attributes.isPomo ? "Focus, round \(raw.round) of \(attributes.maxRounds)" : "Focus"
  }

  var short: String {
    if isComplete { return "Session complete" }
    if needsApp { return isBreak ? "Break is over" : "Time for a break" }
    if raw.paused { return "Paused" }
    if isBreak { return "Break" }
    return attributes.isPomo ? "Focus, \(raw.round) of \(attributes.maxRounds)" : "Focus"
  }

  /// The words in the water.
  var foot: String {
    if isOver { return attributes.sessionName }
    if raw.paused { return "Tap to go back to your session" }
    let at = raw.endDate.formatted(date: .omitted, time: .shortened)
    if raw.endsSession { return "Ends at \(at)" }
    return isBreak ? "Back to focus at \(at)" : "Break at \(at)"
  }

  // ── Time ──
  /// The whole phase. It starts where the phase started, so the water carries on after a pause.
  var phaseRange: ClosedRange<Date> {
    let start = raw.endDate.addingTimeInterval(-Double(max(1, raw.totalSecs)))
    return start...max(raw.endDate, start.addingTimeInterval(1))
  }

  /// For the ticking time: must be valid even if the deadline passed when the update lands.
  var timerRange: ClosedRange<Date> {
    let now = Date()
    return min(now, raw.endDate)...max(raw.endDate, now)
  }

  /// How much of the phase is behind us while the time stands still.
  var frozenPart: Double {
    if isOver { return 1 }
    return min(1, max(0, 1 - Double(raw.remainingSecs) / Double(max(1, raw.totalSecs))))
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

// ─── The water ────────────────────────────────────────────────────────────────

/// Waves 44 pt long (up 3.5, down 3.5) along the top; closed at the bottom when `closed`.
private struct Waves: Shape {
  var closed = true
  func path(in rect: CGRect) -> Path {
    var p = Path()
    let y: CGFloat = 7
    var x: CGFloat = -10
    var up = true
    p.move(to: CGPoint(x: x, y: y))
    while x < rect.maxX + 22 {
      p.addQuadCurve(to: CGPoint(x: x + 22, y: y), control: CGPoint(x: x + 11, y: up ? y - 7 : y + 7))
      x += 22
      up.toggle()
    }
    if closed {
      p.addLine(to: CGPoint(x: x, y: rect.maxY + 4))
      p.addLine(to: CGPoint(x: -10, y: rect.maxY + 4))
      p.closeSubpath()
    }
    return p
  }
}

/// iOS's own progress bar, stretched to `height`. It is the only bar that moves without the app.
private struct RunningBar: View {
  let state: Shown
  let color: Color
  let height: CGFloat

  var body: some View {
    GeometryReader { box in
      if state.isFrozen {
        color.frame(width: box.size.width * state.frozenPart)
      } else {
        ProgressView(timerInterval: state.phaseRange, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
          .progressViewStyle(.linear)
          .labelsHidden()
          .tint(color)
          // The system bar is about 4 pt high with round ends: stretch it well past the water, and let the
          // mask cut it. The ends stay outside the card.
          .scaleEffect(x: 1, y: height / 2, anchor: .center)
          .frame(width: box.size.width + 8, height: height)
          .offset(x: -4)
      }
    }
    .frame(height: height)
  }
}

private struct Sea: View {
  let state: Shown
  let look: Look
  var line: Color

  var body: some View {
    ZStack(alignment: .topLeading) {
      Waves().fill(look.pale)
      RunningBar(state: state, color: look.deep, height: 44).mask(Waves())
      Waves(closed: false).stroke(line, lineWidth: 1.1)
    }
    .frame(height: 44)
    .clipped()
  }
}

/// One circle for each Pomodoro round: full, half full now, dashed later.
private struct RoundDrops: View {
  let state: Shown
  let look: Look

  var body: some View {
    HStack(spacing: 5) {
      ForEach(1...max(1, state.attributes.maxRounds), id: \.self) { i in
        let now = state.round
        ZStack {
          if i < now {
            Circle().fill(look.deep)
          } else if i == now {
            Circle().fill(look.solid)
            Circle().fill(look.night ? rgb(0x789BDC, 0.95) : rgb(0x5A92F5, 0.7)).mask(alignment: .bottom) { Rectangle().frame(height: 6.5) }
          }
          Circle().strokeBorder(look.line, style: StrokeStyle(lineWidth: 1, dash: i <= now ? [] : [2.5, 2.5]))
        }
        .frame(width: 13, height: 13)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Round \(state.round) of \(state.attributes.maxRounds)")
  }
}

/// The picture at the left: the timer mark, the boat in a break, the octopus when it's over.
private struct Mark: View {
  let state: Shown
  let look: Look
  let size: CGFloat

  var body: some View {
    let name = state.isComplete ? "OctoHappy" : state.needsApp ? "OctoReady" : state.isBreak ? "Boat" : "Emblem"
    look.picture(name)
      .resizable()
      .scaledToFit()
      .frame(width: size, height: size)
      .opacity(state.isPaused && !state.isBreak ? 0.55 : 1)
      .accessibilityHidden(true)
  }
}

// ─── Lock Screen card ─────────────────────────────────────────────────────────

private struct LockScreenCard: View {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.isLuminanceReduced) private var dimmed
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    let state = Shown(context)
    // Settings → Appearance, else the phone's setting.
    let night = state.appearance.map { $0 == "dark" } ?? (scheme == .dark)
    let look = night || dimmed ? Look.night : Look.day
    ZStack(alignment: .top) {
      if dimmed { Color.black } else { background(look) }
      if look.night && !dimmed {
        Image("StarsNight").resizable().scaledToFill().frame(height: 93).frame(maxWidth: .infinity).clipped().accessibilityHidden(true)
      }

      Sea(state: state, look: look, line: dimmed ? rgb(0xBCC7DC, 0.4) : look.line)
        .frame(maxHeight: .infinity, alignment: .bottom)

      HStack(spacing: 12) {
        Group {
          if state.isBreak && !state.isOver {
            // The boat sits on the wave line, not on the row.
            Mark(state: state, look: look, size: 74).offset(y: 33)
          } else {
            Mark(state: state, look: look, size: state.isOver ? 66 : 62)
          }
        }
        .frame(width: 60, height: 66)
        VStack(alignment: .leading, spacing: 0) {
          Text(state.title).font(Rubik.medium(17)).foregroundStyle(look.ink).lineLimit(1).minimumScaleFactor(0.8)
          HStack(spacing: 5) {
            if state.isPaused { Image(systemName: "pause.fill").font(.system(size: 9)) }
            Text(state.line).font(Rubik.regular(13)).lineLimit(1).minimumScaleFactor(0.8)
          }
          .foregroundStyle(look.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        if !state.isOver {
          CountdownText(state: state)
            .font(Rubik.light(44))
            .kerning(-1.3)
            .foregroundStyle(state.isPaused ? look.muted : look.ink)
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(width: 128, alignment: .trailing)
        }
      }
      .frame(height: 66)
      .padding(.leading, 14)
      .padding(.trailing, 16)
      .padding(.top, 13)

      HStack {
        Text(state.foot).font(Rubik.regular(13)).foregroundStyle(look.ink).lineLimit(1)
        Spacer(minLength: 8)
        if state.attributes.isPomo && !state.isOver && !state.isPaused { RoundDrops(state: state, look: look) }
      }
      .padding(.horizontal, 16)
      .padding(.bottom, 9)
      .frame(maxHeight: .infinity, alignment: .bottom)
    }
    .frame(height: 138)
    .activityBackgroundTint(dimmed ? .black : look.top)
    .activitySystemActionForegroundColor(look.ink)
    .widgetURL(openSessionURL)
  }

  /// The app's own background: violet light top right, blue light left.
  private func background(_ look: Look) -> some View {
    ZStack {
      LinearGradient(colors: [look.top, look.bottom], startPoint: .top, endPoint: .bottom)
      RadialGradient(colors: [look.glowB, look.glowB.opacity(0)], center: UnitPoint(x: -0.06, y: look.night ? 0.88 : 0.46), startRadius: 0, endRadius: 418)
      RadialGradient(colors: [look.glowA, look.glowA.opacity(0)], center: UnitPoint(x: 1.04, y: -0.02), startRadius: 0, endRadius: 372)
    }
  }
}

// ─── Apple Watch Smart Stack (iOS 18 / watchOS 11, `.small` family) ───────────
// Mirrored from the iPhone — there is no watch app. Read-only on purpose: no
// buttons or App Intents, so a session can't be ended without the app's NFC gate.

private struct WatchSmallView: View {
  let context: ActivityViewContext<AnchorSessionAttributes>

  var body: some View {
    let state = Shown(context)
    let look = Look.night
    HStack(spacing: 9) {
      Mark(state: state, look: look, size: state.isOver ? 46 : 42).frame(width: 44)
      VStack(alignment: .leading, spacing: 0) {
        Text(state.short)
          .font(state.isOver ? Rubik.medium(13) : Rubik.regular(13))
          .foregroundStyle(state.isOver ? look.ink : look.muted)
          .lineLimit(state.isOver ? 2 : 1)
          .minimumScaleFactor(0.8)
        if !state.isOver {
          CountdownText(state: state).font(Rubik.regular(27)).foregroundStyle(look.ink).lineLimit(1).minimumScaleFactor(0.6)
        }
      }
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 10)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .activityBackgroundTint(rgb(0x1E2639))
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

// ─── Dynamic Island ───────────────────────────────────────────────────────────
// Always black, so always the night colours and pictures.

/// The small mark: the timer, the boat, a pause sign, or a blue circle when the app is wanted.
private struct SmallMark: View {
  let state: Shown
  let size: CGFloat

  var body: some View {
    if state.isOver {
      ZStack {
        Circle().fill(rgb(0x6E8ECC))
        Image(systemName: state.isComplete ? "checkmark" : "arrow.up").font(.system(size: size * 0.5, weight: .bold)).foregroundStyle(rgb(0x0B0F1A))
      }
      .frame(width: size, height: size)
    } else if state.isPaused {
      ZStack {
        Circle().strokeBorder(Look.night.line, lineWidth: 1.5)
        Image(systemName: "pause.fill").font(.system(size: size * 0.42)).foregroundStyle(Look.night.ink)
      }
      .frame(width: size, height: size)
    } else {
      Mark(state: state, look: .night, size: state.isBreak ? size + 4 : size)
    }
  }
}

struct AnchorSessionLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AnchorSessionAttributes.self) { context in
      ActivityContentView(context: context)
    } dynamicIsland: { context in
      let state = Shown(context)
      let look = Look.night
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading, priority: 1) {
          HStack(spacing: 12) {
            Mark(state: state, look: look, size: state.isOver ? 62 : state.isBreak ? 54 : 52).frame(width: 56)
            VStack(alignment: .leading, spacing: 0) {
              Text(state.title).font(Rubik.medium(16)).foregroundStyle(look.ink).lineLimit(1).minimumScaleFactor(0.8)
              Text(state.line).font(Rubik.regular(13)).foregroundStyle(look.muted).lineLimit(1).minimumScaleFactor(0.8)
            }
          }
          .frame(height: 60)
          .dynamicIsland(verticalPlacement: .belowIfTooWide)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if !state.isOver {
            CountdownText(state: state)
              .font(Rubik.light(38))
              .kerning(-1.1)
              .foregroundStyle(look.ink)
              .multilineTextAlignment(.trailing)
              .lineLimit(1)
              .minimumScaleFactor(0.7)
              .frame(width: 112, height: 60, alignment: .trailing)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if !state.isOver {
            RunningBar(state: state, color: rgb(0x6E8ECC), height: 14)
              .background(rgb(0x6E8ECC, 0.2))
              .clipShape(Capsule())
              .overlay(Capsule().strokeBorder(look.line, lineWidth: 1))
              .padding(.horizontal, 4)
              .padding(.bottom, 4)
          }
        }
      } compactLeading: {
        SmallMark(state: state, size: 24)
      } compactTrailing: {
        Group {
          if state.isComplete { Text("Done") } else if state.needsApp { Text("Open") } else { CountdownText(state: state) }
        }
        .font(Rubik.medium(15))
        .foregroundStyle(look.ink)
        .frame(maxWidth: 48)
        .multilineTextAlignment(.trailing)
      } minimal: {
        SmallMark(state: state, size: 23)
      }
      .keylineTint(look.line)
      .widgetURL(openSessionURL)
    }
    .watchSmartStackIfAvailable()
  }
}
