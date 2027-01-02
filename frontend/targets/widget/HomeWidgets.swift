import SwiftUI
import WidgetKit

// The Home Screen widgets. Board: WidgetSheet.

/// What a tap opens. The list must match ANCHOR_LINKS in utils/deepLink.ts.
enum AnchorLink {
  static let session = URL(string: "anchor://session")
  static let home = URL(string: "anchor://home")
  static let start = URL(string: "anchor://start")
  static let next = URL(string: "anchor://next")
  static let calendar = URL(string: "anchor://calendar")
  static let plan = URL(string: "anchor://plan")
  static let assistant = URL(string: "anchor://assistant")
}

// ─── Faces that more than one widget has ──────────────────────────────────────

/// The timer. It ticks by itself: no updates are needed.
private struct SessionFace: View {
  let look: WidgetLook
  let fit: Fit
  let session: WidgetData.Session
  let now: Date

  private var foot: String {
    if session.paused { return "Paused" }
    let at = session.end.formatted(date: .omitted, time: .shortened)
    if session.endsSession { return "Ends at \(at)" }
    return session.onBreak ? "Focus at \(at)" : "Break at \(at)"
  }

  private var left: String {
    let secs = max(0, session.leftSecs)
    return String(format: "%02d:%02d", secs / 60, secs % 60)
  }

  @ViewBuilder
  private var clock: some View {
    if session.paused {
      Text(left)
    } else {
      Text(timerInterval: min(now, session.end)...session.end, countsDown: true, showsHours: false)
    }
  }

  var body: some View {
    ZStack(alignment: .topLeading) {
      if look.night && !look.tinted {
        WidgetStars(fit: fit, at: [CGPoint(x: 130, y: 22), CGPoint(x: 144, y: 38), CGPoint(x: 118, y: 12)])
      }
      WidgetWater(look: look, fit: fit, height: 46)
      VStack(alignment: .leading, spacing: fit(4)) {
        Text(session.onBreak ? "Break" : session.name)
          .font(WidgetFont.medium(fit(13)))
          .line(fit(18))
          .privacySensitive()
        clock
          .font(WidgetFont.light(fit(42)))
          .kerning(fit(-0.8))
          .multilineTextAlignment(.leading)
          .line(fit(48))
      }
      .foregroundStyle(look.ink)
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.leading, fit(16))
      .padding(.trailing, fit(12))
      .padding(.top, fit(15))
      Text(foot)
        .font(WidgetFont.regular(fit(13)))
        .foregroundStyle(look.ink)
        .line(fit(18))
        .padding(.horizontal, fit(16))
        .padding(.bottom, fit(13))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
    .accessibilityElement(children: .combine)
  }
}

/// The time ran out and the app hasn't been opened since. The same words as the Live Activity.
private struct OverFace: View {
  let look: WidgetLook
  let fit: Fit
  let session: WidgetData.Session

  private var title: String {
    if session.endsSession { return "Session complete" }
    return session.onBreak ? "Your break is over" : "Time for a break"
  }

  var body: some View {
    ZStack(alignment: .topLeading) {
      look.picture(session.endsSession ? "OctoHappy" : "OctoReady")
        .sticker(fit(70))
        .padding(.leading, fit(10))
        .padding(.top, fit(12))
      WordsAtBottom(look: look, fit: fit, title: title, line: "Open Anchor", size: 15)
    }
    .accessibilityElement(children: .combine)
  }
}

private struct SignedOutFace: View {
  let look: WidgetLook
  let fit: Fit

  var body: some View {
    ZStack(alignment: .topLeading) {
      look.picture("Emblem")
        .sticker(fit(62))
        .padding(.leading, fit(14))
        .padding(.top, fit(14))
      WordsAtBottom(look: look, fit: fit, title: "Open Anchor", line: "to get started", size: 15)
    }
    .accessibilityElement(children: .combine)
  }
}

private struct WordsAtBottom: View {
  let look: WidgetLook
  let fit: Fit
  let title: String
  let line: String
  let size: CGFloat

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(title)
        .font(size > 20 ? WidgetFont.light(fit(size)) : WidgetFont.medium(fit(size)))
        .kerning(size > 20 ? fit(-0.56) : 0)
        .foregroundStyle(look.ink)
        .line(fit(size > 20 ? 33 : 20))
      Text(line)
        .font(WidgetFont.regular(fit(13)))
        .foregroundStyle(look.muted)
        .line(fit(17))
    }
    .padding(.horizontal, fit(16))
    .padding(.bottom, fit(13))
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
  }
}

// ─── Today's goal ─────────────────────────────────────────────────────────────

