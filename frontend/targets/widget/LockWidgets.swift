import SwiftUI
import WidgetKit

// The circles around the clock on the Lock Screen. iOS shows them in one tone, so they use only white and
// how see-through it is. Boards: WidgetLock, and the last row of WidgetSheet. Sizes are for a 72 pt circle.

private struct LockCircle<Content: View>: View {
  @ViewBuilder let content: (Fit) -> Content

  var body: some View {
    GeometryReader { box in
      ZStack {
        AccessoryWidgetBackground()
        content(Fit(k: min(box.size.width, box.size.height) / 72))
      }
      .frame(width: box.size.width, height: box.size.height)
    }
    .foregroundStyle(Color.white)
    .widgetBackdrop(Color.clear)
  }
}

struct GoalCircle: View {
  let entry: AnchorEntry

  var body: some View {
    let minutes = entry.data?.minutes(on: entry.date) ?? 0
    let part = entry.data?.part(of: minutes) ?? 0
    let label: String = part >= 1 ? "Goal reached" : "\(minutes) of \(entry.data?.goal ?? 0) minutes today"
    LockCircle { fit in
      Circle()
        .inset(by: fit(5))
        .stroke(Color.white.opacity(0.3), lineWidth: fit(5))
      Circle()
        .inset(by: fit(5))
        .trim(from: 0, to: CGFloat(part))
        .stroke(Color.white, style: StrokeStyle(lineWidth: fit(5), lineCap: .round))
        .rotationEffect(.degrees(-90))
      if entry.data == nil || part >= 1 {
        LineIconView(name: .anchor, size: fit(32), weight: 2, color: .white)
      } else {
        VStack(spacing: 0) {
          Text(String(minutes)).font(WidgetFont.medium(fit(22))).line(fit(24))
          Text("min").font(WidgetFont.regular(fit(11))).line(fit(12))
        }
        .frame(width: fit(46))
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
  }
}

/// The lantern in lines. The flame is only there when today counts.
private struct LockLantern: View {
  let fit: Fit
  let lit: Bool

  enum Piece { case lines, roof, base, flame }

  struct Drawing: Shape {
    let piece: Piece

    func path(in rect: CGRect) -> Path {
      var p = Path()
      switch piece {
      case .lines:
        p.move(to: CGPoint(x: 36, y: 24))
        p.addLine(to: CGPoint(x: 36, y: 20))
        p.addArc(center: CGPoint(x: 48, y: 20), radius: 12, startAngle: .degrees(180), endAngle: .degrees(360), clockwise: false)
        p.addLine(to: CGPoint(x: 60, y: 24))
        p.move(to: CGPoint(x: 31, y: 37))
        p.addLine(to: CGPoint(x: 31, y: 71))
        p.move(to: CGPoint(x: 65, y: 37))
        p.addLine(to: CGPoint(x: 65, y: 71))
      case .roof:
        p.move(to: CGPoint(x: 36, y: 24))
        p.addLine(to: CGPoint(x: 60, y: 24))
        p.addLine(to: CGPoint(x: 68, y: 37))
        p.addLine(to: CGPoint(x: 28, y: 37))
        p.closeSubpath()
      case .base:
        p.addRoundedRect(in: CGRect(x: 27, y: 71, width: 42, height: 14), cornerSize: CGSize(width: 4, height: 4))
      case .flame:
        p.move(to: CGPoint(x: 48, y: 43))
        p.addCurve(to: CGPoint(x: 57, y: 60.5), control1: CGPoint(x: 51, y: 50), control2: CGPoint(x: 57, y: 54))
        p.addArc(center: CGPoint(x: 48, y: 60.5), radius: 9, startAngle: .degrees(0), endAngle: .degrees(180), clockwise: false)
        p.addCurve(to: CGPoint(x: 48, y: 43), control1: CGPoint(x: 39, y: 54), control2: CGPoint(x: 45, y: 51))
        p.closeSubpath()
      }
      // The drawing sits in a box of 48 by 82 that starts at 24, 6.
      let scale = rect.height / 82
      return p.offsetBy(dx: -24, dy: -6).applying(CGAffineTransform(scaleX: scale, y: scale)).offsetBy(dx: rect.minX, dy: rect.minY)
    }
  }

  var body: some View {
    let pen = StrokeStyle(lineWidth: fit(1.9), lineCap: .round, lineJoin: .round)
    ZStack {
      Drawing(piece: .roof).fill(Color.white.opacity(0.35))
      Drawing(piece: .roof).stroke(Color.white, style: pen)
      Drawing(piece: .lines).stroke(Color.white, style: pen)
      Drawing(piece: .base).fill(Color.white)
      Drawing(piece: .base).stroke(Color.white, style: pen)
      if lit { Drawing(piece: .flame).fill(Color.white) }
    }
    .frame(width: fit(20), height: fit(34))
    .accessibilityHidden(true)
  }
}

struct StreakCircle: View {
  let entry: AnchorEntry

  var body: some View {
    let streak = entry.data?.streak(at: entry.date)
    let count: String = streak.map { String($0.count) } ?? "–"
    let label: String = streak.map { "Streak: \($0.text). \($0.line)" } ?? "Streak"
    LockCircle { fit in
      VStack(spacing: fit(1)) {
        LockLantern(fit: fit, lit: streak?.lit ?? false)
        Text(count)
          .font(WidgetFont.medium(fit(18)))
          .line(fit(20))
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
  }
}

/// The octopus in its circle, like the assistant button in the app. A tap opens "Ask anything".
private struct AssistantView: View {
  var body: some View {
    LockCircle { fit in
      Image("OctoLock").sticker(fit(72))
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Ask the Anchor assistant")
    .widgetURL(AnchorLink.assistant)
  }
}

struct AssistantWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AnchorAssistant", provider: AnchorProvider()) { _ in
      AssistantView()
    }
    .configurationDisplayName("Ask the assistant")
    .description("Opens the chat with the Anchor assistant.")
    .supportedFamilies([.accessoryCircular])
    .contentMarginsDisabled()
  }
}

// ─── The Start button ─────────────────────────────────────────────────────────

/// For the corners of the Lock Screen, Control Center and the Action button. iOS 18 and later.
@available(iOS 18.0, *)
struct StartControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "AnchorStartControl") {
      ControlWidgetButton(action: StartSessionIntent()) {
        // AnchorSymbol is a symbol, not a picture: iOS shows a question mark for anything else.
        Label("Start a session", image: "AnchorSymbol")
      }
    }
    .displayName("Start a session")
    .description("Opens New session in Anchor.")
  }
}
