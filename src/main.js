import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/instrument-serif/latin-400.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import './hotspot-tabs.css';
import { COOL_PLACES } from './cool-places.js';
import { analyzeHotspots, analyzeZoneActivity, HOTZONE_RADIUS_METRES, MIN_HOTZONE_REPORTS, hotzoneCsv } from './hotzones.js';
import { createCityMap } from './map.js';
import { CITY_CENTER, PLACES } from './places.js';
import {
  activeHotspots, activePublicReports, adminClient, adminSignIn, adminSignOut, closeHotspot, flushQueue, guestClient,
  hotspotCsv, isCityPosition, markNotificationsRead, myActivity, neighborhood,
  newHotspotId, reportsForMap, shared, submitHotspot,
} from './hotspots.js';
import {
  getResolutionPushStatus, listPendingPushResolutions, sendResolutionPush, subscribeToResolutionPush, unsubscribeFromResolutionPush,
} from './push.js';
import {
  activity, adminView, clusterDetail, coolPlaceDetail, detail, escapeHtml, home, hotspots, hotzoneMapView, icon, iconButton,
  information, paintIcons, placement, reportCount, reportDetail,
} from './views.js';

const base = import.meta.env.BASE_URL;
const root = document.querySelector('#app');
const params = new URLSearchParams(window.location.search);
const requestedView = params.get('view');
const initialKind = params.get('kind') === 'cool' ? 'cool' : 'hot';
const hotCache = 'shaderoute:v3:active:' + (import.meta.env.VITE_SUPABASE_URL || 'local');
const reportCache = hotCache + ':public-reports';
const pendingKey = hotCache + ':push';
const phone = window.matchMedia('(max-width: 760px)');
const nav = [['map', 'map', 'Map'], ['hotspots', 'map-pin', 'Spots'], ['updates', 'bell', 'My activity']];

function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}

function remember(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The active session retains the result. */ }
}

const state = {
  tab: requestedView === 'spots' ? 'hotspots' : requestedView === 'updates' || requestedView === 'admin' ? requestedView : 'map',
  kind: initialKind, active: shared ? read(hotCache) : [],
  publicReports: shared && !navigator.onLine ? read(reportCache) : [],
  hotspotTab: 'reports', mapHotzones: false,
  reports: [], notifications: [], guest: null, push: '',
  loading: shared, loadError: '', mapReady: false, bundled: false, online: navigator.onLine,
  locating: false, location: null, accuracy: null, locatedAt: 0, interacted: false,
  locationLabel: '', searchedPoint: null, draft: null, selected: null,
  signedIn: false, adminNotice: '', pendingPush: read(pendingKey), refresh: null,
};

root.innerHTML =
  '<div class="app-frame"><a class="skip-link" href="#panel">Skip to controls</a>' +
  '<header class="masthead"><button class="brand" type="button" data-action="map" aria-label="ShadeRoute home">' +
  '<img src="' + base + 'icons/icon.svg" alt="" width="39" height="39" /><span>Shade<span class="brand-accent">Route</span></span></button>' +
  '<div class="header-place">' + icon('map-pin') + '<span>Bengaluru</span></div><div class="header-actions">' +
  '<button class="button header-install" type="button" data-action="install" aria-label="Install ShadeRoute">' + icon('smartphone') + '<span>Install app</span></button>' +
  '<button class="icon-button subtle" type="button" data-action="about" aria-label="About ShadeRoute" title="About ShadeRoute">' + icon('circle-help') + '</button>' +
  '</div></header>' +
  '<main class="workspace"><section class="map-shell" aria-label="Bengaluru map"><div id="city-map"></div>' +
  '<div class="map-toolbar"><button type="button" class="search-trigger" data-action="search" aria-keyshortcuts="/">' +
  icon('search') + '<span>Find a neighbourhood</span><kbd>/</kbd></button><div id="map-badge" class="map-badge"></div></div>' +
  '<div id="map-status" class="map-status" role="status"><span class="spinner" aria-hidden="true"></span>Loading Bengaluru map…</div>' +
  '<div class="map-controls" role="group" aria-label="Map controls"><div class="zoom-controls">' +
  iconButton('zoom-in', 'Zoom in', 'plus', 'map-control') + iconButton('zoom-out', 'Zoom out', 'minus', 'map-control') + '</div>' +
  iconButton('locate', 'Use my location', 'locate-fixed', 'map-control') + iconButton('overview', 'Show all Bengaluru', 'rotate-ccw', 'map-control') +
  '</div><div class="map-caption"><span class="legend-swatch"></span> <span id="map-caption-label"></span>' +
  '<span class="cool-place-key" hidden><span class="cool-place-symbol" aria-hidden="true">P</span> Public shade</span></div></section>' +
  '<aside class="panel-shell" id="panel-shell"><section class="panel-content" id="panel" aria-label="ShadeRoute tools" tabindex="-1"></section></aside>' +
  '<nav class="app-nav" aria-label="Main navigation">' + nav.map(([target, glyph, label]) =>
    '<button class="nav-item" type="button" data-action="' + target + '">' + icon(glyph) + '<span>' + label + '</span></button>').join('') +
  '</nav></main></div><div class="toast" id="toast" role="status" aria-live="polite"></div>' +
  '<dialog class="dialog" id="search-dialog" aria-labelledby="search-title"><div class="dialog-header">' +
  '<h2 id="search-title">Find a place</h2>' + iconButton('close-dialog', 'Close search', 'x') + '</div>' +
  '<label class="search-field">' + icon('search') + '<input id="search-input" type="search" aria-label="Neighbourhood or landmark" placeholder="Neighbourhood or landmark" enterkeyhint="search" /></label>' +
  '<ul class="item-list search-results" id="search-results"></ul></dialog>' +
  '<dialog class="dialog" id="install-dialog" aria-labelledby="install-title"><div class="dialog-header"><h2 id="install-title">Install ShadeRoute</h2>' +
  iconButton('close-dialog', 'Close install instructions', 'x') + '</div><div class="install-help">' +
  '<p>Open the app from your phone’s home screen.</p><ol><li><strong>Android</strong><p>In Chrome, open the menu and choose Install app or Add to Home screen.</p></li>' +
  '<li><strong>iPhone</strong><p>In Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown.</p></li></ol></div></dialog>' +
  '<dialog class="dialog" id="resolve-dialog" aria-labelledby="resolve-title"></dialog>';

