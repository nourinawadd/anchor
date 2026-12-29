import ExpoModulesCore
import FamilyControls
import ManagedSettings
import SwiftUI
import UIKit

// iOS shows the name of a blocked app only through these labels: the app that
// hosts them can't read it.
@available(iOS 16.0, *)
private struct TargetLabel: SwiftUI.View {
  let target: AttemptTarget?

  var body: some SwiftUI.View {
    HStack(spacing: 0) {
      if let app = target?.application {
        SwiftUI.Label(app)
      } else if let category = target?.category {
        SwiftUI.Label(category)
      } else if let site = target?.webDomain {
        SwiftUI.Label(site)
      } else {
        SwiftUI.Text("Blocked app")
      }
      Spacer(minLength: 0)
    }
    .labelStyle(.titleAndIcon)
    .font(.system(size: 14))
    .foregroundColor(Color(red: 0x1C / 255.0, green: 0x20 / 255.0, blue: 0x30 / 255.0))
    .lineLimit(1)
    .ignoresSafeArea()
  }
}

final class BlockedTargetLabelView: ExpoView {
  private let host = UIHostingController(rootView: TargetLabel(target: nil))

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    host.view.backgroundColor = .clear
    addSubview(host.view)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host.view.frame = bounds
  }

  func show(_ encoded: String) {
    host.rootView = TargetLabel(target: AttemptTarget(encoded: encoded))
  }
}
