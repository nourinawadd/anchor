import Foundation
import ManagedSettings
import ManagedSettingsUI
import UIKit

// What the user sees over a blocked app. iOS lets this extension read the App
// Group but not write to it.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  override func configuration(shielding application: Application) -> ShieldConfiguration {
    make()
  }

  override func configuration(
    shielding application: Application,
    in category: ActivityCategory
  ) -> ShieldConfiguration {
    make()
  }

  override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
    make()
  }

  override func configuration(
    shielding webDomain: WebDomain,
    in category: ActivityCategory
  ) -> ShieldConfiguration {
    make()
  }

  // iOS allows only a colour, one picture, two texts and the button's colour here (board: AppBlocked).
  private func make() -> ShieldConfiguration {
    let (title, subtitle) = text()
    // Settings → Appearance, else the phone's setting.
    let night = AnchorShieldState.loadAppearance().map { $0 == "dark" }
      ?? (UITraitCollection.current.userInterfaceStyle == .dark)
    func rgb(_ hex: UInt32) -> UIColor {
      UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
    return ShieldConfiguration(
      backgroundColor: rgb(night ? 0x222B42 : 0xDCE6FD),
      icon: UIImage(named: night ? "AnchorNight" : "AnchorDay"),
      title: ShieldConfiguration.Label(text: title, color: rgb(night ? 0xEDF0F7 : 0x1C2030)),
      subtitle: ShieldConfiguration.Label(text: subtitle, color: rgb(night ? 0xC6CDDC : 0x434A5E)),
      primaryButtonLabel: ShieldConfiguration.Label(text: "OK", color: rgb(night ? 0x1C2030 : 0xFFFFFF)),
      primaryButtonBackgroundColor: rgb(night ? 0xAFC4EA : 0x3461C9)
    )
  }

  private func text() -> (title: String, subtitle: String) {
    let lock = AnchorShieldState.loadLock()
    if let lock = lock, lock.isOver() {
      return ("Session over", "Tap OK, then open the app again.")
    }

    var until = ""
    if let lock = lock {
      let time = DateFormatter.localizedString(from: lock.endsAt, dateStyle: .none, timeStyle: .short)
      until = " Apps are blocked until \(time)."
    }

    // Only a Hard session has a limit.
    if let log = AnchorShieldState.loadAttempts(), let max = log.maxAttempts, lock != nil {
      if log.limitReached {
        return ("Strike", "You used all \(max) attempts." + until)
      }
      // This tap would be the next attempt.
      return ("Attempt \(log.times.count + 1) of \(max)", "\(max) attempts end the session with a strike." + until)
    }
    return ("Blocked by Anchor", "Stay with your focus session." + until)
  }
}