const panel = document.querySelector('#panel');
const panelShell = document.querySelector('#panel-shell');
const workspace = document.querySelector('.workspace');
const mapElement = document.querySelector('#city-map');
const mapStatus = document.querySelector('#map-status');
const searchDialog = document.querySelector('#search-dialog');
const searchInput = document.querySelector('#search-input');
const searchResults = document.querySelector('#search-results');
const resolveDialog = document.querySelector('#resolve-dialog');
let map;
let installPrompt;
let toastTimer;
let reviewedCell;
let resolving = false;
const MAX_GPS_ACCURACY = 65;
const GPS_FRESH_FOR = 15_000;
let analyzedFeed;
const analysisByKind = new Map();

const reportKind = (report) => report.kind === 'cool' ? 'cool' : 'hot';
const sharedReports = () => reportsForMap(state.publicReports, state.reports).filter((report) => reportKind(report) === state.kind);

function grouping() {
  if (analyzedFeed !== state.publicReports) {
    analyzedFeed = state.publicReports;
    analysisByKind.clear();
  }
  if (!analysisByKind.has(state.kind)) {
    analysisByKind.set(state.kind, analyzeHotspots(analyzedFeed.filter((report) => reportKind(report) === state.kind)));
  }
  return analysisByKind.get(state.kind);
}

function reportMarkers() {
  const reports = new Map(sharedReports().map((report) => [report.id, report]));
  const markers = [];
  for (const group of grouping().groups) {
    if (group.count > 1) markers.push(group);
    else {
      const report = reports.get(group.id);
      if (report) markers.push({ ...report, count: 1 });
    }
    for (const id of group.reportIds) reports.delete(id);
  }
  for (const report of reports.values()) markers.push({ ...report, count: 1 });
  return markers;
}

function showingHotzones() {
  if (state.draft) return false;
  return state.selected?.kind === 'zone' || (!state.selected &&
    (state.tab === 'hotspots' && state.hotspotTab === 'zones' || state.tab === 'map' && state.mapHotzones));
}

function reportsInGroup(ids) {
  return sharedReports().filter((report) => ids.has(report.id));
}

function selectedEntry() {
  if (!state.selected) return null;
  if (state.selected.kind === 'place') return COOL_PLACES.find((place) => place.id === state.selected.id);
  if (state.selected.kind === 'cluster') {
    const reports = reportsInGroup(state.selected.reportIds);
    return reports.length ? { reports } : null;
  }
  const items = state.selected.kind === 'report' ? sharedReports() : grouping().zones;
  return items.find((item) => item.id === state.selected.id);
}

function updateMap() {
  const zones = showingHotzones();
  const selection = state.selected?.kind;
  const selected = selection === 'report' || selection === 'zone' || selection === 'place' ? selectedEntry() : null;
  map?.setHotspots(zones ? grouping().zones : reportMarkers(), { zones, kind: state.kind });
  map?.setCoolPlaces(showingCoolPlaces() ? COOL_PLACES : []);
  map?.setFocusedLocation(selected?.coordinates, { kind: state.kind,
    radiusMetres: selection === 'zone' ? HOTZONE_RADIUS_METRES : undefined });
}

function showingCoolPlaces() {
  return state.kind === 'cool' && !state.draft && (state.tab === 'map' || state.tab === 'hotspots');
}

function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 4600);
}