private struct GoalFace: View {
  let look: WidgetLook
  let fit: Fit
  let minutes: Int
  let goal: Int
  let part: Double

  private var full: Bool { part >= 1 }

  private var stars: [CGPoint] {
    full
      ? [CGPoint(x: 98, y: 14), CGPoint(x: 146, y: 12)]
      : [CGPoint(x: 100, y: 16), CGPoint(x: 134, y: 28), CGPoint(x: 146, y: 12), CGPoint(x: 112, y: 42)]
  }

  var body: some View {
    // The water and the boat rise with the minutes: 12 pt with none, 72 pt at the goal.
    let height = 12 + 60 * CGFloat(part)
    let label: String = (full ? "Goal reached. " : "") + "\(minutes) of \(goal) minutes today"
    ZStack(alignment: .topLeading) {
      if look.night && !look.tinted { WidgetStars(fit: fit, at: stars) }
      WidgetWater(look: look, fit: fit, height: height)
      look.picture("Boat")
        .sticker(fit(66))
        .padding(.trailing, fit(10))
        .padding(.bottom, fit(height - 9))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
      VStack(alignment: .leading, spacing: 0) {
        Text(String(minutes))
          .font(WidgetFont.light(fit(40)))
          .kerning(fit(-0.8))
          .foregroundStyle(look.ink)
          .line(fit(42))
        Text("of \(String(goal)) min")
          .font(WidgetFont.regular(fit(13)))
          .foregroundStyle(look.muted)
          .line(fit(17))
      }
      .padding(.leading, fit(16))
      .padding(.top, fit(12))
      if full {
        Text("Goal reached")
          .font(WidgetFont.medium(fit(13)))
          .foregroundStyle(look.ink)
          .line(fit(18))
          .padding(.leading, fit(16))
          .padding(.bottom, fit(13))
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
  }
}

private struct GoalView: View {
  @Environment(\.widgetFamily) private var family
  let entry: AnchorEntry

  private var timer: (session: WidgetData.Session, over: Bool)? { entry.data?.session(at: entry.date) }

  var body: some View {
    if family == .accessoryCircular {
      GoalCircle(entry: entry).widgetURL(timer == nil ? AnchorLink.home : AnchorLink.session)
    } else {
      WidgetCard { look, fit in
        if let data = entry.data {
          if let timer {
            if timer.over {
              OverFace(look: look, fit: fit, session: timer.session)
            } else {
              SessionFace(look: look, fit: fit, session: timer.session, now: entry.date)
            }
          } else {
            let minutes = data.minutes(on: entry.date)
            GoalFace(look: look, fit: fit, minutes: minutes, goal: data.goal, part: data.part(of: minutes))
          }
        } else {
          SignedOutFace(look: look, fit: fit)
        }
      }
      .widgetURL(timer == nil ? AnchorLink.home : AnchorLink.session)
    }
  }
}

struct GoalWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorGoal", provider: AnchorProvider()) { entry in
      GoalView(entry: entry)
    }
    .configurationDisplayName("Today's goal")
    .description("The water rises as you get closer. During a session it shows the time left.")
    .supportedFamilies([.systemSmall, .accessoryCircular])
    .contentMarginsDisabled()
  }
}

// ─── Streak ───────────────────────────────────────────────────────────────────

private struct StreakFace: View {
  let look: WidgetLook
  let fit: Fit
  let streak: StreakNow

  var body: some View {
    ZStack(alignment: .topLeading) {
      look.picture(streak.lit ? "Lantern" : "LanternOff")
        .sticker(fit(80))
        .padding(.leading, fit(6))
        .padding(.top, fit(8))
      if streak.freezes > 0 {
        VStack(spacing: 0) {
          look.picture("Iceberg").sticker(fit(34))
          Text("\(String(streak.freezes)) \(streak.freezes == 1 ? "freeze" : "freezes")")
            .font(WidgetFont.regular(fit(11)))
            .foregroundStyle(look.muted)
            .line(fit(14))
        }
        .padding(.trailing, fit(14))
        .padding(.top, fit(14))
        .frame(maxWidth: .infinity, alignment: .trailing)
      }
      WordsAtBottom(look: look, fit: fit, title: streak.text, line: streak.line, size: 28)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Streak: \(streak.text). \(streak.line)")
  }
}

private struct StreakView: View {
  @Environment(\.widgetFamily) private var family
  let entry: AnchorEntry

