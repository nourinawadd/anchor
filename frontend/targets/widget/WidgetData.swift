import Foundation
import WidgetKit

// What the widgets know. The app saves it as JSON (utils/widgetData.ts → modules/anchor-widgets), and
// everything that depends on the time is worked out here, so a widget is right at midnight, and when a
// session ends, without the app running.

/// The names must match `WidgetData` in utils/widgetData.ts: utils/widgets.test.ts checks that they do.
struct WidgetData: Codable {
  struct Streak: Codable {
    var count: Int
    var weekly: Bool
    var freezes: Int
    /// The day the server sent this streak. nil = an old one, from the phone.
    var asOf: String?
    /// That day, when it already counted as a focus day.
    var countedOn: String?
    var weekEnd: String?
    var weekDays: Int
    var weekTarget: Int
  }

  struct Item: Codable {
    /// A block of the study plan. false = a calendar event.
    var plan: Bool
    var title: String
    var day: String
    var startMs: Double
    var endMs: Double
    /// "16:00–16:45", written the way the phone shows time.
    var time: String
    var canStart: Bool
  }

  struct Deadline: Codable {
    var title: String
    var day: String
    /// "Thu 31 Dec, 10:00"
    var line: String
  }

  struct Session: Codable {
    var name: String
    var onBreak: Bool
    var endMs: Double
    var paused: Bool
    var leftSecs: Int
    /// This part is the session's last one.
    var endsSession: Bool
  }

  /// Minutes a day.
  var goal: Int
  /// The day the account was made.
  var since: String?
  /// Focus minutes by day: "2026-12-28" → 72.
  var minutes: [String: Int]
  var streak: Streak?
  /// Today and the next days, in order.
  var items: [Item]
  /// Open ones, the next one first.
  var deadlines: [Deadline]
  var session: Session?

  /// nil when signed out.
  static func load() -> WidgetData? {
    guard let json = UserDefaults(suiteName: AnchorWidgetStore.group)?.string(forKey: AnchorWidgetStore.dataKey) else { return nil }
    return try? JSONDecoder().decode(WidgetData.self, from: Data(json.utf8))
  }
}

// ─── Days ─────────────────────────────────────────────────────────────────────

/// Days are written "2026-12-28" in local time, as everywhere in the app. They sort like text.
enum Day {
  private static let calendar = Calendar(identifier: .gregorian)

  private static func formatter(_ format: String) -> DateFormatter {
    let f = DateFormatter()
    f.calendar = calendar
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = format
    return f
  }

  static func key(_ date: Date) -> String { formatter("yyyy-MM-dd").string(from: date) }
  static func weekday(_ date: Date) -> String { formatter("EEE").string(from: date) }
  static func number(_ date: Date) -> String { formatter("d").string(from: date) }

  static func adding(_ days: Int, to date: Date) -> Date {
    calendar.date(byAdding: .day, value: days, to: date) ?? date
  }

  /// The midnight that starts the day `days` from now.
  static func midnight(after date: Date, days: Int) -> Date {
    calendar.startOfDay(for: adding(days, to: date))
  }

  /// "Today", "Tomorrow", "In 3 days", like dueWords in utils/plan.ts.
  static func untilWords(_ day: String, from now: Date) -> String {
    guard let date = formatter("yyyy-MM-dd").date(from: day) else { return "" }
    let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day ?? 0
    if days <= 0 { return "Today" }
    return days == 1 ? "Tomorrow" : "In \(days) days"
  }
}

// ─── What to show at a moment ─────────────────────────────────────────────────

/// How long "Session complete" stays when Anchor isn't opened after a session.
private let overFor: TimeInterval = 6 * 60 * 60

extension WidgetData.Session {
  var end: Date { Date(timeIntervalSince1970: endMs / 1000) }
}

struct StreakNow {
  let count: Int
  let text: String
  let line: String
  let lit: Bool
  let freezes: Int
}

struct UpRow: Identifiable {
  let id: Int
  let plan: Bool
  let title: String
  let detail: String
  let when: String?
  let canStart: Bool
}

struct WeekDay: Identifiable {
  let id: Int
  let name: String
  let number: String
  let part: Double
  var today: Bool { id == 6 }
}

extension WidgetData {
  /// The session to show at `now`, and whether its time is up.
  func session(at now: Date) -> (session: Session, over: Bool)? {
    guard let s = session else { return nil }
    if s.paused || now < s.end { return (session: s, over: false) }
    if now < s.end.addingTimeInterval(overFor) { return (session: s, over: true) }
    return nil
  }

  func minutes(on date: Date) -> Int { minutes[Day.key(date)] ?? 0 }

  func part(of minutes: Int) -> Double { min(1, Double(minutes) / Double(max(1, goal))) }

