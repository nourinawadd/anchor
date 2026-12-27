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

  private func make() -> ShieldConfiguration {
    let (title, subtitle) = text()
    // Twilight Indigo and Pale Slate, as in constants/theme.ts.
    let indigo = UIColor(red: 0x31 / 255.0, green: 0x38 / 255.0, blue: 0x52 / 255.0, alpha: 1)
    let slate = UIColor(red: 0xC3 / 255.0, green: 0xCA / 255.0, blue: 0xD4 / 255.0, alpha: 1)
    return ShieldConfiguration(
      backgroundColor: indigo,
      icon: UIImage(systemName: "lock.fill")?.withTintColor(.white, renderingMode: .alwaysOriginal),
      title: ShieldConfiguration.Label(text: title, color: .white),
      subtitle: ShieldConfiguration.Label(text: subtitle, color: slate),
      primaryButtonLabel: ShieldConfiguration.Label(text: "OK", color: indigo),
      primaryButtonBackgroundColor: .white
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