function panelBookmark(action, value) {
  const focused = document.activeElement;
  const insidePanel = panel.contains(focused);
  return {
    scrollTop: panel.scrollTop,
    action: action ?? (insidePanel ? focused.dataset.action : undefined),
    value: action ? value : insidePanel ? focused.dataset.value : undefined,
    id: insidePanel ? focused.id : '',
  };
}

function restorePanel(bookmark, page, focus) {
  const actionButton = bookmark.action && [...panel.querySelectorAll('button[data-action]')].find((button) =>
    button.dataset.action === bookmark.action && button.dataset.value === bookmark.value);
  const heading = page === 'map' && phone.matches && !state.mapHotzones ? 'phone-title' : 'panel-title';
  const original = bookmark.id ? panel.querySelector('#' + CSS.escape(bookmark.id)) : null;
  panel.scrollTop = bookmark.scrollTop;
  const target = actionButton || original || (focus ? panel.querySelector('#' + heading) : null);
  target?.focus({ preventScroll: true });
}

function render(focus = false, bookmark = focus ? { scrollTop: 0 } : panelBookmark()) {
  const page = state.draft ? 'placement' : state.selected ? 'detail' : state.tab;
  panelShell.dataset.panel = page;
  workspace.dataset.placing = String(Boolean(state.draft));
  const current = selectedEntry();
  const kind = state.kind;
  const cool = kind === 'cool';
  const zoneName = cool ? 'Coolzone' : 'Hotzone';
  if (state.draft) panel.innerHTML = placement({
    label: state.draft.confirmed || state.draft.moved || state.draft.accuracy !== null ? pinLabel(state.draft.point) : 'Choose a location',
    valid: draftReady(state.draft), saving: state.draft.saving, failure: state.draft.error,
    accuracy: state.draft.accuracy, accuracyLimit: MAX_GPS_ACCURACY, kind,
  });
  else if (page === 'detail' && current) {
    const backLabel = {
      zone: 'Back to ' + zoneName, cluster: 'Back to nearby reports',
    }[state.selected.from?.selected?.kind] ?? (state.selected.from?.tab === 'hotspots'
      ? state.hotspotTab === 'zones' ? 'Back to ' + zoneName + 's' : 'Back to all reports'
      : state.selected.kind === 'zone' ? 'Back to map' : undefined);
    if (state.selected.kind === 'place') panel.innerHTML = coolPlaceDetail(current, {
      backLabel: state.selected.from?.tab === 'hotspots' ? 'Back to Cool spots' : 'Back to map', ready: state.mapReady,
    });
    else if (state.selected.kind === 'cluster') panel.innerHTML = clusterDetail(current, { kind, backLabel });
    else if (state.selected.kind === 'report') panel.innerHTML = reportDetail(current, { backLabel });
    else panel.innerHTML = detail(current, reportsInGroup(new Set(current.reportIds)),
      analyzeZoneActivity([current]).get(current.id), { kind, backLabel });
  } else if (state.tab === 'hotspots') {
    const { zones } = grouping();
    const showZones = state.hotspotTab === 'zones';
    panel.innerHTML = hotspots({
      reports: sharedReports(), zones, analyses: showZones ? analyzeZoneActivity(zones) : undefined,
      hasExport: showZones ? zones.length > 0 : !cool && state.active.length > 0, minimumReports: MIN_HOTZONE_REPORTS,
      tab: state.hotspotTab, local: !shared, loading: state.loading, loadError: state.loadError, kind,
      places: cool ? COOL_PLACES : [],
    });
  }
  else if (state.tab === 'updates') panel.innerHTML = activity({ ...state, local: !shared, areaAt: neighborhood });
  else if (state.tab === 'about') panel.innerHTML = information(!shared);
  else if (state.tab === 'admin') panel.innerHTML = adminView({
    local: !shared, signedIn: state.signedIn, rows: state.active, notice: state.adminNotice, retryId: state.pendingPush[0],
  });
  else if (state.mapHotzones) panel.innerHTML = hotzoneMapView({ count: grouping().zones.length, kind });
  else {
    const coolReports = cool ? sharedReports() : [];
    const count = cool ? coolReports.length : state.active.reduce((total, item) => total + item.count, 0);
    const areas = cool ? new Set(coolReports.map((report) => report.cellId)).size : state.active.length;
    panel.innerHTML = home({ count, areas, kind, ready: state.mapReady, local: !shared, loading: state.loading, label: state.locationLabel });
  }

  const badge = document.querySelector('#map-badge');
  badge.textContent = !state.online ? 'Offline' : state.loadError && shared ? 'Sync unavailable' : state.locating ? 'Finding you…'
    : !shared ? 'On this device' : state.bundled ? 'Bundled map' : 'Community map';
  const zoneLayer = showingHotzones();
  document.querySelector('#map-caption-label').textContent = zoneLayer ? zoneName + 's' : cool ? 'Reported cool spots' : 'Reported hotspots';
  document.querySelector('.cool-place-key').hidden = !showingCoolPlaces();
  workspace.dataset.reportKind = kind;
  const unread = state.notifications.filter((update) => !update.read_at).length;
  for (const item of document.querySelectorAll('.nav-item')) {
    if (item.dataset.action === state.tab && !state.draft) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
    if (item.dataset.action === 'updates') {
      item.classList.toggle('has-unread', unread > 0);
      item.setAttribute('aria-label', unread ? 'My activity, ' + unread + ' unread updates' : 'My activity');
    }
  }
  paintIcons();
  restorePanel(bookmark, page, focus);
}

