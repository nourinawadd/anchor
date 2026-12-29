import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The Hard lock can only be compiled in an EAS build, so these catch the
// mistakes that would otherwise only show up there, or on a phone.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const TARGETS = ['activity-monitor', 'shield-action', 'shield-config'];
const STATE = 'modules/anchor-screen-time/ios/AnchorShieldState.swift';

test('every copy of AnchorShieldState.swift is identical', () => {
  for (const t of TARGETS) {
    assert.equal(read(`targets/${t}/AnchorShieldState.swift`), read(STATE), t);
  }
});

test('every kind of shield tap is saved with what it was on', () => {
  const action = read('targets/shield-action/ShieldActionExtension.swift');
  for (const kind of ['application', 'webDomain', 'category']) {
    assert.ok(action.includes(`respond(AttemptTarget(${kind}: ${kind}), completionHandler)`), kind);
  }
});

test('no blocked-app attempt is ever sent', () => {
  for (const file of ['App.tsx', 'screens/ActiveSessionScreen.tsx', 'utils/pendingEnds.ts', 'utils/shieldAttempts.ts', 'utils/temptationStore.ts']) {
    assert.ok(!read(file).includes('APP_BLOCKED'), file);
  }
  assert.ok(!read('utils/shieldAttempts.ts').includes('apiFetch'));
});

// Apple's rules and our privacy policy: what was tapped never leaves the phone.
test('the attempts sent to the server carry no app', () => {
  assert.ok(!read('utils/shieldAttempts.ts').includes('targets'));
});

test('the app, its extensions and the Swift code use the same App Group', () => {
  const group = read(STATE).match(/appGroup = "([^"]+)"/)?.[1];
  const { ios, extra } = JSON.parse(read('app.json')).expo;
  const KEY = 'com.apple.security.application-groups';
  assert.deepEqual(ios.entitlements[KEY], [group]);

  const declared = extra.eas.build.experimental.ios.appExtensions;
  for (const t of TARGETS) {
    const config = read(`targets/${t}/expo-target.config.js`);
    const suffix = config.match(/bundleIdentifier: '([^']+)'/)?.[1];
    const ext = declared.find((e: any) => e.bundleIdentifier === ios.bundleIdentifier + suffix);
    assert.ok(config.includes(`'${group}'`), t);
    assert.deepEqual(ext?.entitlements[KEY], [group], t);
    assert.equal(ext.targetName, config.match(/name: '([^']+)'/)?.[1], t);
  }
});
