import {
  ArrowDownToLine, ArrowLeft, ArrowRight, Bell, ChartNoAxesColumnIncreasing, Check, ChevronRight, CircleHelp,
  Crosshair, Flame, LocateFixed, LockKeyhole, Map, MapPin, Minus, Plus, RotateCcw, Search, Share2, Smartphone, X, createIcons,
} from 'lucide';
import { HOTZONE_RADIUS_METRES } from './hotzones.js';

export const icon = (name) => '<i data-lucide="' + name + '" aria-hidden="true"></i>';
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

export function paintIcons() {
  createIcons({
    attrs: { 'aria-hidden': 'true', 'stroke-width': '1.8' },
    icons: {
      ArrowDownToLine, ArrowLeft, ArrowRight, Bell, ChartNoAxesColumnIncreasing, Check, ChevronRight, CircleHelp,
      Crosshair, Flame, LocateFixed, LockKeyhole, Map, MapPin, Minus, Plus, RotateCcw, Search, Share2, Smartphone, X,
    },
  });
}

export function button(action, label, glyph, className = 'button button-secondary', options = {}) {
  const { value, disabled } = options;
  return '<button type="button" class="' + className + '" data-action="' + action + '"' +
    (value === undefined ? '' : ' data-value="' + escapeHtml(value) + '"') + (disabled ? ' disabled' : '') +
    '>' + (glyph ? icon(glyph) : '') + '<span>' + label + '</span></button>';
}

export function iconButton(action, label, glyph, className = 'icon-button subtle') {
  return '<button type="button" class="' + className + '" data-action="' + action + '" aria-label="' + label +
    '" title="' + label + '">' + icon(glyph) + '</button>';
}

const counts = new Intl.NumberFormat('en-IN');
export const reportCount = (count) => counts.format(count) + (count === 1 ? ' report' : ' reports');
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dayFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
function when(time) {
  const value = Date.parse(time);
  return Number.isFinite(value) ? dateFormat.format(value) : '';
}
const empty = (message) => '<p class="empty-state">' + message + '</p>';

export function heading(title, label, close = true) {
  return '<div class="panel-heading"><div>' + (label ? '<p class="section-kicker">' + label + '</p>' : '') +
    '<h1 id="panel-title" tabindex="-1">' + title + '</h1></div>' + (close ? iconButton('map', 'Back to map', 'x') : '') + '</div>';
}

export function home({ count, areas, ready, local, loading, label }) {
  const action = button('mark', 'Mark hotspot', 'map-pin', 'button button-hot now-button', { disabled: !ready });
  const scope = local ? 'ON THIS DEVICE' : 'BENGALURU';
  return '<section class="explore-hero"><div class="hero-contours" aria-hidden="true"></div><div class="hero-sun" aria-hidden="true"></div>' +
    '<p class="hero-location">' + icon('map-pin') + 'BENGALURU</p><h1 id="panel-title" tabindex="-1">Put heat on<br />the map.</h1>' +
    '<p class="hero-description">Pin a public place that feels too hot. Each report helps Bengaluru see where heat is affecting people.</p></section>' +
    '<div class="home-action"><div class="phone-head"><p class="section-kicker">' + scope + '</p><h1 id="phone-title" tabindex="-1">' +
    escapeHtml(label || 'Bengaluru') + '</h1></div>' + action + '</div>' +
    '<div class="home-totals"><span>' + icon('flame') + '<strong>' + reportCount(count) + '</strong></span><span>' +
    icon('map') + '<strong>' + counts.format(areas) + (areas === 1 ? ' active area' : ' active areas') + '</strong></span></div>' +
    (!count ? '<p class="home-explainer">' + (loading ? 'Checking for community reports…' : 'Reports appear here as people mark hot places.') + '</p>' : '');
}