function showTab(tab) {
  if (state.draft?.saving) return;
  endPlacement();
  state.selected = null;
  state.tab = tab;
  updateMap();
  render(true);
  if (tab === 'updates') void synchronize();
  if (tab === 'admin') void restoreAdmin();
}

function openHotspot(id) {
  const item = grouping().zones.find((entry) => entry.id === id);
  if (!item || state.draft) return;
  state.interacted = true;
  state.searchedPoint = null;
  state.selected = { kind: 'zone', id: item.id, from: { tab: state.tab, bookmark: panelBookmark('open-hotspot', id) } };
  state.tab = 'map';
  updateMap();
  render(true);
  focusZoneOnMap(item);
}

const panelMapOffset = () => phone.matches ? [0, 22 - panelShell.offsetHeight / 2] : undefined;

function focusZoneOnMap(item) {
  if (phone.matches) {
    const visibleHeight = mapElement.clientHeight - panelShell.offsetHeight;
    // Leave room for the map toolbar above the roughly 105 px diameter at zoom 17.6.
    const scale = Math.max(0.44, Math.min(1, (visibleHeight - 105) / 105));
    map?.flyTo(item.coordinates, 17.6 + Math.log2(scale), { offset: panelMapOffset() });
  } else map?.flyTo(item.coordinates, Math.max(17.6, map.getZoom()));
}

function openReport(id, center = true) {
  const item = sharedReports().find((entry) => entry.id === id);
  if (!item || state.draft) return;
  const from = state.selected?.kind === 'report' ? state.selected.from
    : { tab: state.tab, selected: state.selected, bookmark: panelBookmark('open-report', id) };
  state.interacted = true;
  state.searchedPoint = null;
  state.selected = { kind: 'report', id: item.id, from };
  state.tab = 'map';
  updateMap();
  render(true);
  if (center || phone.matches) {
    map?.flyTo(item.coordinates, Math.max(16.7, map.getZoom()), { offset: panelMapOffset() });
  }
}

function openReportCluster(ids) {
  if (state.draft) return;
  const visibleGroups = showingHotzones() ? grouping().zones : grouping().groups;
  const groups = new Map(visibleGroups.map((group) => [group.id, group.reportIds]));
  const reportIds = new Set(ids.flatMap((id) => groups.get(id) ?? [id]));
  if (!reportsInGroup(reportIds).length) return;
  state.selected = { kind: 'cluster', reportIds, from: { tab: state.tab, bookmark: panelBookmark() } };
  state.tab = 'map';
  updateMap();
  render(true);
}

function closeDetail() {
  const { from } = state.selected ?? {};
  state.selected = from?.selected ?? null;
  state.tab = from?.tab ?? 'map';
  const selection = selectedEntry();
  if (!selection) state.selected = null;
  updateMap();
  render(true, from?.bookmark);
  if (state.selected?.kind === 'zone') focusZoneOnMap(selection);
}

function openCoolPlace(id) {
  const place = COOL_PLACES.find((item) => item.id === id);
  if (!place || state.kind !== 'cool' || state.draft) return;
  state.interacted = true;
  state.selected = { kind: 'place', id, from: { tab: state.tab, bookmark: panelBookmark('open-cool-place', id) } };
  state.tab = 'map';
  updateMap();
  render(true);
  map?.flyTo(place.coordinates, 16, { offset: panelMapOffset() });
}

function selectMapMarker({ id, type }) {
  if (type === 'cool-place') openCoolPlace(id);
  else if (showingHotzones()) openHotspot(id);
  else if (grouping().groups.some((group) => group.id === id && group.count > 1)) openReportCluster([id]);
  else openReport(id, false);
}

function switchHotspotTab(tab) {
  if (tab !== 'reports' && tab !== 'zones') return;
  state.hotspotTab = tab;
  updateMap();
  render();
  panel.querySelector('[data-value="' + tab + '"][data-action="hotspot-tab"]')?.focus({ preventScroll: true });
}

function showLayer(zones) {
  state.mapHotzones = zones;
  state.hotspotTab = zones ? 'zones' : 'reports';
  state.interacted = true;
  showTab('map');
  if (zones) map?.reset();
}

function showZoneList() {
  state.hotspotTab = 'zones';
  showTab('hotspots');
}

function selectReportKind(kind) {
  if (kind !== 'hot' && kind !== 'cool') return;
  state.kind = kind;
  state.selected = null;
  updateMap();
  render();
}

function pinLabel(point) {
  return isCityPosition(point) ? neighborhood(point) : 'Outside Bengaluru';
}

