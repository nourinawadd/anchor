import SwiftUI
import WidgetKit

// The parts the widgets are built from. Sizes are the ones on the boards, for a widget 158 pt high (72 pt for
// the Lock Screen circles). `Fit` makes them fit the other iPhones and the iPad.

struct Fit {
  let k: CGFloat
  func callAsFunction(_ n: CGFloat) -> CGFloat { n * k }
}

private func rgb(_ hex: UInt32, _ alpha: Double = 1) -> Color {
  Color(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
}

/// The colours of the app in the day, at night, and for a tinted or clear Home Screen.
struct WidgetLook {
  let night: Bool
  let tinted: Bool
  let ink, muted, line, hair: Color
  let water, back, glass, cup: Color
  let primary, onPrimary, shadow, small, onSmall: Color
  let top, bottom, glowA, glowB: Color

  static let day = WidgetLook(
    night: false, tinted: false,
    ink: rgb(0x1C2030), muted: rgb(0x434A5E), line: rgb(0x1C2030), hair: rgb(0x1C2030, 0.16),
    water: rgb(0x5A92F5, 0.55), back: rgb(0x5A92F5, 0.22), glass: rgb(0xFFFFFF, 0.4), cup: rgb(0xFFFFFF, 0.6),
    primary: rgb(0x3461C9), onPrimary: rgb(0xFFFFFF), shadow: rgb(0x1C2030, 0.28), small: rgb(0x232838), onSmall: rgb(0xFFFFFF),
    top: rgb(0xE2EBFE), bottom: rgb(0xE8E6FC), glowA: rgb(0xCBBDF7), glowB: rgb(0xA9C7FC)
  )

  static let night = WidgetLook(
    night: true, tinted: false,
    ink: rgb(0xEDF0F7), muted: rgb(0xC6CDDC), line: rgb(0xBCC7DC), hair: rgb(0xBCC7DC, 0.2),
    water: rgb(0x4C6AA4, 0.82), back: rgb(0x4C6AA4, 0.34), glass: rgb(0xD6E0F2, 0.07), cup: rgb(0xD6E0F2, 0.1),
    primary: rgb(0xAFC4EA), onPrimary: rgb(0x1C2030), shadow: rgb(0x8BA0C8, 0.38), small: rgb(0xE6EBF5), onSmall: rgb(0x1C2030),
    top: rgb(0x263049), bottom: rgb(0x1E2639), glowA: rgb(0x415176), glowB: rgb(0x3A3B5E)
  )

  /// iOS makes everything white here and keeps only how see-through it is.
  static let tint = WidgetLook(
    night: true, tinted: true,
    ink: rgb(0xFFFFFF), muted: rgb(0xFFFFFF, 0.78), line: rgb(0xFFFFFF, 0.7), hair: rgb(0xFFFFFF, 0.2),
    water: rgb(0xFFFFFF, 0.26), back: rgb(0xFFFFFF, 0.12), glass: rgb(0xFFFFFF, 0), cup: rgb(0xFFFFFF, 0.1),
    primary: rgb(0xFFFFFF, 0.24), onPrimary: rgb(0xFFFFFF), shadow: rgb(0xFFFFFF, 0), small: rgb(0xFFFFFF, 0.24), onSmall: rgb(0xFFFFFF),
    top: rgb(0x000000, 0), bottom: rgb(0x000000, 0), glowA: rgb(0x000000, 0), glowB: rgb(0x000000, 0)
  )

  /// Pictures come in two versions: "LanternDay", "LanternNight"…
  func picture(_ name: String) -> Image { Image(name + (night ? "Night" : "Day")) }
}

/// Rubik is already part of this target (Info.plist → UIAppFonts).
enum WidgetFont {
  static func light(_ size: CGFloat) -> Font { .custom("Rubik-Light", fixedSize: size).monospacedDigit() }
  static func regular(_ size: CGFloat) -> Font { .custom("Rubik-Regular", fixedSize: size).monospacedDigit() }
  static func medium(_ size: CGFloat) -> Font { .custom("Rubik-Medium", fixedSize: size).monospacedDigit() }
}

extension View {
  /// One line of text with the line height of the board.
  func line(_ height: CGFloat) -> some View {
    lineLimit(1).minimumScaleFactor(0.75).frame(height: height)
  }

  /// iOS 17 and later want to know which part is the background. Before, it is just behind.
  @ViewBuilder
  func widgetBackdrop<Back: View>(_ back: Back) -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(for: .widget) { back }
    } else {
      background(back)
    }
  }
}

extension Image {
  /// On a tinted Home Screen a picture would become a plain white shape. This keeps its shades.
  @ViewBuilder
  func sticker(_ size: CGFloat) -> some View {
    if #available(iOS 18.0, *) {
      resizable()
        .widgetAccentedRenderingMode(.desaturated)
        .scaledToFit()
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    } else {
      resizable()
        .scaledToFit()
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
  }
}

// ─── The card ─────────────────────────────────────────────────────────────────

/// Every Home Screen widget: the app's background, a layer of glass and the thin outline.
struct WidgetCard<Content: View>: View {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.widgetRenderingMode) private var mode
  @ViewBuilder let content: (WidgetLook, Fit) -> Content

  private var look: WidgetLook {
    if mode == .accented { return .tint }
    return scheme == .dark ? .night : .day
  }

  var body: some View {
    let look = self.look
    GeometryReader { box in
      ZStack(alignment: .topLeading) {
        content(look, Fit(k: box.size.height / 158))
          .frame(width: box.size.width, height: box.size.height, alignment: .topLeading)
        if !look.tinted {
          ContainerRelativeShape().strokeBorder(look.line, lineWidth: 1)
        }
      }
    }
    .widgetBackdrop(CardBack(look: look))
  }
}