export function placement({ label, valid, saving, failure, accuracy, accuracyLimit }) {
  const accuracyNote = Number.isFinite(accuracy) && accuracy > 0
    ? '<p class="pin-accuracy"><strong>Device accuracy: about ' + counts.format(Math.ceil(accuracy)) + ' m.</strong> ' +
      (accuracy > accuracyLimit ? 'Tap the correct spot or drag the pin before submitting.' : 'Move the pin if needed.') + '</p>'
    : '';
  return '<div class="panel-heading"><div><p class="section-kicker">NEW REPORT</p><h1 id="panel-title" tabindex="-1">Mark a hotspot</h1></div>' +
    iconButton('cancel', 'Cancel reporting', 'x') + '</div>' +
    '<p class="panel-description">Drag the pin or tap the map to mark a hot public spot.</p>' +
    '<div class="pin-options"><div class="pin-label">' + icon('map-pin') + '<span id="pin-place">' + escapeHtml(label) + '</span></div>' +
    iconButton('my-pin', 'Move pin to my location', 'locate-fixed') + iconButton('centre-pin', 'Move pin to map centre', 'crosshair') + '</div>' +
    accuracyNote + '<p class="privacy-note">Choose a public spot. You see your exact pin. Others see a nearby point.</p>' +
    '<p id="report-error" class="form-error" role="alert"' + (failure ? '' : ' hidden') + '>' + escapeHtml(failure) + '</p>' +
    button('submit', saving ? 'Saving report…' : 'Submit hotspot', 'check', 'button button-hot full-width', { disabled: saving || !valid });
}

export function detail(item, reports = [], analysis, { demo = false, sample = false } = {}) {
  const latest = when(item.last_reported_at);
  return '<div class="detail-top"><span class="detail-icon ' + (sample ? 'sample-zone-icon' : 'heat-icon') + '">' +
    (sample ? '<span aria-hidden="true">S</span>' : icon('flame')) + '</span>' +
    button('hotspots', 'Back to Hotzones', 'arrow-left', 'button button-small button-secondary') +
    '</div><p class="section-kicker">' + (sample ? 'SAMPLE HOTZONE' : 'HOTZONE') + '</p>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + escapeHtml(item.label) + '</h1>' +
    '<p class="detail-description">' + (sample ? 'Sample reports' : 'Active reports') + ' within ' + HOTZONE_RADIUS_METRES + ' m of this point.' +
    (latest ? ' Last reported on ' + latest + '.' : '') + '</p>' +
    hotzoneActivity(item.count, analysis, sample) +
    (reports.length ? '<h2 class="hotzone-section-title">Reports in this zone</h2>' + nearbyReportList(reports) : '') +
    (demo || sample ? '' : button('mark', 'Mark a hotspot', 'map-pin', 'button button-hot full-width hotzone-mark'));
}

function hotzoneActivity(total, analysis, sample) {
  const metrics = [[sample ? 'Sample reports' : 'Active reports', total]];
  if (analysis) {
    metrics.push(['Last 7 days', analysis.recentCount], ['Days with reports', analysis.activeDays]);
  }
  return '<dl class="hotzone-metrics">' + metrics.map(([label, value]) =>
    '<div><dt>' + label + '</dt><dd>' + counts.format(value) + '</dd></div>').join('') + '</dl>' +
    (analysis?.days.length ? hotzoneChart(analysis.days, sample) : '');
}

function hotzoneChart(days, sample) {
  const peak = Math.max(1, ...days.map(({ count }) => count));
  return '<section class="hotzone-chart"><h2 class="hotzone-section-title">Reports by day</h2>' +
    '<ol class="hotzone-chart-days" aria-label="' + (sample ? 'Sample' : 'Active') + ' reports by day, last 7 days in Bengaluru">' +
    days.map(({ date, count }) =>
      '<li><span class="sr-only">' + reportCount(count) + ' on ' + when(date) + '</span>' +
      '<span class="hotzone-day-count" aria-hidden="true">' + counts.format(count) + '</span>' +
      '<span class="hotzone-day-track" aria-hidden="true"><span class="hotzone-day-bar" style="--bar-height:' +
      (count / peak * 100) + '%"></span></span>' +
      '<span class="hotzone-day-label" aria-hidden="true">' + dayFormat.format(Date.parse(date)) + '</span></li>'
    ).join('') + '</ol></section>';
}