function draftReady(draft) {
  return draft?.confirmed && isCityPosition(draft.point);
}

function preserveReportPosition() {
  if (state.locationIntent) state.locationIntent.active = false;
}

function updatePin(point, { moveMarker = true, accuracy = null } = {}) {
  if (!state.draft || state.draft.saving) return;
  if (accuracy === null) preserveReportPosition();
  state.draft.point = point;
  state.draft.confirmed = accuracy === null || accuracy <= MAX_GPS_ACCURACY;
  const accuracyChanged = state.draft.accuracy !== accuracy;
  state.draft.accuracy = accuracy;
  state.draft.error = '';
  if (moveMarker) map?.setPin(point);
  if (accuracyChanged) { render(); return; }
  const label = document.querySelector('#pin-place');
  if (!label) return;
  label.textContent = pinLabel(point);
  panel.querySelector('[data-action="submit"]').disabled = !draftReady(state.draft);
  panel.querySelector('#report-error').hidden = true;
}

function startPlacement(kind = state.kind, anchor = state.searchedPoint) {
  if (!state.mapReady || state.draft) return;
  const center = map.getCenter();
  const point = anchor || state.location || (isCityPosition(center) ? center : CITY_CENTER);
  const fresh = !anchor && state.location && Date.now() - state.locatedAt <= GPS_FRESH_FOR;
  const accuracy = fresh ? state.accuracy : null;
  state.kind = kind;
  state.tab = 'map';
  state.selected = null;
  state.draft = { point, accuracy, kind, confirmed: Boolean(fresh && accuracy !== null && accuracy <= MAX_GPS_ACCURACY),
    id: newHotspotId(), moved: Boolean(anchor), saving: false, error: '' };
  updateMap();
  map.beginPin(point, (updated) => {
    if (!state.draft) return;
    state.draft.moved = true;
    updatePin(updated, { moveMarker: false });
  }, { kind });
  render(true);
  map.flyTo(point, Math.max(15.7, map.getZoom()), { offset: panelMapOffset() });
  if (!anchor && state.location && !fresh) locate({ automatic: true, movePin: true });
}

function endPlacement() {
  if (!state.draft) return;
  preserveReportPosition();
  state.draft = null;
  map?.endPin();
}

function locate({ automatic = false, movePin = false } = {}) {
  const request = { automatic, draft: state.draft, movePin, active: true };
  if (state.locating) {
    state.locationIntent = request;
    return;
  }
  if (!navigator.geolocation || !window.isSecureContext) {
    if (!automatic) toast('Location is unavailable. Use search or tap a place on the map.');
    return;
  }
  state.locationIntent = request;
  state.locating = true;
  if (!state.draft) render();
  navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => {
    const intent = state.locationIntent;
    const point = [coords.longitude, coords.latitude];
    state.locating = false;
    if (!isCityPosition(point)) {
      if (!intent.automatic) toast('You’re outside Bengaluru. Choose a public spot on the city map.');
      if (!state.draft) render();
      return;
    }
    state.location = point;
    state.accuracy = Number.isFinite(coords.accuracy) ? Math.max(0, Math.ceil(coords.accuracy)) : MAX_GPS_ACCURACY + 1;
    state.locatedAt = timestamp || Date.now();
    map?.setUserLocation(point);
    if (!intent.active || state.draft?.saving) return;
    if (state.draft && !state.draft.moved && (intent.draft === state.draft || (intent.automatic && !state.interacted))) {
      updatePin(point, { accuracy: state.accuracy });
    } else if (intent.movePin && intent.draft && intent.draft === state.draft && !intent.automatic) {
      state.draft.moved = false;
      updatePin(point, { accuracy: state.accuracy });
    }
    if (!intent.automatic || (!state.interacted && !state.draft?.moved)) {
      state.searchedPoint = null;
      state.locationLabel = neighborhood(point);
      map?.flyTo(point, 15.7, { offset: state.draft ? panelMapOffset() : undefined });
    }
    if (!state.draft) render();
    if (!intent.automatic) toast('Map centred on your location.');
  }, (error) => {
    state.locating = false;
    if (state.locationIntent.active && !state.locationIntent.automatic) toast(error.code === 1 ? 'Location is off. Zoom in and choose a place manually.' : 'Couldn’t find your location. Try searching for a neighbourhood.');
    if (!state.draft) render();
  }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 });
}

