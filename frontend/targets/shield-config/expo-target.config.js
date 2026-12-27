/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: 'shield-config',
  name: 'AnchorShieldConfig',
  bundleIdentifier: '.shieldconfig',
  deploymentTarget: '16.0',
  frameworks: ['FamilyControls', 'ManagedSettings'],
  entitlements: {
    'com.apple.developer.family-controls': true,
    'com.apple.security.application-groups': ['group.dev.gradproject.anchor'],
  },
};