export function clusterDetail({ reports }) {
  const sampleCount = reports.filter((report) => report.sample).length;
  return '<div class="detail-top"><span class="detail-icon heat-icon">' + icon('map-pin') + '</span>' +
    iconButton('map', 'Close nearby reports', 'x') + '</div>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">Nearby reports</h1>' +
    '<p class="detail-meta">' + reportCount(reports.length) + ' grouped at this map location</p>' +
    (sampleCount ? '<p class="detail-description">Includes ' + counts.format(sampleCount) +
      (sampleCount === 1 ? ' sample report.' : ' sample reports.') + '</p>' : '') +
    nearbyReportList(reports);
}

export function reportDetail(item, { demo = false, sample = item.sample } = {}) {
  const date = when(item.reportedOn);
  const point = sample ? 'This example shows where a report would appear.' : item.isOwn ? 'This marker shows your saved pin.' : item.precise
    ? 'This marker is near the reported spot.' : 'This marker shows the centre of the reporting area.';
  return '<div class="detail-top"><span class="detail-icon heat-icon">' + icon('map-pin') + '</span>' +
    iconButton('map', 'Close hotspot report', 'x') + '</div><p class="section-kicker">' +
    (demo || sample ? 'SAMPLE HOTSPOT REPORT' : item.isOwn ? 'YOUR HOTSPOT REPORT' : 'HOTSPOT REPORT') + '</p>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + escapeHtml(item.label) + '</h1>' +
    (date ? '<p class="detail-meta">Reported ' + date + '</p>' : '') +
    '<p class="detail-description">' + point + '</p>' +
    (demo || sample ? '' : button('mark', 'Mark a hotspot', 'map-pin', 'button button-hot full-width'));
}

function hotspotRow(item, type) {
  const status = when(item.last_reported_at);
  return '<li><button class="item-button" type="button" data-action="' + type + '" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon heat-icon">' + icon('flame') + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (type === 'resolve' ? escapeHtml(item.id) + (status ? ' · ' : '') : '') + status + '</small></span>' +
    '<span class="rank-total">' + reportCount(item.count) + '</span>' + icon('chevron-right') + '</button></li>';
}

function hotzoneRow(item, analysis, sample = false) {
  return '<li><button class="item-button hotzone-row' + (sample ? ' sample-zone-row' : '') +
    '" type="button" data-action="open-hotspot" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon ' + (sample ? 'sample-zone-icon' : 'heat-icon') + '">' +
    (sample ? '<span aria-hidden="true">S</span>' : icon('flame')) + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (analysis ? reportCount(analysis.recentCount) + ' in the last 7 days' : when(item.last_reported_at)) + '</small></span>' +
    '<span class="hotzone-row-total"><strong>' + counts.format(item.count) + '</strong><small>' +
    (sample ? 'Sample' : 'active') + '</small></span>' +
    icon('chevron-right') + '</button></li>';
}

function reportRow(item) {
  const date = when(item.reportedOn);
  const location = item.precise || item.isOwn ? 'Reported spot' : 'Approximate area';
  return '<li><button type="button" class="item-button report-list-button" data-action="open-report" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon heat-icon">' + icon('map-pin') + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (item.sample ? 'Sample report · ' : '') + (date ? date + ' · ' : '') + location + '</small></span>' +
    (item.isOwn ? '<span class="own-report">Your report</span>' : '') + icon('chevron-right') + '</button></li>';
}

function nearbyReportList(reports) {
  return '<ul class="item-list" aria-label="Reports at this location">' + reports.map(reportRow).join('') + '</ul>';
}

function hotspotTab(tab, value, label, total) {
  return '<button type="button" class="hotspot-tab" data-action="hotspot-tab" data-value="' + value + '" aria-pressed="' + (tab === value) + '">' +
    '<span>' + label + '</span><span class="hotspot-tab-count" aria-hidden="true">' + counts.format(total) + '</span></button>';
}