  var body: some View {
    if family == .accessoryCircular {
      StreakCircle(entry: entry).widgetURL(AnchorLink.home)
    } else {
      WidgetCard { look, fit in
        if let streak = entry.data?.streak(at: entry.date) {
          StreakFace(look: look, fit: fit, streak: streak)
        } else {
          SignedOutFace(look: look, fit: fit)
        }
      }
      .widgetURL(AnchorLink.home)
    }
  }
}

struct StreakWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorStreak", provider: AnchorProvider()) { entry in
      StreakView(entry: entry)
    }
    .configurationDisplayName("Streak")
    .description("Your streak and your freezes. The lantern is lit once today counts.")
    .supportedFamilies([.systemSmall, .accessoryCircular])
    .contentMarginsDisabled()
  }
}

// ─── Start a session ──────────────────────────────────────────────────────────

private struct StartFace: View {
  let look: WidgetLook
  let fit: Fit

  var body: some View {
    ZStack(alignment: .topLeading) {
      if look.night && !look.tinted {
        WidgetStars(fit: fit, at: [CGPoint(x: 140, y: 45), CGPoint(x: 111, y: 51), CGPoint(x: 126, y: 67), CGPoint(x: 11, y: 57)])
      }
      // The octopus first, then the water: its arms hang below the waves.
      look.picture("OctoFloat")
        .sticker(fit(108))
        .offset(x: fit(-2), y: fit(36))
      WidgetWater(look: look, fit: fit, height: 42)
      ZStack {
        Circle().fill(look.shadow).offset(x: fit(3), y: fit(3))
        Circle().fill(look.primary)
        Circle().strokeBorder(look.line, lineWidth: 1)
        LineIconView(name: .anchor, size: fit(29), weight: 1.8, color: look.onPrimary)
      }
      .frame(width: fit(54), height: fit(54))
      .padding(.trailing, fit(13))
      .padding(.bottom, fit(15))
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
      Text("Start a session")
        .font(WidgetFont.light(fit(18)))
        .kerning(fit(-0.36))
        .foregroundStyle(look.ink)
        .line(fit(23))
        .padding(.leading, fit(16))
        .padding(.top, fit(14))
    }
    .accessibilityElement(children: .combine)
  }
}

private struct StartView: View {
  let entry: AnchorEntry

  private var timer: (session: WidgetData.Session, over: Bool)? { entry.data?.session(at: entry.date) }

  var body: some View {
    WidgetCard { look, fit in
      if let timer {
        if timer.over {
          OverFace(look: look, fit: fit, session: timer.session)
        } else {
          SessionFace(look: look, fit: fit, session: timer.session, now: entry.date)
        }
      } else {
        StartFace(look: look, fit: fit)
      }
    }
    .widgetURL(timer == nil ? AnchorLink.start : AnchorLink.session)
  }
}

struct StartWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorStart", provider: AnchorProvider()) { entry in
      StartView(entry: entry)
    }
    .configurationDisplayName("Start a session")
    .description("Opens New session in Anchor. During a session it shows the time left.")
    .supportedFamilies([.systemSmall])
    .contentMarginsDisabled()
  }
}

// ─── Up next ──────────────────────────────────────────────────────────────────

private struct StartPill: View {
  let look: WidgetLook
  let fit: Fit

  var body: some View {
    HStack(spacing: fit(7)) {
      Image(systemName: "play.fill").font(.system(size: fit(9)))
      Text("Start").font(WidgetFont.medium(fit(13)))
    }
    .foregroundStyle(look.onSmall)
    .padding(.horizontal, fit(13))
    .frame(height: fit(32))
    .background(Capsule().fill(look.small))
    .overlay(Capsule().strokeBorder(look.line, lineWidth: 1))
  }
}

private struct UpNextRow: View {
  let look: WidgetLook
  let fit: Fit
  let row: UpRow

  var body: some View {
    HStack(spacing: fit(12)) {
      LineIconView(name: row.plan ? .clock : .calendar, size: fit(20), weight: 1.6, color: look.ink)
      VStack(alignment: .leading, spacing: 0) {
        Text(row.title)
          .font(WidgetFont.regular(fit(15)))
          .foregroundStyle(look.ink)
          .lineLimit(1)
          .frame(height: fit(19))
          .privacySensitive()
        Text(row.detail)
          .font(WidgetFont.regular(fit(12)))
          .foregroundStyle(look.muted)
          .line(fit(16))
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if row.canStart, let next = AnchorLink.next {
        Link(destination: next) { StartPill(look: look, fit: fit) }
          .accessibilityLabel("Start \(row.title)")
      } else if let when = row.when {
        Text(when)
          .font(WidgetFont.regular(fit(12)))
          .foregroundStyle(look.muted)
          .line(fit(16))
      }
    }
    .padding(.leading, fit(16))
    .padding(.trailing, fit(14))
    .frame(height: fit(52))
    .overlay(alignment: .top) {
      if row.id > 0 { Rectangle().fill(look.hair).frame(height: 1) }
    }
  }
}

private struct UpNextView: View {
  let entry: AnchorEntry

