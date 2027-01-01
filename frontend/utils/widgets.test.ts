// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ANCHOR_LINKS } from './deepLink.ts';
import { buildWidgetData } from './widgetData.ts';

// The widgets are Swift and can only be compiled in an EAS build, so these catch
// the mistakes that would otherwise only show up there, or on a phone.
const path = (p: string) => new URL(`../${p}`, import.meta.url);
const read = (p: string) => readFileSync(path(p), 'utf8').replace(/\r\n/g, '\n');

const WIDGET = 'targets/widget';
const SHARED = `${WIDGET}/_shared/StartSessionIntent.swift`;
const MODULE = 'modules/anchor-widgets/ios/AnchorWidgetsModule.swift';
const all    = () => readdirSync(path(WIDGET)).filter(f => f.endsWith('.swift')).map(f => read(`${WIDGET}/${f}`)).join('\n');

test('the app and the widgets share one App Group and the same names in it', () => {
  const names = (swift: string) => ['group', 'dataKey', 'linkKey'].map(n => swift.match(new RegExp(`static let ${n} = "([^"]+)"`))?.[1]);
  const mine = names(read(SHARED));
  assert.ok(mine.every(Boolean));
  assert.deepEqual(names(read(MODULE)), mine);

  const [group] = mine;
  const KEY = 'com.apple.security.application-groups';
  const { ios, extra } = JSON.parse(read('app.json')).expo;
  const ext = extra.eas.build.experimental.ios.appExtensions.find((e: any) => e.targetName === 'AnchorWidget');
  assert.deepEqual(ios.entitlements[KEY], [group]);
  assert.deepEqual(ext.entitlements[KEY], [group]);
  assert.ok(read(`${WIDGET}/expo-target.config.js`).includes(`'${KEY}': ['${group}']`));
});

test('the widgets open only links the app knows', () => {
  const links = [...all().matchAll(/"anchor:\/\/([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(links)].sort(), [...ANCHOR_LINKS].sort());
});

test('Swift reads every name the app writes', () => {
  const swift = read(`${WIDGET}/WidgetData.swift`);
  const struct = (name: string) => {
    const start = swift.indexOf(`struct ${name}: Codable {`);
    assert.ok(start >= 0, name);
    const close = name === 'WidgetData' ? '\n}' : '\n  }';
    const body = swift.slice(start, swift.indexOf(close, start));
    const indent = name === 'WidgetData' ? '  ' : '    ';
    return [...body.matchAll(new RegExp(`^${indent}var (\\w+): `, 'gm'))].map(m => m[1]).sort();
  };
  const day = new Date(2026, 11, 28, 12);
  const data = buildWidgetData({
    now: day, goal: 120, createdAt: day.toISOString(), sessions: [], streakDay: null,
    streak: { current: 1, unit: 'days', mode: 'DAILY', weeklyTarget: 5, longest: 1, freezes: 0, freezeUsesUnseen: [], pendingChange: null },
    blocks: [], events: [{ title: 'x', startDate: day, endDate: new Date(2026, 11, 28, 13) }],
    deadlines: [{ title: 'x', deadline: '2026-12-31', deadlineTime: null, status: 'OPEN' } as any],
    running: { sessionName: 'x', phase: 'focus', endDateMs: 1, paused: false, remainingSecs: 1, endsSession: true },
    write: { range: () => '', deadline: () => '' },
  });
  const keys = (o: object | null) => Object.keys(o!).sort();
  assert.deepEqual(keys(data),              struct('WidgetData'));
  assert.deepEqual(keys(data.streak),       struct('Streak'));
  assert.deepEqual(keys(data.items[0]),     struct('Item'));
  assert.deepEqual(keys(data.deadlines[0]), struct('Deadline'));
  assert.deepEqual(keys(data.session),      struct('Session'));
});

test('every picture is there, for the day and the night', () => {
  const swift = all().replace(/\/\/.*$/gm, '');   // without comments
  const sets = [...swift.matchAll(/(?:picture\(|\? |: )"((?:Lantern|Octo|Boat|Bottle|Iceberg|Emblem)\w*)"/g)].map(m => m[1]);
  assert.ok(sets.length >= 8, sets.join());
  const files = [...new Set(sets)].flatMap(n => [`${n}Day`, `${n}Night`]);
  for (const name of [...files, 'OctoLock']) {
    for (const scale of ['2x', '3x']) {
      assert.ok(existsSync(path(`${WIDGET}/Assets.xcassets/${name}.imageset/${name}@${scale}.png`)), `${name}@${scale}`);
    }
  }
  const symbol = swift.match(/Label\("[^"]+", image: "([^"]+)"\)/)?.[1];
  assert.ok(existsSync(path(`${WIDGET}/Assets.xcassets/${symbol}.symbolset/${symbol}.svg`)), symbol);
});

test('every widget is in the bundle, with and without the iOS 18 button', () => {
  const bundle = read(`${WIDGET}/index.swift`);
  const widgets = [...all().matchAll(/^struct (\w+): Widget \{/gm)].map(m => m[1]);
  assert.equal(widgets.length, 7);
  for (const w of widgets) assert.equal(bundle.split(`${w}()`).length - 1, 2, w);
  assert.equal(bundle.split('StartControl()').length - 1, 1);
});
