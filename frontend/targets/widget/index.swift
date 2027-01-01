import SwiftUI
import WidgetKit

@main
struct AnchorWidgetBundle: WidgetBundle {
  // The Start button needs iOS 18. The check has to be out here with `return`: inside a list of widgets it
  // makes every widget disappear on older versions of iOS.
  var body: some Widget {
    if #available(iOS 18.0, *) {
      return withControl
    } else {
      return widgets
    }
  }

  @WidgetBundleBuilder
  private var widgets: some Widget {
    AnchorSessionLiveActivity()
    GoalWidget()
    StreakWidget()
    StartWidget()
    UpNextWidget()
    WeekWidget()
    AssistantWidget()
  }

  @available(iOS 18.0, *)
  @WidgetBundleBuilder
  private var withControl: some Widget {
    AnchorSessionLiveActivity()
    GoalWidget()
    StreakWidget()
    StartWidget()
    UpNextWidget()
    WeekWidget()
    AssistantWidget()
    StartControl()
  }
}