/// Violet light at the top right, blue light at the left.
private struct CardBack: View {
  let look: WidgetLook

  var body: some View {
    ZStack {
      LinearGradient(colors: [look.top, look.bottom], startPoint: .top, endPoint: .bottom)
      EllipticalGradient(
        colors: [look.glowB, look.glowB.opacity(0)],
        center: UnitPoint(x: -0.08, y: look.night ? 0.92 : 0.58), startRadiusFraction: 0, endRadiusFraction: 0.95
      )
      EllipticalGradient(
        colors: [look.glowA, look.glowA.opacity(0)],
        center: UnitPoint(x: 1.06, y: -0.04), startRadiusFraction: 0, endRadiusFraction: 0.95
      )
      look.glass
    }
  }
}

// ─── The water ────────────────────────────────────────────────────────────────

/// Waves along a line, closed at the bottom when `closed`. Numbers are board sizes, `k` makes them fit.
struct Swell: Shape {
  var start: CGFloat
  var top: CGFloat
  var k: CGFloat
  var half: CGFloat = 20
  var rise: CGFloat = 5
  var closed = true

  func path(in rect: CGRect) -> Path {
    var p = Path()
    let step = max(1, half * k)
    let y = rect.minY + top * k
    var x = rect.minX + start * k
    let first = x
    var up = true
    p.move(to: CGPoint(x: x, y: y))
    while x < rect.maxX {
      p.addQuadCurve(to: CGPoint(x: x + step, y: y), control: CGPoint(x: x + step / 2, y: up ? y - rise * k : y + rise * k))
      x += step
      up.toggle()
    }
    if closed {
      p.addLine(to: CGPoint(x: x, y: rect.maxY + 2))
      p.addLine(to: CGPoint(x: first, y: rect.maxY + 2))
      p.closeSubpath()
    }
    return p
  }
}

/// The water at the bottom of a card, `height` board points high.
struct WidgetWater: View {
  let look: WidgetLook
  let fit: Fit
  let height: CGFloat

  var body: some View {
    ZStack {
      Swell(start: -30, top: 5, k: fit.k).fill(look.back)
      Swell(start: -10, top: 7, k: fit.k).fill(look.water)
      Swell(start: -10, top: 7, k: fit.k, closed: false).stroke(look.line, lineWidth: 1.1)
    }
    .frame(height: fit(height + 8))
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
    .clipped()
    .accessibilityHidden(true)
  }
}

/// A few tiny stars, at night only.
struct WidgetStars: View {
  let fit: Fit
  let at: [CGPoint]

  var body: some View {
    ZStack(alignment: .topLeading) {
      ForEach(at.indices, id: \.self) { i in
        Circle()
          .fill(Color.white.opacity(0.75))
          .frame(width: fit(1.8), height: fit(1.8))
          .offset(x: fit(at[i].x), y: fit(at[i].y))
      }
    }
    .accessibilityHidden(true)
  }
}

// ─── Icons ────────────────────────────────────────────────────────────────────

/// The app's own line icons, drawn in a 24 by 24 box.
struct LineIcon: Shape {
  enum Name { case anchor, clock, calendar }
  let name: Name

  func path(in rect: CGRect) -> Path {
    var p = Path()
    switch name {
    case .anchor:
      p.addEllipse(in: CGRect(x: 9.5, y: 2.5, width: 5, height: 5))
      p.move(to: CGPoint(x: 12, y: 7.5))
      p.addLine(to: CGPoint(x: 12, y: 21))
      p.move(to: CGPoint(x: 8, y: 11))
      p.addLine(to: CGPoint(x: 16, y: 11))
      p.move(to: CGPoint(x: 4, y: 13.5))
      p.addCurve(to: CGPoint(x: 12, y: 21), control1: CGPoint(x: 4, y: 18), control2: CGPoint(x: 7.5, y: 21))
      p.addCurve(to: CGPoint(x: 20, y: 13.5), control1: CGPoint(x: 16.5, y: 21), control2: CGPoint(x: 20, y: 18))
    case .clock:
      p.addEllipse(in: CGRect(x: 3.5, y: 3.5, width: 17, height: 17))
      p.move(to: CGPoint(x: 12, y: 7.5))
      p.addLine(to: CGPoint(x: 12, y: 12))
      p.addLine(to: CGPoint(x: 15, y: 14))
    case .calendar:
      p.addRoundedRect(in: CGRect(x: 4, y: 5.5, width: 16, height: 15), cornerSize: CGSize(width: 3, height: 3))
      p.move(to: CGPoint(x: 4, y: 10.5))
      p.addLine(to: CGPoint(x: 20, y: 10.5))
      p.move(to: CGPoint(x: 8.5, y: 3))
      p.addLine(to: CGPoint(x: 8.5, y: 7))
      p.move(to: CGPoint(x: 15.5, y: 3))
      p.addLine(to: CGPoint(x: 15.5, y: 7))
    }
    let scale = CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24)
    return p.applying(scale).offsetBy(dx: rect.minX, dy: rect.minY)
  }
}

struct LineIconView: View {
  let name: LineIcon.Name
  let size: CGFloat
  let weight: CGFloat
  let color: Color

  var body: some View {
    LineIcon(name: name)
      .stroke(color, style: StrokeStyle(lineWidth: size / 24 * weight, lineCap: .round, lineJoin: .round))
      .frame(width: size, height: size)
      .accessibilityHidden(true)
  }
}
