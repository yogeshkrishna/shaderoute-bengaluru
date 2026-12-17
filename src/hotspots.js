import { CITY_BOUNDS, neighborhoodAt } from './places.js';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
export const shared = Boolean(url?.trim() && key?.trim());
const deviceKey = 'shaderoute:v3:device-reports';
const queueKey = `shaderoute:v3:queue:${url || 'local'}`;
let clients;
let guestSignIn;
let queueRun;

const kindOf = (row) => row.kind ?? 'hot';

function missingRpc(error) {
  return ['PGRST202', '42883'].includes(error.code);
}

export function isCityPosition(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
    && point[0] >= CITY_BOUNDS[0] && point[0] <= CITY_BOUNDS[2]
    && point[1] >= CITY_BOUNDS[1] && point[1] <= CITY_BOUNDS[3];
}

export const neighborhood = neighborhoodAt;

function readRows(storageKey) {
  try {
    const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}

function writeRows(storageKey, rows) {
  localStorage.setItem(storageKey, JSON.stringify(rows));
}

function timedFetch(input, init) {
  const timeout = AbortSignal.timeout(9000);
  const signal = init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
  return fetch(input, { ...init, signal });
}

export async function connections() {
  if (!shared) throw new Error('Connect Supabase to use shared reporting and admin tools.');
  clients ||= import('@supabase/supabase-js').then(({ createClient }) => {
    const create = (role) => createClient(url.trim(), key.trim(), {
      global: { fetch: timedFetch }, auth: { storageKey: `shaderoute-v3-${role}-${new URL(url.trim()).host}`, detectSessionInUrl: false },
    });
    return { guest: create('resident'), admin: create('admin') };
  });
  return clients;
}

async function rpc(client, name, args) {
  const { data, error, status } = await client.rpc(name, args);
  if (error) throw Object.assign(new Error(error.message || 'ShadeRoute could not reach the database.'), { code: error.code, status });
  return data;
}

export async function guestClient(create = false) {
  const { guest } = await connections();
  const { data: { session }, error } = await guest.auth.getSession();
  if (session) return guest;
  if (!create) return null;
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  guestSignIn ||= guest.auth.signInAnonymously().then(({ error: signInError }) => {
    if (signInError) throw signInError;
    return guest;
  }).finally(() => { guestSignIn = null; });
  return guestSignIn;
}

function cellFor([lng, lat]) {
  const x = Math.min(274, Math.floor((Math.round(lng * 1e6) - 77_350_000) / 2000));
  const y = Math.min(274, Math.floor((Math.round(lat * 1e6) - 12_700_000) / 2000));
  return { cell_id: `${x}:${y}`, longitude: (77_351 + x * 2) / 1000, latitude: (12_701 + y * 2) / 1000 };
}

function fromCell(row) {
  const coordinates = [Number(row.longitude), Number(row.latitude)];
  return { ...row, id: row.cell_id, coordinates, count: Number(row.report_count), label: neighborhood(coordinates) };
}

export async function activeHotspots() {
  const rows = shared ? await rpc((await connections()).guest, 'hotspot_active') || []
    : readRows(deviceKey).filter((row) => kindOf(row) === 'hot')
      .map((row) => ({ ...cellFor(row.coordinates), report_count: 1, first_reported_at: row.createdAt, last_reported_at: row.createdAt }));
  return rows.map(fromCell).sort((a, b) => b.count - a.count || b.last_reported_at.localeCompare(a.last_reported_at));
}

const reportDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

async function fetchPublicReports(guest, name) {
  const pageSize = 500;
  const rows = new Map();
  for (let offset = 0; ; offset += pageSize) {
    const { data, error, status } = await guest.rpc(name).range(offset, offset + pageSize - 1);
    if (error) throw Object.assign(new Error(error.message || 'ShadeRoute could not load the shared reports.'), { code: error.code, status });
    for (const row of data || []) rows.set(row.report_id, row);
    if (!data || data.length < pageSize) return [...rows.values()];
  }
}

async function sharedPublicReports() {
  const { guest } = await connections();
  try {
    return await fetchPublicReports(guest, 'hotspot_public_report_pins');
  } catch (error) {
    if (!missingRpc(error)) throw error;
    return fetchPublicReports(guest, 'hotspot_public_reports');
  }
}

export async function activePublicReports() {
  const rows = shared ? await sharedPublicReports()
    : readRows(deviceKey).map((row) => ({
      report_id: row.id, cell_id: cellFor(row.coordinates).cell_id, longitude: row.coordinates[0],
      latitude: row.coordinates[1], precise: true, kind: kindOf(row), reported_on: reportDay.format(new Date(row.createdAt)),
    })).reverse();
  return rows.map((row) => {
    const coordinates = [Number(row.longitude), Number(row.latitude)];
    return { id: row.report_id, cellId: row.cell_id, coordinates, kind: kindOf(row),
      precise: row.precise, reportedOn: row.reported_on, label: neighborhood(coordinates) };
  });
}

export function reportsForMap(publicRows, personalRows) {
  const rows = new Map(publicRows.map((row) => [row.id, { ...row, kind: kindOf(row) }]));
  for (const own of personalRows) {
    if (own.resolved_at) { rows.delete(own.id); continue; }
    if (own.pending) continue;
    const coordinates = [Number(own.longitude), Number(own.latitude)];
    if (!isCityPosition(coordinates)) continue;
    const row = rows.get(own.id);
    rows.set(own.id, {
      ...row, id: own.id, cellId: own.cell_id ?? row?.cellId ?? cellFor(coordinates).cell_id,
      coordinates, kind: own.kind ?? row?.kind ?? 'hot', precise: true, isOwn: true, label: neighborhood(coordinates),
      reportedOn: row?.reportedOn ?? reportDay.format(new Date(own.created_at)),
    });
  }
  return [...rows.values()].sort((a, b) => b.reportedOn.localeCompare(a.reportedOn));
}

function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function publish(row) {
  const guest = await guestClient(true);
  const values = { p_id: row.id, p_lng: row.coordinates[0], p_lat: row.coordinates[1], p_note: '' };
  if (kindOf(row) === 'cool') {
    try {
      return await rpc(guest, 'hotspot_submit_report', { ...values, p_share_pin: true, p_kind: 'cool' });
    } catch (error) {
      if (missingRpc(error)) throw new Error('Cool spot reports are unavailable until the shared database is updated.');
      throw error;
    }
  }
  return rpc(guest, 'hotspot_submit', row.sharePin ? { ...values, p_share_pin: true } : values);
}

function retryable(error) {
  return !navigator.onLine || error.status === 0 || error.status >= 500 || /failed to fetch|network|timeout|abort/i.test(error.message || '');
}

export async function submitHotspot(point, idempotencyKey, kind = 'hot') {
  if (!['hot', 'cool'].includes(kind)) throw new Error('Choose a hot or cool spot.');
  if (!isCityPosition(point)) throw new Error('Move your pin to a location within Bengaluru.');
  const coordinates = [...point];
  const row = { id: idempotencyKey, coordinates, kind, createdAt: new Date().toISOString(), sharePin: true };
  const cell = cellFor(coordinates);
  const sameCellAndKind = (item) => kindOf(item) === kind && cellFor(item.coordinates).cell_id === cell.cell_id;
  if (!shared) {
    const rows = readRows(deviceKey);
    const receipt = rows.find((item) => item.id === row.id);
    if (receipt && kindOf(receipt) !== kind) throw new Error('This report ID is unavailable.');
    const previous = receipt || rows.find(sameCellAndKind);
    if (previous) return { status: 'already_reported', id: previous.id, kind, cell_id: cellFor(previous.coordinates).cell_id };
    writeRows(deviceKey, [...rows, row]);
    return { status: 'created', id: row.id, kind, cell_id: cell.cell_id, created_at: row.createdAt };
  }
  try {
    if (!navigator.onLine) throw new Error('You’re offline.');
    return { ...await publish(row), kind };
  } catch (error) {
    if (!retryable(error)) throw error;
    const queue = readRows(queueKey);
    const receipt = queue.find((item) => item.id === row.id);
    if (receipt && kindOf(receipt) !== kind) throw new Error('This report ID is unavailable.');
    const previous = receipt || queue.find(sameCellAndKind);
    if (!previous) writeRows(queueKey, [...queue, row]);
    return { status: 'pending', kind, cell_id: cellFor(previous?.coordinates ?? coordinates).cell_id };
  }
}

export const newHotspotId = requestId;

export function flushQueue() {
  if (!shared || !navigator.onLine) return Promise.resolve();
  queueRun ||= (async () => {
    for (const row of readRows(queueKey).filter((item) => !item.error).slice(0, 12)) {
      try {
        await publish(row);
        writeRows(queueKey, readRows(queueKey).filter((item) => item.id !== row.id));
      } catch (error) {
        if (retryable(error) || /rate|limit|too many/i.test(error.message)) break;
        writeRows(queueKey, readRows(queueKey).map((item) => item.id === row.id ? { ...item, error: true } : item));
      }
    }
  })().finally(() => { queueRun = null; });
  return queueRun;
}

async function sharedMyReports(guest) {
  try {
    return await rpc(guest, 'hotspot_my_reports');
  } catch (error) {
    if (!missingRpc(error)) throw error;
    return rpc(guest, 'hotspot_mine');
  }
}

export async function myActivity() {
  const ownRow = ({ id, coordinates, kind = 'hot', createdAt, error }, pending = false) => ({
    id, longitude: coordinates[0], latitude: coordinates[1], created_at: createdAt, kind, pending, error,
  });
  if (!shared) return { reports: readRows(deviceKey).map((row) => ownRow(row)).reverse(), notifications: [] };
  const pending = readRows(queueKey).map((row) => ownRow(row, true)).reverse();
  const guest = navigator.onLine ? await guestClient() : null;
  if (!guest) return { reports: pending, notifications: [] };
  const [reports, notifications] = await Promise.all([sharedMyReports(guest), rpc(guest, 'hotspot_notifications')]);
  const published = new Set((reports || []).map((report) => report.id));
  return { reports: [...pending.filter((report) => !published.has(report.id)),
    ...(reports || []).map((report) => ({ ...report, kind: kindOf(report) }))], notifications: notifications || [] };
}

export async function markNotificationsRead() {
  const guest = await guestClient();
  if (guest) await rpc(guest, 'hotspot_mark_read', { p_notification_id: null });
}

export async function adminClient() {
  if (!shared) return null;
  const { admin } = await connections();
  const { data: { session } } = await admin.auth.getSession();
  return session && await rpc(admin, 'hotspot_is_admin') ? admin : null;
}

export async function adminSignIn(email, password) {
  const { admin } = await connections();
  const { error } = await admin.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (await rpc(admin, 'hotspot_is_admin')) return admin;
  await admin.auth.signOut({ scope: 'local' });
  throw new Error('This account has not been granted hotspot admin access.');
}

export async function adminSignOut() {
  const { admin } = await connections();
  await admin.auth.signOut({ scope: 'local' });
}

export async function closeHotspot(cell, note) {
  const admin = await adminClient();
  if (!admin) throw new Error('Sign in as a project admin.');
  return rpc(admin, 'hotspot_resolve', { p_cell_id: cell.id, p_note: note.trim(), p_expected_first_reported_at: cell.first_reported_at });
}

export function hotspotCsv(rows) {
  const header = 'Area,Cell ID,Approximate latitude,Approximate longitude,Active reports,First reported UTC,Last reported UTC';
  return [header, ...rows.map((row) => [row.label, row.id, row.coordinates[1].toFixed(3), row.coordinates[0].toFixed(3), row.count, row.first_reported_at, row.last_reported_at].join(','))].join('\r\n');
}
