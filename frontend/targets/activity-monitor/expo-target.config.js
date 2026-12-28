/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: 'device-activity-monitor',
  name: 'AnchorActivityMonitor',
  bundleIdentifier: '.activitymonitor',
  deploymentTarget: '16.0',
  frameworks: ['FamilyControls', 'ManagedSettings'],
  entitlements: {
    'com.apple.developer.family-controls': true,
    'com.apple.security.application-groups': ['group.dev.gradproject.anchor'],
  },
};