async function submit() {
  const draft = state.draft;
  if (!draftReady(draft) || draft.saving) return;
  preserveReportPosition();
  const point = [...draft.point];
  draft.saving = true;
  draft.error = '';
  render();
  try {
    const result = await submitHotspot(point, draft.id, draft.kind);
    if (state.refresh) await state.refresh;
    if (result.status === 'created' && result.id) {
      state.reports = [{
        id: result.id, cell_id: result.cell_id, longitude: point[0], latitude: point[1], created_at: result.created_at, kind: draft.kind,
      }, ...state.reports.filter((report) => report.id !== result.id)];
      state.selected = { kind: 'report', id: result.id };
      updateMap();
    }
    endPlacement();
    render();
    const spotName = draft.kind === 'cool' ? 'Cool spot' : 'Hotspot';
    const message = {
      created: shared ? spotName + ' reported.' : spotName + ' saved on this device.',
      already_reported: 'You already reported this area.',
      pending: 'Saved on this device. Your report will sync when it can.',
      resolved: 'This report has already been resolved.',
    }[result.status];
    toast(message || spotName + ' saved.');
    await synchronize();
  } catch (error) {
    draft.saving = false;
    draft.error = error.message || 'Your report could not be saved. Try again.';
    render();
  }
}

function synchronize() {
  if (state.refresh) return state.refresh;
  state.refresh = (async () => {
    await flushQueue().catch(() => {});
    const [feed, publicFeed, personal, guest] = await Promise.allSettled([
      shared && !state.online ? Promise.resolve(state.active) : activeHotspots(),
      shared && !state.online ? Promise.resolve(state.publicReports) : activePublicReports(),
      myActivity(),
      shared && state.online ? guestClient() : Promise.resolve(state.guest),
    ]);
    if (feed.status === 'fulfilled') {
      state.active = feed.value;
      if (shared) remember(hotCache, state.active);
    }
    if (publicFeed.status === 'fulfilled') {
      state.publicReports = publicFeed.value;
      if (shared) remember(reportCache, state.publicReports);
    }
    state.loading = false;
    state.loadError = feed.status === 'rejected' || publicFeed.status === 'rejected' ? 'Couldn’t refresh the shared map.' : '';
    if (personal.status === 'fulfilled') {
      state.reports = state.online || !shared ? personal.value.reports
        : [...personal.value.reports, ...state.reports.filter((report) => !report.pending)];
      if (state.online || !shared) state.notifications = personal.value.notifications;
    } else if (state.tab === 'updates') state.loadError = 'Couldn’t refresh your activity.';
    if (state.selected && !selectedEntry()) closeDetail();
    else updateMap();
    if (guest.status === 'fulfilled') state.guest = guest.value;
    if (state.guest) state.push = await getResolutionPushStatus(state.guest).catch(() => '');
    if (!state.draft && !panel.querySelector('#admin-form:focus-within')) render();
  })().finally(() => { state.refresh = null; });
  return state.refresh;
}

async function restoreAdmin() {
  if (!shared) return;
  try {
    const admin = await adminClient();
    state.signedIn = Boolean(admin);
    if (admin && import.meta.env.VITE_VAPID_PUBLIC_KEY) {
      const pending = await listPendingPushResolutions(admin).catch(() => null);
      if (pending) {
        state.pendingPush = pending.map((row) => row.resolution_id);
        remember(pendingKey, state.pendingPush);
      }
    }
  }
  catch { state.signedIn = false; }
  if (state.tab === 'admin' && !panel.querySelector('#admin-form:focus-within')) render();
}

function showResolution(cell) {
  if (!state.signedIn || !cell || resolving) return;
  reviewedCell = cell;
  resolveDialog.innerHTML = '<div class="dialog-header"><h2 id="resolve-title">Resolve this area?</h2>' +
    iconButton('close-dialog', 'Cancel resolution', 'x') + '</div><p class="panel-description">' + escapeHtml(cell.label) +
    ' · ' + reportCount(cell.count) + '. This clears all active reports in the area and sends an update to the people who reported it.</p>' +
    '<form id="resolve-form"><label class="field">What action was confirmed?<textarea name="note" required minlength="3" maxlength="400" rows="4" placeholder="Describe the completed action and include a public reference if available."></textarea></label>' +
    '<p class="form-error" id="resolve-error" role="alert"></p><button type="submit" class="button button-primary full-width">Confirm resolution</button></form>';
  paintIcons();
  resolveDialog.showModal();
}

async function deliver(id) {
  if (!import.meta.env.VITE_VAPID_PUBLIC_KEY) return 'Updates are available in My activity.';
  try {
    const result = await sendResolutionPush(await adminClient(), id);
    if (!result.pending) state.pendingPush = state.pendingPush.filter((item) => item !== id);
    remember(pendingKey, state.pendingPush);
    if (result.pending) return 'Some phone alerts are waiting to retry.';
    return result.sent > 0 ? 'In-app updates saved. Phone alerts sent to subscribed devices.' : 'In-app updates saved.';
  } catch {
    return 'In-app updates saved. Phone alerts are waiting to retry.';
  }
}

