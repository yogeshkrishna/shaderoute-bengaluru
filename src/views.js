import {
  ArrowDownToLine, ArrowLeft, ArrowRight, Bell, ChartNoAxesColumnIncreasing, Check, ChevronRight, CircleHelp,
  Crosshair, Flame, LocateFixed, LockKeyhole, Map, MapPin, Minus, Plus, RotateCcw, Search, Share2, Smartphone, Snowflake, TreeDeciduous, X, createIcons,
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
      Crosshair, Flame, LocateFixed, LockKeyhole, Map, MapPin, Minus, Plus, RotateCcw, Search, Share2, Smartphone, Snowflake, TreeDeciduous, X,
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

const heatLabels = {
  spot: 'hotspot', spotTitle: 'Hotspot', spots: 'Hotspots',
  zone: 'Hotzone', zones: 'Hotzones', icon: 'flame', color: 'heat-icon', button: 'button-hot',
};
const coolLabels = {
  spot: 'cool spot', spotTitle: 'Cool spot', spots: 'Cool spots',
  zone: 'Coolzone', zones: 'Coolzones', icon: 'snowflake', color: 'cool-icon', button: 'button-cool',
};
const labelsFor = (kind) => kind === 'cool' ? coolLabels : heatLabels;

export function heading(title, label, close = true) {
  return '<div class="panel-heading"><div>' + (label ? '<p class="section-kicker">' + label + '</p>' : '') +
    '<h1 id="panel-title" tabindex="-1">' + title + '</h1></div>' + (close ? iconButton('map', 'Back to map', 'x') : '') + '</div>';
}

export function home({ count, areas, ready, local, loading, label, kind = 'hot' }) {
  const words = labelsFor(kind);
  const cool = kind === 'cool';
  const action = button('mark', 'Mark ' + words.spot, 'map-pin', 'button now-button ' + words.button, { disabled: !ready });
  const alternate = cool
    ? button('report-kind', 'Show hotspots', 'flame', 'button button-small button-secondary cool-home-action', { value: 'hot' })
    : button('mark-cool', 'Report a cool spot', 'snowflake',
      'button button-small button-secondary cool-home-action', { disabled: !ready });
  const scope = local ? 'ON THIS DEVICE' : 'BENGALURU';
  const hero = cool ? 'Find cooler<br />places.' : 'Put heat on<br />the map.';
  const description = cool
    ? 'Pin a public place that feels cooler or offers shade.'
    : 'Pin a public place that feels too hot. Each report helps Bengaluru see where heat is affecting people.';
  return '<section class="explore-hero"><div class="hero-contours" aria-hidden="true"></div><div class="hero-sun" aria-hidden="true"></div>' +
    '<p class="hero-location">' + icon('map-pin') + 'BENGALURU</p><h1 id="panel-title" tabindex="-1">' + hero + '</h1>' +
    '<p class="hero-description">' + description + '</p></section>' +
    '<div class="home-action"><div class="phone-head"><p class="section-kicker">' + scope + '</p><h1 id="phone-title" tabindex="-1">' +
    escapeHtml(label || 'Bengaluru') + '</h1></div>' + action + '</div>' +
    '<div class="home-totals ' + (cool ? 'cool-home-totals' : '') + '"><span>' + icon(words.icon) + '<strong>' + reportCount(count) + '</strong></span><span>' +
    icon('map') + '<strong>' + counts.format(areas) + (areas === 1 ? ' active area' : ' active areas') + '</strong></span></div>' +
    (!count ? '<p class="home-explainer">' + (loading ? 'Checking for community reports…' : 'Reports appear here as people mark ' +
      (cool ? 'cool places.' : 'hot places.')) + '</p>' : '') + alternate;
}

export function hotzoneMapView({ count, kind = 'hot' }) {
  const words = labelsFor(kind);
  const summary = counts.format(count) + ' ' + (count === 1 ? words.zone : words.zones);
  return '<section class="hotzone-map-panel"><h1 id="panel-title" tabindex="-1">Bengaluru ' + words.zones + '</h1>' +
    '<p>' + summary + '</p>' +
    '<div class="hotzone-map-buttons">' +
    button('show-hotzone-list', words.zone + ' list', 'chart-no-axes-column-increasing', 'button button-small button-primary') +
    button('show-report-map', 'Show report pins', 'map-pin', 'button button-small button-secondary') + '</div></section>';
}

export function placement({ label, valid, saving, failure, accuracy, accuracyLimit, kind = 'hot' }) {
  const words = labelsFor(kind);
  const instruction = kind === 'cool' ? 'Drag the pin or tap a cool or shaded public spot.' : 'Drag the pin or tap the map to mark a hot public spot.';
  const accuracyNote = Number.isFinite(accuracy) && accuracy > 0
    ? '<p class="pin-accuracy"><strong>Device accuracy: about ' + counts.format(Math.ceil(accuracy)) + ' m.</strong> ' +
      (accuracy > accuracyLimit ? 'Tap the correct spot or drag the pin before submitting.' : 'Move the pin if needed.') + '</p>'
    : '';
  return '<div class="panel-heading"><div><p class="section-kicker">NEW REPORT</p><h1 id="panel-title" tabindex="-1">Mark a ' + words.spot + '</h1></div>' +
    iconButton('cancel', 'Cancel reporting', 'x') + '</div>' +
    '<p class="panel-description">' + instruction + '</p>' +
    '<div class="pin-options"><div class="pin-label">' + icon('map-pin') + '<span id="pin-place">' + escapeHtml(label) + '</span></div>' +
    iconButton('my-pin', 'Move pin to my location', 'locate-fixed') + iconButton('centre-pin', 'Move pin to map centre', 'crosshair') + '</div>' +
    accuracyNote + '<p class="privacy-note">Choose a public spot. You see your exact pin. Others see a nearby point.</p>' +
    '<p id="report-error" class="form-error" role="alert"' + (failure ? '' : ' hidden') + '>' + escapeHtml(failure) + '</p>' +
    button('submit', saving ? 'Saving report…' : 'Submit ' + words.spot, 'check', 'button full-width ' + words.button, { disabled: saving || !valid });
}

export function detail(item, reports = [], analysis, { kind = item.kind, backLabel } = {}) {
  const words = labelsFor(kind);
  const latest = when(item.last_reported_at);
  return '<section class="' + (kind === 'cool' ? 'cool-zone-detail' : '') + '"><div class="detail-top">' +
    '<span class="detail-icon ' + words.color + '">' + icon(words.icon) + '</span>' +
    button('close-detail', backLabel || 'Back to ' + words.zones, 'arrow-left', 'button button-small button-secondary') +
    '</div><p class="section-kicker">' + words.zone.toUpperCase() + '</p>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + escapeHtml(item.label) + '</h1>' +
    '<p class="detail-description">Active reports within ' + HOTZONE_RADIUS_METRES + ' m of this point.' +
    (latest ? ' Last reported on ' + latest + '.' : '') + '</p>' +
    hotzoneActivity(item.count, analysis) +
    (reports.length ? '<h2 class="hotzone-section-title">Reports in this zone</h2>' + nearbyReportList(reports) : '') +
    button('mark', 'Mark a ' + words.spot, 'map-pin', 'button full-width hotzone-mark ' + words.button) + '</section>';
}

function hotzoneActivity(total, analysis) {
  const metrics = [['Active reports', total]];
  if (analysis) {
    metrics.push(['Last 7 days', analysis.recentCount], ['Days with reports', analysis.activeDays]);
  }
  return '<dl class="hotzone-metrics">' + metrics.map(([label, value]) =>
    '<div><dt>' + label + '</dt><dd>' + counts.format(value) + '</dd></div>').join('') + '</dl>' +
    (analysis?.days.length ? hotzoneChart(analysis.days) : '');
}

function hotzoneChart(days) {
  const peak = Math.max(1, ...days.map(({ count }) => count));
  return '<section class="hotzone-chart"><h2 class="hotzone-section-title">Reports by day</h2>' +
    '<ol class="hotzone-chart-days" aria-label="Active reports by day, last 7 days in Bengaluru">' +
    days.map(({ date, count }) =>
      '<li><span class="sr-only">' + reportCount(count) + ' on ' + when(date) + '</span>' +
      '<span class="hotzone-day-count" aria-hidden="true">' + counts.format(count) + '</span>' +
      '<span class="hotzone-day-track" aria-hidden="true"><span class="hotzone-day-bar" style="--bar-height:' +
      (count / peak * 100) + '%"></span></span>' +
      '<span class="hotzone-day-label" aria-hidden="true">' + dayFormat.format(Date.parse(date)) + '</span></li>'
    ).join('') + '</ol></section>';
}

export function clusterDetail({ reports, kind: groupKind }, { kind = groupKind ?? reports[0]?.kind, backLabel } = {}) {
  const words = labelsFor(kind);
  const title = kind === 'cool' ? 'Nearby cool spots' : 'Nearby reports';
  return '<div class="detail-top"><span class="detail-icon ' + words.color + '">' + icon('map-pin') + '</span>' +
    detailBack(backLabel, 'Close ' + title.toLowerCase()) + '</div>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + title + '</h1>' +
    '<p class="detail-meta">' + reportCount(reports.length) + ' grouped at this map location</p>' +
    nearbyReportList(reports);
}

function detailBack(backLabel, closeLabel) {
  return backLabel ? button('close-detail', backLabel, 'arrow-left', 'button button-small button-secondary')
    : iconButton('close-detail', closeLabel, 'x');
}

export function reportDetail(item, { backLabel } = {}) {
  const words = labelsFor(item.kind);
  const date = when(item.reportedOn);
  const point = item.isOwn ? 'This marker shows your saved pin.' : item.precise
    ? 'This marker is near the reported spot.' : 'This marker shows the centre of the reporting area.';
  return '<div class="detail-top"><span class="detail-icon ' + words.color + '">' + icon('map-pin') + '</span>' +
    detailBack(backLabel, 'Close ' + words.spot + ' report') + '</div><p class="section-kicker">' +
    (item.isOwn ? 'YOUR ' : '') + words.spot.toUpperCase() + ' REPORT</p>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + escapeHtml(item.label) + '</h1>' +
    (date ? '<p class="detail-meta">Reported ' + date + '</p>' : '') +
    '<p class="detail-description">' + point + '</p>' +
    button('mark', 'Mark a ' + words.spot, 'map-pin', 'button full-width ' + words.button);
}

export function coolPlaceDetail(place, { backLabel, ready }) {
  return '<div class="detail-top"><span class="detail-icon shade-icon">' + icon('tree-deciduous') + '</span>' +
    detailBack(backLabel, 'Close shaded place') + '</div><p class="section-kicker">PUBLIC SHADE</p>' +
    '<h1 id="panel-title" class="detail-title" tabindex="-1">' + escapeHtml(place.name) + '</h1>' +
    '<p class="detail-meta">' + escapeHtml(place.area) + '</p>' +
    '<p class="detail-description">' + escapeHtml(place.description) + '</p>' +
    '<p class="privacy-note">Shade varies by time of day. ' +
    '<a class="cool-place-source" href="' + escapeHtml(place.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
    escapeHtml(place.sourceName) + '</a></p>' +
    button('report-cool-place', 'Report a cool spot here', 'map-pin', 'button button-cool full-width hotzone-mark', { disabled: !ready });
}

function shadedPlaces(places) {
  if (!places.length) return '';
  return '<section class="cool-place-section" aria-labelledby="cool-places-title"><div class="cool-place-header">' +
    '<h2 id="cool-places-title">Shaded public places</h2>' +
    button('show-cool-place-map', 'View on map', 'map', 'button button-small button-secondary') + '</div>' +
    '<ul class="item-list" aria-label="Shaded public places">' + places.map((place) =>
      '<li><button type="button" class="item-button cool-place-row" data-action="open-cool-place" data-value="' + escapeHtml(place.id) + '">' +
      '<span class="item-icon shade-icon">' + icon('tree-deciduous') + '</span><span class="item-copy"><strong>' +
      escapeHtml(place.name) + '</strong><small>' + escapeHtml(place.area) + '</small></span>' + icon('chevron-right') + '</button></li>'
    ).join('') + '</ul></section>';
}

function hotspotRow(item, type) {
  const status = when(item.last_reported_at);
  const words = labelsFor(item.kind);
  return '<li><button class="item-button" type="button" data-action="' + type + '" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon ' + words.color + '">' + icon(words.icon) + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (type === 'resolve' ? escapeHtml(item.id) + (status ? ' · ' : '') : '') + status + '</small></span>' +
    '<span class="rank-total">' + reportCount(item.count) + '</span>' + icon('chevron-right') + '</button></li>';
}

function hotzoneRow(item, analysis, kind) {
  const words = labelsFor(kind);
  return '<li><button class="item-button hotzone-row' + (kind === 'cool' ? ' cool-zone-row' : '') +
    '" type="button" data-action="open-hotspot" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon ' + words.color + '">' +
    icon(words.icon) + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (analysis ? reportCount(analysis.recentCount) + ' in the last 7 days' : when(item.last_reported_at)) + '</small></span>' +
    '<span class="hotzone-row-total"><strong>' + counts.format(item.count) + '</strong><small>active</small></span>' +
    icon('chevron-right') + '</button></li>';
}

function reportRow(item) {
  const date = when(item.reportedOn);
  const location = item.precise || item.isOwn ? 'Reported spot' : 'Approximate area';
  const words = labelsFor(item.kind);
  return '<li><button type="button" class="item-button report-list-button" data-action="open-report" data-value="' + escapeHtml(item.id) + '">' +
    '<span class="item-icon ' + words.color + '">' + icon('map-pin') + '</span><span class="item-copy"><strong>' + escapeHtml(item.label) +
    '</strong><small>' + (date ? date + ' · ' : '') + location + '</small></span>' +
    (item.isOwn ? '<span class="own-report">Your report</span>' : '') + icon('chevron-right') + '</button></li>';
}

function nearbyReportList(reports) {
  return '<ul class="item-list" aria-label="Reports at this location">' + reports.map(reportRow).join('') + '</ul>';
}

function hotspotTab(tab, value, label, total) {
  return '<button type="button" class="hotspot-tab" data-action="hotspot-tab" data-value="' + value + '" aria-pressed="' + (tab === value) + '">' +
    '<span>' + label + '</span><span class="hotspot-tab-count" aria-hidden="true">' + counts.format(total) + '</span></button>';
}

function reportKindSelector(currentKind, kind, label, glyph) {
  return '<button type="button" class="report-kind-button" data-action="report-kind" data-value="' + kind +
    '" aria-pressed="' + (currentKind === kind) + '">' + icon(glyph) + '<span>' + label + '</span></button>';
}

export function hotspots({
  reports, zones, analyses, hasExport, minimumReports, tab, local, loading, loadError, kind = 'hot', places = [],
}) {
  const words = labelsFor(kind);
  const showZones = tab === 'zones';
  const items = showZones ? zones : reports;
  const copy = showZones
    ? words.zones + ' rank areas with ' + minimumReports + ' or more active reports within ' + HOTZONE_RADIUS_METRES + ' m, highest count first. Nearby zones can share reports.'
    : local ? 'Active reports saved on this device.' : 'Individual active reports, newest first.';
  const emptyCopy = kind === 'cool' && showZones
    ? 'Coolzones appear when ' + minimumReports + ' resident reports fall within ' + HOTZONE_RADIUS_METRES + ' m.'
    : showZones ? 'No areas have ' + minimumReports + ' active reports yet.' : 'No ' + words.spots.toLowerCase() + ' have been reported yet.';

  return heading(words.spots, local ? 'ON THIS DEVICE' : 'COMMUNITY REPORTS') +
    '<div class="report-kind-selector" role="group" aria-label="Report type">' +
    reportKindSelector(kind, 'hot', 'Heat', 'flame') + reportKindSelector(kind, 'cool', 'Cool spots', 'snowflake') + '</div>' +
    '<div class="hotspot-segments' + (kind === 'cool' ? ' cool-segments' : '') + '" role="group" aria-label="Report view">' +
    hotspotTab(tab, 'reports', 'All reports', reports.length) +
    hotspotTab(tab, 'zones', words.zones, zones.length) + '</div>' +
    '<p class="panel-description hotspot-section-intro">' + copy + '</p>' +
    (showZones && zones.length
      ? button('show-hotzone-map', 'View ' + words.zones + ' on map', 'map', 'button button-secondary full-width show-hotzone-map') : '') +
    shadedPlaces(places) +
    (loadError ? '<p class="form-error" role="status">' + escapeHtml(loadError) + '</p>' : '') +
    (items.length ? (showZones ? '<ol class="item-list" aria-label="' + words.zones + '">' +
      zones.map((item) => hotzoneRow(item, analyses?.get(item.id), kind)).join('') + '</ol>' :
      '<ul class="item-list" aria-label="Active reports">' + reports.map(reportRow).join('') + '</ul>') :
      loading ? '<p class="empty-state" role="status">Checking for community reports…</p>' : loadError ? '' : empty(emptyCopy)) +
    (hasExport ? '<div class="export-action"><div class="export-buttons">' +
    button('export', 'Download ' + (showZones ? words.zones : words.spot) + ' CSV', 'arrow-down-to-line', 'button button-primary full-width') +
    button('share', 'Share CSV', 'share-2', 'button button-secondary full-width') + '</div>' +
    '<p class="privacy-note">' + (showZones
      ? 'Includes zone centres, report counts and seven-day activity. A report can count in overlapping zones.'
      : 'Share this summary with government teams. It contains area centres and counts.') + '</p></div>' : '');
}

export function activity({ reports, notifications, local, push, areaAt, loadError }) {
  const unread = notifications.some((row) => !row.read_at);
  const updates = notifications.map((row) => '<li class="update-row"><span class="item-icon shade-icon">' + icon('check') + '</span>' +
    '<div><strong>' + labelsFor(row.kind).spotTitle + ' resolved</strong><small>' +
    when(row.created_at) + '</small><p>' + escapeHtml(row.note) + '</p></div></li>').join('');
  const entries = reports.map((row) => {
    const words = labelsFor(row.kind);
    const status = row.resolved_at ? 'Resolved' : row.error ? 'Needs retry' : row.pending ? 'Waiting to sync' : local ? 'On this device' : 'Active';
    return '<li class="update-row"><span class="item-icon ' + (row.resolved_at ? 'shade-icon' : words.color) + '">' +
      icon(row.resolved_at ? 'check' : row.kind === 'cool' ? words.icon : 'map-pin') +
      '</span><div><strong>' + escapeHtml(areaAt([Number(row.longitude), Number(row.latitude)])) + '</strong><small>' +
      words.spotTitle + ' · ' + when(row.created_at) + ' · ' + status + '</small></div></li>';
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
    '<section class="activity-block"><h2>Your reports</h2>' + (entries ? '<ul class="item-list">' + entries + '</ul>' :
    empty('Your reports will appear here after you mark a spot.')) + '</section>';
}

export function information(local) {
  return heading('About ShadeRoute', 'BENGALURU') +
    '<p class="panel-description">ShadeRoute gathers residents’ reports of public places that feel hot or cool. Browse individual reports and groups of nearby reports.</p>' +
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