export function hotspots({
  reports, zones, analyses, hasExport, minimumReports, tab, local, loading, loadError, demo,
  sampleZones = [], samplesEnabled = false,
}) {
  const showZones = tab === 'zones';
  const visibleSamples = samplesEnabled && !demo ? sampleZones : [];
  const sampleToggle = showZones && !demo
    ? '<button class="sample-toggle" type="button" data-action="toggle-samples" aria-pressed="' + samplesEnabled + '">' +
      '<span>Show sample zones</span><span class="sample-toggle-track" aria-hidden="true"></span></button>'
    : '';
  const items = showZones ? zones : reports;
  const copy = showZones
    ? 'Hotzones rank areas with ' + minimumReports + ' or more active reports within ' + HOTZONE_RADIUS_METRES + ' m, highest count first. Nearby zones can share reports.'
    : demo ? 'Individual sample reports, newest first.' : local ? 'Active reports saved on this device.' : 'Individual active reports, newest first.';
  const emptyCopy = showZones ? 'No areas have ' + minimumReports + ' active reports yet.' : 'No hotspots have been reported yet.';

  return heading('Hotspots', demo ? 'BENGALURU DEMO' : local ? 'ON THIS DEVICE' : 'COMMUNITY REPORTS') +
    '<div class="hotspot-segments" role="group" aria-label="Hotspot view">' +
    hotspotTab(tab, 'reports', 'All reports', reports.length) +
    hotspotTab(tab, 'zones', 'Hotzones', zones.length + visibleSamples.length) + '</div>' +
    '<p class="panel-description hotspot-section-intro">' + copy + '</p>' +
    sampleToggle +
    (loadError ? '<p class="form-error" role="status">' + escapeHtml(loadError) + '</p>' : '') +
    (items.length ? (showZones ? '<ol class="item-list" aria-label="Hotzones">' +
      zones.map((item) => hotzoneRow(item, analyses?.get(item.id))).join('') + '</ol>' :
      '<ul class="item-list" aria-label="Active reports">' + reports.map(reportRow).join('') + '</ul>') :
      loading ? '<p class="empty-state" role="status">Checking for community reports…</p>' : loadError ? '' : empty(emptyCopy)) +
    (showZones && visibleSamples.length
      ? '<section class="sample-zones"><h2 class="hotzone-section-title">Sample zones</h2>' +
        '<p class="privacy-note">Marked S on the map and excluded from CSV exports.</p><ul class="item-list" aria-label="Sample zones">' +
        visibleSamples.map((item) => hotzoneRow(item, analyses?.get(item.id), true)).join('') + '</ul></section>'
      : '') +
    (hasExport ? '<div class="export-action"><div class="export-buttons">' +
    button('export', showZones ? 'Download Hotzones CSV' : 'Download hotspot CSV', 'arrow-down-to-line', 'button button-primary full-width') +
    button('share', 'Share CSV', 'share-2', 'button button-secondary full-width') + '</div>' +
    '<p class="privacy-note">' + (showZones
      ? 'Includes zone centres, report counts and seven-day activity. A report can count in overlapping zones.'
      : 'Share this summary with government teams. It contains area centres and counts.') + '</p></div>' : '');
}