  var body: some View {
    let rows = entry.data?.rows(at: entry.date) ?? []
    WidgetCard { look, fit in
      if entry.data == nil {
        SignedOutFace(look: look, fit: fit)
      } else if rows.isEmpty {
        HStack(spacing: fit(18)) {
          look.picture("Bottle").sticker(fit(92))
          VStack(alignment: .leading, spacing: fit(2)) {
            Text("Nothing scheduled today.")
              .font(WidgetFont.regular(fit(15)))
              .foregroundStyle(look.ink)
              .line(fit(20))
            Text("Tap to plan your day")
              .font(WidgetFont.regular(fit(13)))
              .foregroundStyle(look.muted)
              .line(fit(18))
          }
        }
        .padding(.horizontal, fit(24))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
      } else {
        VStack(spacing: 0) {
          ForEach(rows) { row in UpNextRow(look: look, fit: fit, row: row) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: rows.count > 2 ? .top : .center)
      }
    }
    .widgetURL(entry.data == nil ? AnchorLink.home : rows.isEmpty ? AnchorLink.plan : AnchorLink.calendar)
  }
}

struct UpNextWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorUpNext", provider: AnchorProvider()) { entry in
      UpNextView(entry: entry)
    }
    .configurationDisplayName("Up next")
    .description("What is left of today, and your next deadline.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}

// ─── Your week ────────────────────────────────────────────────────────────────

/// A day as a drop: full, part full, or dashed when nothing was done.
private struct WidgetDrop: View {
  let look: WidgetLook
  let fit: Fit
  let day: WeekDay

  var body: some View {
    let begun = day.part > 0
    ZStack {
      Circle().fill(look.cup)
      if day.part >= 1 {
        Circle().fill(look.water)
      } else if begun {
        Swell(start: -3, top: 34 * CGFloat(1 - day.part), k: fit.k, half: 9, rise: 3.75)
          .fill(look.water)
          .clipShape(Circle())
      }
      Circle()
        .strokeBorder(look.line, style: StrokeStyle(lineWidth: 1, dash: begun ? [] : [fit(2.3), fit(3)]))
        .opacity(begun ? 1 : 0.6)
      Text(day.number)
        .font(day.today ? WidgetFont.medium(fit(12)) : WidgetFont.regular(fit(12)))
        .foregroundStyle(look.ink)
    }
    .frame(width: fit(34), height: fit(34))
    .overlay {
      if day.today {
        Circle().stroke(look.line, lineWidth: 1).frame(width: fit(40), height: fit(40))
      }
    }
    .frame(width: fit(42), height: fit(42))
  }
}

private struct WeekView: View {
  let entry: AnchorEntry

  var body: some View {
    WidgetCard { look, fit in
      if let data = entry.data {
        let line = data.weekLine(at: entry.date)
        ZStack(alignment: .topLeading) {
          VStack(alignment: .leading, spacing: 0) {
            Text("Your week")
              .font(WidgetFont.medium(fit(13)))
              .foregroundStyle(look.ink)
              .line(fit(18))
            Text(line)
              .font(WidgetFont.regular(fit(13)))
              .foregroundStyle(look.muted)
              .line(fit(18))
          }
          .padding(.leading, fit(18))
          .padding(.top, fit(15))
          HStack(spacing: 0) {
            ForEach(data.week(at: entry.date)) { day in
              VStack(spacing: fit(4)) {
                Text(day.name)
                  .font(day.today ? WidgetFont.medium(fit(12)) : WidgetFont.regular(fit(12)))
                  .foregroundStyle(day.today ? look.ink : look.muted)
                  .line(fit(15))
                WidgetDrop(look: look, fit: fit, day: day)
              }
              .frame(maxWidth: .infinity)
            }
          }
          .padding(.horizontal, fit(10))
          .padding(.bottom, fit(15))
          .frame(maxHeight: .infinity, alignment: .bottom)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Your week. \(line)")
      } else {
        SignedOutFace(look: look, fit: fit)
      }
    }
    .widgetURL(entry.data == nil ? AnchorLink.home : AnchorLink.calendar)
  }
}

struct WeekWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorWeek", provider: AnchorProvider()) { entry in
      WeekView(entry: entry)
    }
    .configurationDisplayName("Your week")
    .description("The last seven days. Each drop fills as you get closer to that day's goal.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}