async function resolve(form) {
  if (resolving) return;
  const cell = reviewedCell;
  const errorBox = form.querySelector('#resolve-error');
  const latest = state.active.find((item) => item.id === cell?.id);
  if (!latest || latest.first_reported_at !== cell.first_reported_at) {
    errorBox.textContent = 'The active reports in this area changed. Close this panel and review the area again.';
    return;
  }
  const note = new FormData(form).get('note').trim();
  if (note.length < 3) { errorBox.textContent = 'Enter the confirmed action before continuing.'; return; }
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  resolving = true;
  try {
    const result = await closeHotspot(cell, note);
    resolveDialog.close();
    state.active = state.active.filter((item) => item.id !== cell.id);
    state.publicReports = state.publicReports.filter((item) => item.cellId !== cell.id || reportKind(item) === 'cool');
    updateMap();
    state.adminNotice = 'Resolved ' + reportCount(result.report_count) + '.';
    if (import.meta.env.VITE_VAPID_PUBLIC_KEY && !state.pendingPush.includes(result.resolution_id)) {
      state.pendingPush.push(result.resolution_id);
      remember(pendingKey, state.pendingPush);
    }
    render();
    state.adminNotice += ' ' + await deliver(result.resolution_id);
    if (state.refresh) await state.refresh;
    await synchronize();
  } catch (error) {
    errorBox.textContent = error.message || 'The area could not be resolved.';
    submitButton.disabled = false;
    void synchronize();
  } finally {
    resolving = false;
  }
}

function updateSearch() {
  const terms = searchInput.value.trim().toLowerCase().split(/\s+/);
  const choices = searchInput.value.trim() ? PLACES.filter((place) => {
    const text = [place.name, place.area, ...place.aliases].join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  }).sort((a, b) => Number(!a.name.toLowerCase().startsWith(terms[0])) - Number(!b.name.toLowerCase().startsWith(terms[0]))).slice(0, 10)
    : PLACES.slice(0, 5);
  searchResults.innerHTML = choices.length ? choices.map((place) => '<li><button type="button" class="item-button" data-action="choose-place" data-value="' +
    place.id + '"><span class="item-icon area-icon">' + icon('map-pin') + '</span><span class="item-copy"><strong>' +
    escapeHtml(place.name) + '</strong><small>' + escapeHtml(place.area) + '</small></span>' + icon('chevron-right') + '</button></li>').join('')
    : '<li class="empty-state">Try a nearby neighbourhood or pan the map.</li>';
  paintIcons();
}

function choosePlace(id) {
  const place = PLACES.find((item) => item.id === id);
  if (!place) return;
  searchDialog.close();
  state.interacted = true;
  state.locationLabel = place.name;
  if (state.draft) {
    state.draft.moved = true;
    updatePin(place.coordinates);
  } else {
    state.searchedPoint = place.coordinates;
    showTab('map');
  }
  map?.flyTo(place.coordinates, 15.1, { offset: state.draft ? panelMapOffset() : undefined });
}

async function install() {
  if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) { toast('ShadeRoute is already installed.'); return; }
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try { await prompt.prompt(); return; } catch { /* Show instructions. */ }
  }
  document.querySelector('#install-dialog').showModal();
}

function csvExport() {
  if (showingHotzones()) {
    const { zones } = grouping();
    const cool = state.kind === 'cool';
    return zones.length ? { content: hotzoneCsv(zones), name: cool ? 'shaderoute-bengaluru-coolzones.csv' : 'shaderoute-bengaluru-hotzones.csv',
      title: cool ? 'ShadeRoute Bengaluru Coolzones' : 'ShadeRoute Bengaluru Hotzones' } : null;
  }
  return state.kind === 'hot' && state.active.length ? {
    content: hotspotCsv(state.active), name: 'shaderoute-bengaluru-hotspots.csv', title: 'ShadeRoute Bengaluru hotspots',
  } : null;
}

function exportCsv() {
  const file = csvExport();
  if (!file) return;
  const url = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast('Report summary downloaded.');
}

async function shareCsv() {
  const summary = csvExport();
  if (!summary) return;
  const file = new File([summary.content], summary.name, { type: 'text/csv;charset=utf-8' });
  if (!navigator.canShare?.({ files: [file] })) { exportCsv(); return; }
  try { await navigator.share({ files: [file], title: summary.title }); }
  catch (error) { if (error.name !== 'AbortError') exportCsv(); }
}

async function togglePush(enable) {
  if (!state.guest) { toast('Submit a shared report to enable alerts for its resolution.'); return; }
  try {
    if (enable) await subscribeToResolutionPush(state.guest);
    else await unsubscribeFromResolutionPush(state.guest);
    toast(enable ? 'Phone alerts enabled.' : 'Phone alerts turned off.');
  } catch (error) { toast(error.message || 'Phone alerts are unavailable.'); }
  state.push = await getResolutionPushStatus(state.guest).catch(() => '');
  if (state.tab === 'updates') render();
}

