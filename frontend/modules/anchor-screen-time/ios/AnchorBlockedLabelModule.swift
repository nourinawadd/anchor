import ExpoModulesCore

// The icon and name of a blocked app, drawn by iOS (BlockedTargetLabelView).
// Its own module, so the app can tell whether a build has it.
public class AnchorBlockedLabelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AnchorBlockedLabel")

    View(BlockedTargetLabelView.self) {
      Prop("target") { (view: BlockedTargetLabelView, target: String) in
        view.show(target)
      }
    }
  }
}
