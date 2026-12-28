import DeviceActivity

// Runs even when Anchor is closed. Each schedule starts at the moment the Hard
// lock changes (a break starts or ends, or the planned end), so the start does the work;
// the end, 16 minutes later, is a second chance if the start was missed.
class DeviceActivityMonitorExtension: DeviceActivityMonitor {
  override func intervalDidStart(for activity: DeviceActivityName) {
    super.intervalDidStart(for: activity)
    AnchorShieldState.reconcile()
  }

  override func intervalDidEnd(for activity: DeviceActivityName) {
    super.intervalDidEnd(for: activity)
    AnchorShieldState.reconcile()
  }
}
