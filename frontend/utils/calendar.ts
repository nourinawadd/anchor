import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';

const SYNC_ENABLED_KEY   = 'calendar.syncEnabled';
const INCLUDE_GOOGLE_KEY = 'calendar.includeGoogle';
const ANCHOR_CAL_ID_KEY  = 'calendar.anchorCalendarId';
const ANCHOR_CAL_NAME    = 'Anchor';

export type CalendarEvent = {
  title: string;
  startDate: Date;
  endDate: Date;
  allDay?: boolean;
  /** From a Google account synced into the iPhone's Calendar. */
  google?: boolean;
};

export function isCalendarSupported(): boolean {
  return Platform.OS === 'ios';
}

export async function isCalendarSyncEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(SYNC_ENABLED_KEY)) === 'true';
}

export async function setCalendarSyncEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(SYNC_ENABLED_KEY, enabled ? 'true' : 'false');
}

/** Google calendars are shown unless the user turned them off (default: on). */
export async function isGoogleIncluded(): Promise<boolean> {
  return (await AsyncStorage.getItem(INCLUDE_GOOGLE_KEY)) !== 'false';
}

export async function setGoogleIncluded(included: boolean): Promise<void> {
  await AsyncStorage.setItem(INCLUDE_GOOGLE_KEY, included ? 'true' : 'false');
}

// ── Google calendars (via iOS) ──
// There's no Google sign-in in the app: iOS syncs a Google account added under
// Settings → Calendar → Accounts into the system Calendar, and EventKit reads
// it like any other. EventKit doesn't expose the server host, so a calendar
// counts as Google when its account (source) is CalDAV and
//   • the account's name mentions Gmail / Google (iOS names it "Gmail" when
//     added with the Google option), or is a @gmail.com / @googlemail.com
//     address, or
//   • any calendar in that account is titled with such an address (a Google
//     account's main calendar is named after its email, even when the user
//     renamed the account).
const GOOGLE_NAME  = /\b(gmail|google)\b/i;
const GOOGLE_EMAIL = /@(gmail|googlemail)\.com$/i;

function googleSourceIds(calendars: Calendar.Calendar[]): Set<string> {
  const ids = new Set<string>();
  for (const c of calendars) {
    const src = c.source;
    if (!src || String(src.type).toLowerCase() !== 'caldav') continue;
    const id = src.id ?? c.sourceId;
    if (!id) continue;
    if (GOOGLE_NAME.test(src.name ?? '') || GOOGLE_EMAIL.test(src.name ?? '') || GOOGLE_EMAIL.test(c.title ?? '')) {
      ids.add(id);
    }
  }
  return ids;
}

const sourceIdOf = (c: Calendar.Calendar) => c.source?.id ?? c.sourceId;

// What expo-calendar reports for each account, logged once per launch in
// development, to check the detection against a real device.
let loggedSources = false;
function logSourcesOnce(calendars: Calendar.Calendar[], google: Set<string>) {
  if (loggedSources || !__DEV__) return;
  loggedSources = true;
  const rows = calendars.map(c => ({
    calendar: c.title,
    sourceType: c.source?.type,
    sourceName: c.source?.name,
    isLocalAccount: c.source?.isLocalAccount,
    google: google.has(sourceIdOf(c) ?? ''),
  }));
  console.log('[calendar] sources', JSON.stringify(rows, null, 2));
}

async function hasCalendarPermission(): Promise<boolean> {
  try {
    return (await Calendar.getCalendarPermissionsAsync()).status === 'granted';
  } catch {
    return false;
  }
}

/**
 * The Google calendars on this iPhone. Never prompts: without Calendar
 * access it reports `permission: false` and no calendars.
 */
export async function detectGoogleCalendars(): Promise<{ permission: boolean; calendars: Calendar.Calendar[] }> {
  if (!isCalendarSupported() || !(await hasCalendarPermission())) return { permission: false, calendars: [] };
  try {
    const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const google = googleSourceIds(all);
    logSourcesOnce(all, google);
    return { permission: true, calendars: all.filter(c => google.has(sourceIdOf(c) ?? '')) };
  } catch {
    return { permission: true, calendars: [] };
  }
}