export function activity({ reports, notifications, local, push, areaAt, loadError }) {
  const unread = notifications.some((row) => !row.read_at);
  const updates = notifications.map((row) => '<li class="update-row"><span class="item-icon shade-icon">' + icon('check') + '</span>' +
    '<div><strong>Hotspot resolved</strong><small>' + when(row.created_at) + '</small><p>' + escapeHtml(row.note) + '</p></div></li>').join('');
  const entries = reports.map((row) => {
    const status = row.resolved_at ? 'Resolved' : row.error ? 'Needs retry' : row.pending ? 'Waiting to sync' : local ? 'On this device' : 'Active';
    return '<li class="update-row"><span class="item-icon ' + (row.resolved_at ? 'shade-icon' : 'heat-icon') + '">' + icon(row.resolved_at ? 'check' : 'map-pin') +
      '</span><div><strong>' + escapeHtml(areaAt([Number(row.longitude), Number(row.latitude)])) + '</strong><small>' +
      when(row.created_at) + ' · ' + status + '</small></div></li>';
  }).join('');
  const alertCopy = {
    unavailable: 'Phone alerts become available when the project enables them. Updates will still appear here.',
    unsupported: 'Install ShadeRoute on a supported phone to enable device alerts.',
    blocked: 'Allow ShadeRoute notifications in your device settings to enable phone alerts.',
  }[push];
  return heading('My activity', 'YOUR REPORTS & UPDATES') +
    (loadError ? '<p class="form-error" role="status">' + escapeHtml(loadError) + '</p>' : '') +
    '<section class="activity-block"><div class="section-title"><h2>Updates</h2>' +
    (unread ? button('read', 'Mark all read', '', 'button button-small button-secondary') : '') +
    '</div>' + (updates ? '<ul class="item-list">' + updates + '</ul>' : empty('Resolution updates for your reports will appear here.')) +
    (local ? '<p class="privacy-note">Connect shared reporting to receive resolution updates.</p>' :
      push === 'on' ? button('push-off', 'Turn off phone alerts', 'bell', 'button button-secondary full-width') :
      alertCopy ? '<p class="privacy-note">' + alertCopy + '</p>' :
      button('push-on', 'Enable phone alerts', 'bell', 'button button-secondary full-width')) + '</section>' +
    '<section class="activity-block"><h2>Your hotspot reports</h2>' + (entries ? '<ul class="item-list">' + entries + '</ul>' :
    empty('Your reports will appear here after you mark a hotspot.')) + '</section>';
}

export function information(local) {
  return heading('About ShadeRoute', 'BENGALURU') +
    '<p class="panel-description">ShadeRoute gathers residents’ reports of felt heat at public places. Browse individual reports and find zones where people repeatedly report heat.</p>' +
    (local ? '<div class="empty-state">Reports are saved in this browser. Shared maps and resolution updates are available after the database is connected.</div>' : '') +
    '<div class="about-actions">' + button('install', 'Install ShadeRoute', 'smartphone', 'button button-primary full-width') +
    button('admin', 'Project admin', 'lock-keyhole', 'button button-secondary full-width') + '</div>' +
    '<p class="privacy-note">When a project administrator records a confirmed action, the affected area leaves the active map. Reporters receive an update in My Activity.</p>';
}

export function adminView({ local, signedIn, rows, notice, retryId }) {
  if (local) return heading('Project admin', 'RESOLUTION WORKSPACE') + empty('Connect the shared database to enable project admin tools.');
  if (!signedIn) return heading('Project admin', 'SIGN IN') +
    '<form id="admin-form"><label class="field">Email<input name="email" type="email" autocomplete="username" required /></label>' +
    '<label class="field">Password<input name="password" type="password" autocomplete="current-password" required /></label>' +
    '<p id="admin-error" class="form-error" role="alert"></p><button type="submit" class="button button-primary full-width">Sign in</button></form>';
  return heading('Resolve hotspots', 'PROJECT ADMIN') +
    '<p class="panel-description">Select an area after confirming what action was taken there.</p>' +
    (notice ? '<p class="admin-notice" role="status">' + escapeHtml(notice) + '</p>' : '') +
    (retryId ? button('retry-push', 'Retry pending phone alerts', 'bell', 'button button-secondary full-width', { value: retryId }) : '') +
    (rows.length ? '<ul class="item-list">' + rows.map((row) => hotspotRow(row, 'resolve')).join('') : empty('There are no active hotspots to resolve.')) +
    '<div class="about-actions">' + button('admin-out', 'Sign out', 'lock-keyhole', 'button button-secondary full-width') + '</div>';
}