  func streak(at now: Date) -> StreakNow? {
    guard let s = streak else { return nil }
    let today = Day.key(now)
    let yesterday = Day.key(Day.adding(-1, to: now))
    let word = s.weekly ? (s.count == 1 ? "week" : "weeks") : (s.count == 1 ? "day" : "days")
    let lit: Bool
    let known: Bool
    let waiting: String
    if s.weekly {
      known = s.asOf != nil && today <= (s.weekEnd ?? "")
      lit = known && s.weekDays >= s.weekTarget
      waiting = "\(s.weekDays) of \(s.weekTarget) days this week"
    } else {
      lit = s.countedOn == today
      // Yesterday's streak is still right today only if yesterday counted. The server decides the rest.
      known = s.asOf == today || (s.asOf == yesterday && s.countedOn == yesterday)
      waiting = "Not yet today"
    }
    let done = s.weekly ? "Done for this week" : "Done for today"
    return StreakNow(
      count: s.count,
      text: "\(s.count) \(word)",
      line: lit ? done : known ? waiting : "Open Anchor to update",
      lit: lit,
      freezes: s.freezes
    )
  }

  /// At most three rows: what is left of today, then the next deadline.
  func rows(at now: Date) -> [UpRow] {
    let today = Day.key(now)
    let ms = now.timeIntervalSince1970 * 1000
    let left = items.filter { $0.day == today && $0.endMs > ms }.sorted { $0.startMs < $1.startMs }
    let due = deadlines.first { $0.day >= today }
    // The app opens the same block: nextBlock in utils/widgetData.ts.
    let next = left.firstIndex { $0.canStart }
    var rows: [UpRow] = []
    for (i, item) in left.prefix(due == nil ? 3 : 2).enumerated() {
      rows.append(UpRow(id: i, plan: item.plan, title: item.title, detail: item.time, when: nil, canStart: i == next))
    }
    if let due {
      rows.append(UpRow(id: rows.count, plan: false, title: due.title, detail: due.line, when: Day.untilWords(due.day, from: now), canStart: false))
    }
    return rows
  }

  /// The last seven days, today last.
  func week(at now: Date) -> [WeekDay] {
    (0..<7).map { i in
      let date = Day.adding(i - 6, to: now)
      return WeekDay(id: i, name: i == 6 ? "Today" : Day.weekday(date), number: Day.number(date), part: part(of: minutes(on: date)))
    }
  }

  func weekLine(at now: Date) -> String {
    let full = week(at: now).filter { $0.part >= 1 }.count
    if full > 0 { return "Goal reached on \(full) \(full == 1 ? "day" : "days")" }
    return since == Day.key(now) ? "Your first day" : "No full days yet"
  }
}

// ─── Timeline ─────────────────────────────────────────────────────────────────

struct AnchorEntry: TimelineEntry {
  let date: Date
  /// nil when signed out.
  let data: WidgetData?
}

/// One provider for all the widgets. iOS draws each entry when its time comes.
struct AnchorProvider: TimelineProvider {
  func placeholder(in context: Context) -> AnchorEntry {
    AnchorEntry(date: Date(), data: WidgetData.sample)
  }

  func getSnapshot(in context: Context, completion: @escaping (AnchorEntry) -> Void) {
    let sample: WidgetData? = context.isPreview ? WidgetData.sample : nil
    completion(AnchorEntry(date: Date(), data: WidgetData.load() ?? sample))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<AnchorEntry>) -> Void) {
    let now = Date()
    let data = WidgetData.load()
    var moments = [Day.midnight(after: now, days: 1), Day.midnight(after: now, days: 2)]
    if let data {
      if let s = data.session, !s.paused {
        moments.append(s.end)
        moments.append(s.end.addingTimeInterval(overFor))
      }
      // A block or an event leaves the list when it's over.
      moments += data.items.map { Date(timeIntervalSince1970: $0.endMs / 1000) }
    }
    let later: [Date] = Set(moments.filter { $0 > now }).sorted()
    let times: [Date] = [now] + Array(later.prefix(24))
    let entries = times.map { AnchorEntry(date: $0, data: data) }
    completion(Timeline(entries: entries, policy: .atEnd))
  }
}

// ─── Sample ───────────────────────────────────────────────────────────────────

extension WidgetData {
  /// For the widget gallery before the first sign-in. The same numbers as on the board.
  static var sample: WidgetData {
    let now = Date()
    let today = Day.key(now)
    let share = [120, 66, 120, 0, 120, 120, 72]
    var minutes: [String: Int] = [:]
    for (i, m) in share.enumerated() { minutes[Day.key(Day.adding(i - 6, to: now))] = m }
    let start = Day.midnight(after: now, days: 1).timeIntervalSince1970 * 1000
    return WidgetData(
      goal: 120,
      since: nil,
      minutes: minutes,
      streak: Streak(count: 16, weekly: false, freezes: 1, asOf: today, countedOn: today, weekEnd: nil, weekDays: 0, weekTarget: 0),
      items: [
        Item(plan: true, title: "IELTS writing", day: today, startMs: start - 2, endMs: start, time: "16:00–16:45", canStart: true),
        Item(plan: false, title: "Lab meeting", day: today, startMs: start - 1, endMs: start, time: "18:00–19:00", canStart: false),
      ],
      deadlines: [Deadline(title: "Physics quiz", day: Day.key(Day.adding(3, to: now)), line: "10:00")],
      session: nil
    )
  }
}