const clickActions = {
  map: () => showTab('map'), hotspots: () => showTab('hotspots'), updates: () => showTab('updates'),
  about: () => showTab('about'), admin: () => showTab('admin'), mark: () => startPlacement(),
  'mark-cool': () => startPlacement('cool'),
  'report-cool-place': () => {
    if (state.selected?.kind === 'place') startPlacement('cool', selectedEntry()?.coordinates);
  },
  'report-kind': selectReportKind,
  cancel: () => showTab('map'), submit: () => void submit(), install: () => void install(),
  locate: () => locate(), 'my-pin': () => locate({ movePin: true }),
  'centre-pin': () => {
    if (!state.draft) return;
    state.draft.moved = true;
    updatePin(map.getVisibleCenter(phone.matches ? panelShell.offsetHeight : 0));
  },
  overview: () => { state.interacted = true; state.locationLabel = ''; state.searchedPoint = null; map?.reset(); if (!state.draft) render(); },
  'zoom-in': () => { if (map) map.flyTo(map.getCenter(), map.getZoom() + 1); },
  'zoom-out': () => { if (map) map.flyTo(map.getCenter(), map.getZoom() - 1); },
  search: () => { searchInput.value = ''; updateSearch(); searchDialog.showModal(); searchInput.focus(); },
  'close-dialog': (_, button) => {
    const dialog = button.closest('dialog');
    if (dialog !== resolveDialog || !resolving) dialog.close();
  },
  'choose-place': choosePlace, 'open-hotspot': openHotspot, 'open-report': openReport,
  'open-cool-place': openCoolPlace,
  'show-cool-place-map': () => { showLayer(false); map?.reset(); },
  'hotspot-tab': switchHotspotTab, 'close-detail': closeDetail,
  'show-hotzone-map': () => showLayer(true), 'show-report-map': () => showLayer(false),
  'show-hotzone-list': showZoneList,
  export: exportCsv, share: () => void shareCsv(),
  read: () => void markNotificationsRead().then(synchronize).catch(() => toast('Couldn’t update your read status.')),
  'push-on': () => void togglePush(true), 'push-off': () => void togglePush(false),
  resolve: (id) => showResolution(state.active.find((item) => item.id === id)),
  'admin-out': () => void adminSignOut().then(() => { state.signedIn = false; render(); }).catch(() => toast('Couldn’t sign out.')),
  'retry-push': (id) => void deliver(id).then((message) => { state.adminNotice = message; render(); }),
};

root.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button && !state.draft?.saving) {
    clickActions[button.dataset.action]?.(button.dataset.value, button);
  }
});

root.addEventListener('submit', (event) => {
  if (event.target.id === 'resolve-form') { event.preventDefault(); void resolve(event.target); return; }
  if (event.target.id !== 'admin-form') return;
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  void adminSignIn(data.get('email').trim(), data.get('password')).then(() => {
    state.signedIn = true;
    render(true);
    void restoreAdmin();
  }).catch((error) => {
    form.querySelector('#admin-error').textContent = error.message || 'Couldn’t sign in.';
    submitButton.disabled = false;
  });
});

searchInput.addEventListener('input', updateSearch);
resolveDialog.addEventListener('cancel', (event) => { if (resolving) event.preventDefault(); });
searchInput.addEventListener('keydown', (event) => {
  const first = searchResults.querySelector('button');
  if (event.key === 'Enter') { event.preventDefault(); first?.click(); }
  if (event.key === 'ArrowDown') { event.preventDefault(); first?.focus(); }
});
document.addEventListener('keydown', (event) => {
  const dialog = document.querySelector('dialog[open]');
  if (event.key === '/' && !dialog && !event.target.closest('input,select,textarea')) {
    event.preventDefault();
    clickActions.search();
  } else if (event.key === 'Escape' && !dialog && !state.draft?.saving) {
    if (state.draft) showTab('map');
    else if (state.selected) closeDetail();
  }
});

if ('ResizeObserver' in window) {
  new ResizeObserver(() => workspace.style.setProperty('--drawer-height', panelShell.offsetHeight + 'px')).observe(panelShell);
}
for (const event of ['pointerdown', 'wheel', 'keydown']) mapElement.addEventListener(event, () => { state.interacted = true; }, { passive: true });
window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; });
window.addEventListener('online', () => { state.online = true; void synchronize(); });
window.addEventListener('offline', () => { state.online = false; if (!state.draft) render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void synchronize(); });
if (shared) setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) void synchronize(); }, 30000);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(base + 'sw.js').catch((error) => console.warn('Couldn’t prepare offline viewing.', error));
  }, { once: true });
}

render();
map = createCityMap(mapElement, {
  onReady: ({ offline } = {}) => {
    state.mapReady = true;
    state.bundled = Boolean(offline);
    mapStatus.hidden = true;
    render();
  },
  onBasemapChange: (source) => {
    state.bundled = source === 'local';
    if (!state.draft && !panel.querySelector('#admin-form:focus-within')) render();
  },
  onError: (message) => { if (!state.mapReady) mapStatus.textContent = message; },
  onSelect: selectMapMarker,
  onClusterSelect: openReportCluster,
  onMapClick: (point) => {
    if (!state.draft) return false;
    state.draft.moved = true;
    updatePin(point);
    return true;
  },
});
updateMap();
locate({ automatic: true });
void synchronize();
if (state.tab === 'admin') void restoreAdmin();
