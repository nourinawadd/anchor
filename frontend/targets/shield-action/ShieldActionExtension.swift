import ManagedSettings

// The shield's button. Each tap is one attempt, saved with its time in the App
// Group; the app sends them to the server. No network calls here.
class ShieldActionExtension: ShieldActionDelegate {
  override func handle(
    action: ShieldAction,
    for application: ApplicationToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(completionHandler)
  }

  override func handle(
    action: ShieldAction,
    for webDomain: WebDomainToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(completionHandler)
  }

  override func handle(
    action: ShieldAction,
    for category: ActivityCategoryToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(completionHandler)
  }

  private func respond(_ completionHandler: @escaping (ShieldActionResponse) -> Void) {
    AnchorShieldState.recordAttempt()
    // Unblocks the apps if the lock is over but iOS never told the monitor.
    AnchorShieldState.reconcile()
    completionHandler(.close)
  }
}