export async function requestCalendarPermission(): Promise<boolean> {
  if (!isCalendarSupported()) return false;
  try {
    const { status } = await Calendar.requestCalendarPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/** Finds the dedicated "Anchor" calendar, creating it on first use. */
export async function getOrCreateAnchorCalendarId(): Promise<string | null> {
  if (!isCalendarSupported()) return null;
  try {
    const cached = await AsyncStorage.getItem(ANCHOR_CAL_ID_KEY);
    const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    // The user may have deleted it in Apple's Calendar app.
    if (cached && calendars.some(c => c.id === cached)) return cached;

    const existing = calendars.find(c => c.title === ANCHOR_CAL_NAME);
    if (existing) {
      await AsyncStorage.setItem(ANCHOR_CAL_ID_KEY, existing.id);
      return existing.id;
    }

    const defaultCalendar = await Calendar.getDefaultCalendarAsync();
    const id = await Calendar.createCalendarAsync({
      title: ANCHOR_CAL_NAME,
      color: '#2563EB',
      entityType: Calendar.EntityTypes.EVENT,
      sourceId: defaultCalendar.source?.id,
      source: defaultCalendar.source,
      name: ANCHOR_CAL_NAME,
      ownerAccount: defaultCalendar.source?.name ?? ANCHOR_CAL_NAME,
      accessLevel: Calendar.CalendarAccessLevel.OWNER,
    });
    await AsyncStorage.setItem(ANCHOR_CAL_ID_KEY, id);
    return id;
  } catch {
    return null;
  }
}

// Every copy of a session has this note (ActiveSessionScreen). It tells them from
// events the user put in the Anchor calendar.
const COPY_NOTE = /^Focus score: \S+\/100$/;
export const sessionCopyNote = (score: number | string | null) => `Focus score: ${score}/100`;
const COPY_YEARS = 3;   // iOS looks through at most four years at a time

/** The copies of finished sessions in the Anchor calendar, as event ids. Never prompts: none without access. */
export async function findSessionCopies(): Promise<string[]> {
  if (!isCalendarSupported() || !(await hasCalendarPermission())) return [];
  try {
    const anchorId = await AsyncStorage.getItem(ANCHOR_CAL_ID_KEY);
    const ids = (await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT))
      .filter(c => c.id === anchorId || c.title === ANCHOR_CAL_NAME)
      .map(c => c.id);
    if (ids.length === 0) return [];
    const from = new Date();
    from.setFullYear(from.getFullYear() - COPY_YEARS);
    const events = await Calendar.getEventsAsync(ids, from, new Date(Date.now() + 24 * 60 * 60 * 1000));
    return events.filter(e => COPY_NOTE.test((e.notes ?? '').trim())).map(e => e.id);
  } catch {
    return [];
  }
}

/** Deletes these copies. Returns how many could not be deleted. */
export async function deleteSessionCopies(ids: string[]): Promise<number> {
  let failed = 0;
  for (const id of ids) {
    try { await Calendar.deleteEventAsync(id); } catch { failed += 1; }
  }
  return failed;
}

/** Best-effort: adds a completed session as an event in the Anchor calendar. */
export async function addSessionEvent(event: CalendarEvent & { notes?: string }): Promise<void> {
  if (!isCalendarSupported()) return;
  try {
    if (!(await isCalendarSyncEnabled())) return;
    const calendarId = await getOrCreateAnchorCalendarId();
    if (!calendarId) return;
    await Calendar.createEventAsync(calendarId, {
      title: event.title,
      startDate: event.startDate,
      endDate: event.endDate,
      notes: event.notes,
      timeZone: undefined,
    });
  } catch {
    // Best-effort only — never block the session-end flow.
  }
}

/**
 * Events between `start` and `end` across the device's calendars, sorted by
 * start time; Google ones are flagged, or left out if the user turned them
 * off. `excludeAnchor` drops the Anchor calendar (completed sessions
 * written back), for lists that already show the sessions themselves.
 */
export async function getEvents(start: Date, end: Date, opts: { excludeAnchor?: boolean } = {}): Promise<CalendarEvent[]> {
  if (!isCalendarSupported()) return [];
  try {
    if (!(await isCalendarSyncEnabled())) return [];
    const [all, includeGoogle] = await Promise.all([
      Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT),
      isGoogleIncluded(),
    ]);
    const google = googleSourceIds(all);
    logSourcesOnce(all, google);
    const isGoogle = (c: Calendar.Calendar) => google.has(sourceIdOf(c) ?? '');
    const anchorId = opts.excludeAnchor ? await AsyncStorage.getItem(ANCHOR_CAL_ID_KEY) : null;

    const calendars = all.filter(c =>
      (includeGoogle || !isGoogle(c)) &&
      !(opts.excludeAnchor && (c.id === anchorId || c.title === ANCHOR_CAL_NAME)));
    if (calendars.length === 0) return [];
    const googleIds = new Set(calendars.filter(isGoogle).map(c => c.id));

    const events = await Calendar.getEventsAsync(calendars.map(c => c.id), start, end);
    return events
      .map(e => ({
        title: e.title,
        startDate: new Date(e.startDate),
        endDate: new Date(e.endDate),
        allDay: !!e.allDay,
        google: googleIds.has(e.calendarId),
      }))
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  } catch {
    return [];
  }
}

/**
 * Today's events across the device's calendars, sorted by start time. Without the
 * Anchor calendar: its copies of finished sessions stay there after a session is deleted.
 */
export async function getTodayEvents(): Promise<CalendarEvent[]> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return getEvents(start, end, { excludeAnchor: true });
}
