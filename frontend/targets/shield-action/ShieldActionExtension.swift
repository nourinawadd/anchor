import ManagedSettings

// The shield's button. Each tap is one attempt, saved with its time and app in the App
// Group; the app sends the times to the server, never the app. No network calls here.
class ShieldActionExtension: ShieldActionDelegate {
  override func handle(
    action: ShieldAction,
    for application: ApplicationToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(AttemptTarget(application: application), completionHandler)
  }

  override func handle(
    action: ShieldAction,
    for webDomain: WebDomainToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(AttemptTarget(webDomain: webDomain), completionHandler)
  }

  override func handle(
    action: ShieldAction,
    for category: ActivityCategoryToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    respond(AttemptTarget(category: category), completionHandler)
  }

  private func respond(_ target: AttemptTarget, _ completionHandler: @escaping (ShieldActionResponse) -> Void) {
    AnchorShieldState.recordAttempt(on: target)
    // Unblocks the apps if the lock is over but iOS never told the monitor.
    AnchorShieldState.reconcile()
    completionHandler(.close)
  }
}
