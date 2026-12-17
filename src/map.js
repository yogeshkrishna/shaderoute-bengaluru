import { AttributionControl, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);

const CITY_CENTER = [77.590, 12.980];
const CITY_BOUNDS = [[77.430, 12.816], [77.786, 13.162]];
const ASSET_ROOT = new URL(import.meta.env.BASE_URL, location.origin).href;
const ATTRIBUTION = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
const LIVE_ATTRIBUTION = `${ATTRIBUTION} · <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a>`;
const PAPER = '#f5f1e7';
const LABEL = '#46544b';
const OVERVIEW = 'bengaluru-overview';
const OFFLINE = 'bengaluru-local';
const LIVE = 'live-streets';
const LOCAL_DETAIL_ZOOM = 11;
const MAX_MAP_ZOOM = 19;
const CLUSTER_DETAIL_ZOOM = 15;
const EMPTY = { type: 'FeatureCollection', features: [] };
const HEAT_SOURCE = 'hotspots';
const HEAT_HALO = 'hotspot-halo';
const HEAT_MARKER = 'hotspot-marker';
const COOL_PLACES_SOURCE = 'cool-places';
const COOL_PLACE_MARKER = 'cool-place-marker';
const FOCUS_SOURCE = 'focused-hotspot';
const EARTH_RADIUS_METRES = 6_371_008.8;
const arrowMoves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

const zoomValue = (low, lowValue, high, highValue) => ['interpolate', ['linear'], ['zoom'], low, lowValue, high, highValue];
const propIs = (name, value) => ['==', ['get', name], value];
const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const collection = features => ({ type: 'FeatureCollection', features });
const isPoint = coordinates => Array.isArray(coordinates) && coordinates.length === 2 && coordinates.every(Number.isFinite);

function geographicRing([longitude, latitude], radiusMetres, properties) {
  const radians = Math.PI / 180;
  const centerLatitude = latitude * radians;
  const angularDistance = radiusMetres / EARTH_RADIUS_METRES;
  const coordinates = [];
  const segments = 64;

  for (let step = 0; step < segments; step += 1) {
    const bearing = step * 2 * Math.PI / segments;
    const ringLatitude = Math.asin(Math.sin(centerLatitude) * Math.cos(angularDistance)
      + Math.cos(centerLatitude) * Math.sin(angularDistance) * Math.cos(bearing));
    const longitudeOffset = Math.atan2(Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(centerLatitude),
      Math.cos(angularDistance) - Math.sin(centerLatitude) * Math.sin(ringLatitude));
    coordinates.push([longitude + longitudeOffset / radians, ringLatitude / radians]);
  }
  coordinates.push(coordinates[0]);
  return feature('LineString', coordinates, properties);
}

function fillLayer(id, source, sourceLayer, filter, color, outline = color) {
  return {
    id, type: 'fill', source, ...(sourceLayer && { 'source-layer': sourceLayer }), filter,
    paint: { 'fill-color': color, 'fill-outline-color': outline },
  };
}

function lineLayer(id, source, sourceLayer, filter, color, width, dash) {
  return {
    id, type: 'line', source, ...(sourceLayer && { 'source-layer': sourceLayer }), filter,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': color, 'line-width': width, ...(dash && { 'line-dasharray': dash }) },
  };
}

function labelLayer(id, source, sourceLayer, filter, name, size, color, extraLayout = {}) {
  return {
    id, type: 'symbol', source, ...(sourceLayer && { 'source-layer': sourceLayer }), filter,
    layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 10, ...extraLayout },
    paint: { 'text-color': color, 'text-halo-color': '#fffdf5', 'text-halo-width': 1.4 },
  };
}

function roadLayers(source, layer, prefix, types) {
  const [small, medium, main] = types;
  return [
    { ...lineLayer(`${prefix}-small-casing`, source, layer, small, '#e4ddcd', zoomValue(11, 0.1, 17, 6)), minzoom: 11 },
    { ...lineLayer(`${prefix}-small-road`, source, layer, small, '#fffdf9', zoomValue(11, 0.15, 17, 5)), minzoom: 11 },
    lineLayer(`${prefix}-medium-casing`, source, layer, medium, '#dfd6c3', zoomValue(9, 0.6, 17, 10)),
    lineLayer(`${prefix}-medium-road`, source, layer, medium, '#fffcf4', zoomValue(9, 0.4, 17, 8.5)),
    lineLayer(`${prefix}-main-casing`, source, layer, main, '#d9c9ad', zoomValue(8, 1.0, 17, 13)),
    lineLayer(`${prefix}-main-road`, source, layer, main, '#ffefcd', zoomValue(8, 0.65, 17, 11.4)),
  ];
}

const LOCAL_LAYERS = [
  fillLayer('local-park', OFFLINE, null, propIs('kind', 'park'), '#dee8d5', '#d4e2ca'),
  fillLayer('local-water', OFFLINE, null, propIs('kind', 'water'), '#c5ddd7', '#b9d4cd'),
  lineLayer('local-rail', OFFLINE, null, propIs('kind', 'rail'), '#a7b4a6', zoomValue(9, 0.35, 16, 1.6), [2, 3]),
  ...roadLayers(OFFLINE, null, 'local', ['minor', 'secondary', 'primary'].map(kind => propIs('kind', kind))),
  { ...labelLayer('local-road-label', OFFLINE, null, ['all', ['has', 'name'], ['==', ['geometry-type'], 'LineString']], ['get', 'name'], 11, '#806e59', { 'symbol-placement': 'line', 'symbol-spacing': 320 }), minzoom: 13.2 },
  labelLayer('local-place-label', OFFLINE, null, ['all', propIs('kind', 'place'), ['<=', ['get', 'rank'], 4]], ['get', 'name'],
    zoomValue(8, 10, 15, 14), LABEL, { 'symbol-sort-key': ['get', 'rank'], 'text-padding': 5 }),
  { ...labelLayer('local-neighbourhood-label', OFFLINE, null, ['all', propIs('kind', 'place'), ['>', ['get', 'rank'], 4]], ['get', 'name'],
    zoomValue(11, 10, 15, 13), LABEL, { 'symbol-sort-key': ['get', 'rank'], 'text-padding': 6 }), minzoom: 11 },
];

const overviewLayerIds = ['local-park', 'local-water', 'local-main-casing', 'local-main-road', 'local-place-label'];
const OVERVIEW_LAYERS = LOCAL_LAYERS
  .filter(layer => overviewLayerIds.includes(layer.id))
  .map(layer => ({ ...layer, id: layer.id.replace('local-', 'overview-'), source: OVERVIEW }));

const englishName = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name_en'], ['get', 'name']];
const roadClass = names => ['in', ['get', 'class'], ['literal', names]];
const LIVE_LAYERS = [
  fillLayer('live-wood', LIVE, 'landcover', propIs('class', 'wood'), '#e2ead9'),
  fillLayer('live-parks', LIVE, 'park', null, '#dfe9d6', '#d4e1ca'),
  fillLayer('live-water', LIVE, 'water', null, '#c8ded9', '#bfd7d0'),
  lineLayer('live-river', LIVE, 'waterway', null, '#bfd7d0', zoomValue(10, 0.6, 16, 2.5)),
  { ...fillLayer('live-building', LIVE, 'building', null, '#e9e2d3'), minzoom: 14 },
  lineLayer('live-rail', LIVE, 'transportation', roadClass(['rail', 'transit']), '#a7b4a6', zoomValue(10, 0.35, 16, 1.6), [2, 3]),
  ...roadLayers(LIVE, 'transportation', 'live', [roadClass(['minor', 'service', 'path', 'track']), roadClass(['secondary', 'tertiary']), roadClass(['motorway', 'trunk', 'primary'])]),
  { ...labelLayer('live-road-label', LIVE, 'transportation_name', null, englishName, zoomValue(12, 10, 17, 13), '#806e59', { 'symbol-placement': 'line', 'symbol-spacing': 290 }), minzoom: 12.5 },
  labelLayer('live-place-label', LIVE, 'place', roadClass(['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']), englishName,
    zoomValue(8, 11, 15, 14), LABEL, { 'symbol-sort-key': ['coalesce', ['get', 'rank'], 30], 'text-padding': 4 }),
];

const withoutNullFilter = layer => layer.filter ? layer : Object.fromEntries(Object.entries(layer).filter(([key]) => key !== 'filter'));

function buildBaseStyle() {
  return {
    version: 8,
    glyphs: `${ASSET_ROOT}maps/fonts/{fontstack}/{range}.pbf`,
    sources: { [OVERVIEW]: { type: 'geojson', data: `${ASSET_ROOT}maps/bengaluru-overview.geojson`, attribution: ATTRIBUTION } },
    layers: [
      { id: 'paper', type: 'background', paint: { 'background-color': PAPER } },
      { id: 'local-paper', type: 'background', paint: { 'background-color': PAPER } },
      ...OVERVIEW_LAYERS,
    ],
  };
}

function toggleLayers(map, ids, visible) {
  const visibility = visible ? 'visible' : 'none';
  for (const id of ids) {
    if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') || 'visible') !== visibility) {
      map.setLayoutProperty(id, 'visibility', visibility);
    }
  }
}

function addOverlays(map) {
  map.addSource(HEAT_SOURCE, {
    type: 'geojson', data: EMPTY, cluster: true, maxzoom: MAX_MAP_ZOOM + 1,
    clusterMaxZoom: CLUSTER_DETAIL_ZOOM - 1, clusterRadius: 66,
    clusterProperties: {
      reportCount: ['+', ['get', 'count']],
      zoneCount: ['+', ['get', 'zoneUnit']],
      coolCount: ['+', ['get', 'coolUnit']],
    },
  });
  map.addSource('user-location', { type: 'geojson', data: EMPTY });
  map.addSource(COOL_PLACES_SOURCE, { type: 'geojson', data: EMPTY });
  map.addSource(FOCUS_SOURCE, { type: 'geojson', data: EMPTY, maxzoom: MAX_MAP_ZOOM + 1 });

  map.addLayer({
    id: COOL_PLACE_MARKER, type: 'circle', source: COOL_PLACES_SOURCE,
    paint: { 'circle-color': '#f6fff2', 'circle-radius': 10, 'circle-stroke-color': '#286448', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'cool-place-label', type: 'symbol', source: COOL_PLACES_SOURCE,
    layout: {
      'text-field': 'P', 'text-font': ['Noto Sans Regular'], 'text-size': 12,
      'text-allow-overlap': true, 'text-ignore-placement': true,
    },
    paint: { 'text-color': '#21573d' },
  });

  const zoneCount = ['coalesce', ['get', 'zoneCount'], 0];
  const isZoneCluster = ['>', zoneCount, 0];
  const reportCount = ['coalesce', ['get', 'reportCount'], ['get', 'count'], 0];
  const isCool = ['>', ['coalesce', ['get', 'coolCount'], ['get', 'coolUnit'], 0], 0];
  const focusColor = ['case', propIs('kind', 'cool'), '#0d5e60', '#853624'];
  const count = ['case', isZoneCluster, zoneCount, reportCount];
  const size = ['case', isZoneCluster, ['step', zoneCount, 25, 10, 28, 100, 31, 1000, 34],
    ['step', reportCount, 13, 3, 16, 10, 19, 25, 23, 70, 27]];
  map.addLayer({
    id: HEAT_HALO, type: 'circle', source: HEAT_SOURCE,
    paint: { 'circle-color': ['case', isCool, '#70c1b9', '#e49271'], 'circle-radius': ['+', size, 5], 'circle-opacity': 0.36 },
  });
  map.addLayer({
    id: HEAT_MARKER, type: 'circle', source: HEAT_SOURCE,
    layout: { 'circle-sort-key': count },
    paint: {
      'circle-color': ['case', isCool, ['step', count, '#1c746e', 10, '#166661', 25, '#115a57'],
        ['step', count, '#b54c32', 10, '#a83b29', 25, '#963421']],
      'circle-radius': size, 'circle-stroke-color': '#fff9ed', 'circle-stroke-width': 1.6,
    },
  });
  map.addLayer({
    id: 'hotspot-label', type: 'symbol', source: HEAT_SOURCE,
    layout: {
      'text-field': ['case', isZoneCluster, ['concat', ['to-string', zoneCount], ' zones'], ['to-string', reportCount]],
      'text-font': ['Noto Sans Regular'], 'text-size': ['case', isZoneCluster, 11, ['step', reportCount, 13, 1000, 10]],
      'symbol-sort-key': ['-', count],
    },
    paint: { 'text-color': '#fffdf6', 'text-halo-color': ['case', isCool, '#125551', '#a83b29'], 'text-halo-width': 0.45 },
  });
  map.addLayer({ id: 'location-ring', type: 'circle', source: 'user-location', paint: { 'circle-color': '#73a9f1', 'circle-radius': 16, 'circle-opacity': 0.2 } }, HEAT_HALO);
  map.addLayer({ id: 'location-dot', type: 'circle', source: 'user-location', paint: { 'circle-color': '#286bb4', 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }, HEAT_HALO);
  map.addLayer({
    id: 'focused-hotspot-ring', type: 'circle', source: FOCUS_SOURCE,
    filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 18, 'circle-color': 'transparent', 'circle-stroke-width': 2, 'circle-stroke-color': focusColor },
  });
  map.addLayer(lineLayer('focused-hotzone-radius', FOCUS_SOURCE, null, ['==', ['geometry-type'], 'LineString'], focusColor, 2.5));
}

export function createCityMap(container, { onSelect, onClusterSelect, onMapClick, onReady, onViewChange, onError, onBasemapChange, startOffline = false } = {}) {
  let map;
  let ready = false;
  let destroyed = false;
  let liveAdded = false;
  let liveActive = false;
  let localAdded = false;
  let localReady = false;
  let overviewReady = false;
  let basemap;
  let hotspots = [];
  let coolPlaceFeatures = [];
  let showingZones = false;
  let hotspotKind = 'hot';
  let hotspotRevision = 0;
  let placementPin;
  let placementKind;
  let onPinChange;
  let userLocation = null;
  let focusedFeatures = [];
  let nextView;

  const getCenter = () => map?.getCenter().toArray() ?? [...CITY_CENTER];
  const getZoom = () => map?.getZoom() ?? 10.5;
  const reset = (duration = 400) => {
    const handset = window.matchMedia('(max-width: 760px)').matches;
    const height = container.clientHeight;
    const padding = handset
      ? { top: Math.min(116, height * 0.2), bottom: Math.min(148, height * 0.28), left: 24, right: 24 }
      : { top: 74, bottom: 58, left: 24, right: 24 };
    map?.fitBounds(CITY_BOUNDS, { duration, maxZoom: 11.3, padding });
  };
  const write = (id, features) => map?.getSource(id)?.setData(collection(features));

  function updateHotspots() {
    if (!ready) return;
    const points = hotspots
      .filter(({ coordinates, count }) => isPoint(coordinates) && Number.isSafeInteger(count) && count > 0)
      .map(({ id, coordinates, count }) => feature('Point', coordinates, {
        id, count, zoneUnit: showingZones ? 1 : 0, coolUnit: hotspotKind === 'cool' ? 1 : 0,
      }));
    write(HEAT_SOURCE, points);
  }

  function endPin() {
    placementPin?.remove();
    placementPin = undefined;
    placementKind = undefined;
    onPinChange = undefined;
  }

  function beginPin(coordinates, onChange, { kind = 'hot' } = {}) {
    if (!map || destroyed) return;
    if (placementPin && placementKind !== kind) endPin();
    onPinChange = onChange;
    if (!placementPin) {
      const placeName = kind === 'cool' ? 'cool spot' : 'hotspot';
      const marker = new Marker({ color: kind === 'cool' ? '#1c746e' : '#b6442c', draggable: true, className: 'placement-pin' });
      placementPin = marker;
      placementKind = kind;
      const element = marker.getElement();
      element.tabIndex = 0;
      element.setAttribute('aria-label', `Move the ${placeName} pin with the arrow keys. Hold Shift for a larger move.`);
      element.title = `Drag to move the ${placeName} pin`;
      const pinMoved = () => {
        if (placementPin === marker) onPinChange?.(marker.getLngLat().toArray());
      };
      marker.on('drag', pinMoved);
      marker.on('dragend', pinMoved);
      element.addEventListener('keydown', (event) => {
        const direction = Object.hasOwn(arrowMoves, event.key) && arrowMoves[event.key];
        if (!direction || placementPin !== marker || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        const { x, y } = map.project(marker.getLngLat());
        const step = event.shiftKey ? 12 : 2;
        marker.setLngLat(map.unproject([x + direction[0] * step, y + direction[1] * step]));
        pinMoved();
      });
      marker.setLngLat(coordinates).addTo(map);
      return;
    }
    placementPin.setLngLat(coordinates);
  }

  function announceBasemap(mode) {
    if (mode === basemap) return;
    const isFirstBasemap = !basemap;
    basemap = mode;
    if (isFirstBasemap) onReady?.({ offline: mode === 'local' });
    onBasemapChange?.(mode);
  }

  function startLocal() {
    if (!ready || destroyed || localAdded || liveActive || getZoom() < LOCAL_DETAIL_ZOOM) return;
    localAdded = true;
    map.addSource(OFFLINE, {
      type: 'geojson', data: `${ASSET_ROOT}maps/bengaluru.geojson`, attribution: ATTRIBUTION,
      tolerance: 1.5, buffer: 64,
    });
    for (const layer of LOCAL_LAYERS) map.addLayer(layer, COOL_PLACE_MARKER);
  }

  function updateBasemapLayers() {
    const detailed = localReady && getZoom() >= LOCAL_DETAIL_ZOOM;
    toggleLayers(map, ['local-paper'], !liveActive);
    toggleLayers(map, OVERVIEW_LAYERS.map(layer => layer.id), !liveActive && !detailed);
    toggleLayers(map, LOCAL_LAYERS.map(layer => layer.id), !liveActive && (detailed || !localReady));
  }

  function showLive(active) {
    if (destroyed || active === liveActive) return;
    liveActive = active;
    updateBasemapLayers();
    if (active) announceBasemap('live');
    else if (overviewReady || localReady) announceBasemap('local');
  }

  function onSourceReady(sourceId) {
    if (sourceId === LIVE && liveAdded) showLive(true);
    if (sourceId === OVERVIEW && !overviewReady) {
      overviewReady = true;
      if (!liveActive && ready) announceBasemap('local');
    }
    if (sourceId === OFFLINE && localAdded && !localReady) {
      localReady = true;
      updateBasemapLayers();
      if (!liveActive) announceBasemap('local');
    }
  }

  function removeLive() {
    if (!ready || destroyed) return;
    if (liveAdded) {
      showLive(false);
      for (const layer of LIVE_LAYERS) {
        if (map.getLayer(layer.id)) map.removeLayer(layer.id);
      }
      if (map.getSource(LIVE)) map.removeSource(LIVE);
      liveAdded = false;
    }
    startLocal();
  }

  function startLive() {
    if (!ready || destroyed || liveAdded || !navigator.onLine || startOffline) return;
    liveAdded = true;
    map.addSource(LIVE, { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: LIVE_ATTRIBUTION });
    for (const layer of LIVE_LAYERS) map.addLayer(withoutNullFilter(layer), 'local-paper');
  }

  function hit(point) {
    const candidates = map.queryRenderedFeatures([[point.x - 7, point.y - 7], [point.x + 7, point.y + 7]], {
      layers: [HEAT_MARKER, COOL_PLACE_MARKER],
    });
    let closest;
    let bestDistance = Infinity;
    for (const candidate of candidates) {
      const center = map.project(candidate.geometry.coordinates);
      const distance = Math.hypot(center.x - point.x, center.y - point.y);
      if (distance < bestDistance) {
        closest = candidate;
        bestDistance = distance;
      }
    }
    return closest;
  }

  async function openCluster(target) {
    const source = map.getSource(HEAT_SOURCE);
    const revision = hotspotRevision;
    const { cluster_id: clusterId, point_count: pointCount } = target.properties;
    const current = () => !destroyed && revision === hotspotRevision;

    if (getZoom() < CLUSTER_DETAIL_ZOOM) {
      try {
        const zoom = await source.getClusterExpansionZoom(clusterId);
        if (!current()) return;
        if (zoom > getZoom() && zoom <= MAX_MAP_ZOOM) {
          map.easeTo({ center: target.geometry.coordinates, zoom, duration: 420 });
          return;
        }
      } catch { /* Try the member list if the group cannot be expanded. */ }
    }
    if (!current()) return;
    try {
      const members = await source.getClusterLeaves(clusterId, pointCount, 0);
      if (current()) onClusterSelect?.(members.map(({ properties }) => properties.id));
    } catch { /* The report feed may have changed while the cluster was opening. */ }
  }

  try {
    map = new MapLibreMap({
      container, style: buildBaseStyle(), center: CITY_CENTER, zoom: 10.5,
      minZoom: 8.7, maxZoom: MAX_MAP_ZOOM, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      renderWorldCopies: false, attributionControl: false, maxPitch: 0,
      transformRequest: (url, type) => {
        if (type === 'Glyphs' && url.startsWith(ASSET_ROOT) && !url.endsWith('/0-255.pbf')) {
          return { url: url.replace(`${ASSET_ROOT}maps/`, 'https://tiles.openfreemap.org/') };
        }
        return { url };
      },
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new AttributionControl({ compact: true, customAttribution: ATTRIBUTION }), 'bottom-right');
    map.getCanvas().setAttribute('aria-label', 'Interactive map of Bengaluru');

    map.once('style.load', () => {
      addOverlays(map);
      ready = true;
      updateHotspots();
      write(COOL_PLACES_SOURCE, coolPlaceFeatures);
      write('user-location', userLocation ? [feature('Point', userLocation)] : []);
      write(FOCUS_SOURCE, focusedFeatures);
      if (!nextView) reset(0);
      else if (nextView.offset) map.easeTo({ ...nextView, duration: 0 });
      else map.jumpTo(nextView);
      startLive();
      startLocal();
      if (overviewReady && !liveActive) announceBasemap('local');
    });
    map.on('idle', () => {
      if (liveAdded && map.isSourceLoaded(LIVE)) onSourceReady(LIVE);
      if (map.isSourceLoaded(OVERVIEW)) onSourceReady(OVERVIEW);
      if (localAdded && map.isSourceLoaded(OFFLINE)) onSourceReady(OFFLINE);
    });
    map.on('sourcedata', event => {
      if (event.isSourceLoaded && (event.coord || event.sourceDataType === 'idle')) onSourceReady(event.sourceId);
    });
    map.on('error', ({ error, sourceId }) => {
      if (sourceId === LIVE || String(error?.message).includes('tiles.openfreemap.org/planet')) {
        if (liveAdded) queueMicrotask(removeLive);
      } else if (sourceId === OFFLINE || sourceId === OVERVIEW || String(error?.message).includes('maps/bengaluru')) {
        onError?.('The stored street map could not be loaded. The live map will be used when available.');
      }
    });
    map.on('moveend', () => {
      if (ready) {
        startLocal();
        updateBasemapLayers();
      }
      onViewChange?.({ coordinates: getCenter(), zoom: getZoom() });
    });
    map.on('mousemove', event => {
      if (ready) map.getCanvas().style.cursor = hit(event.point) ? 'pointer' : '';
    });
    map.on('click', event => {
      if (placementPin?.getElement().contains(event.originalEvent.target)) return;
      if (onMapClick?.(event.lngLat.toArray()) || !ready) return;
      const target = hit(event.point);
      if (!target) return;
      if (target.properties.cluster) {
        void openCluster(target);
      } else {
        onSelect?.({ type: target.layer.id === COOL_PLACE_MARKER ? 'cool-place' : 'hotspot', id: target.properties.id });
      }
    });
    window.addEventListener('offline', removeLive);
    window.addEventListener('online', startLive);
  } catch {
    queueMicrotask(() => onError?.('Interactive map graphics are unavailable on this device. Try a current browser with graphics acceleration.'));
  }

  return {
    setHotspots(nextHotspots = [], { zones = false, kind = 'hot' } = {}) {
      hotspots = nextHotspots;
      showingZones = zones;
      hotspotKind = kind;
      hotspotRevision += 1;
      updateHotspots();
    },
    setCoolPlaces(places = []) {
      coolPlaceFeatures = places
        .filter(({ coordinates }) => isPoint(coordinates))
        .map(({ id, coordinates }) => feature('Point', coordinates, { id }));
      write(COOL_PLACES_SOURCE, coolPlaceFeatures);
    },
    setFocusedLocation(coordinates, { radiusMetres, kind = 'hot' } = {}) {
      focusedFeatures = coordinates ? [Number.isFinite(radiusMetres) && radiusMetres > 0
        ? geographicRing(coordinates, radiusMetres, { kind }) : feature('Point', coordinates, { kind })] : [];
      write(FOCUS_SOURCE, focusedFeatures);
    },
    beginPin,
    setPin(coordinates) {
      placementPin?.setLngLat(coordinates);
    },
    endPin,
    flyTo(coordinates, zoom = 14.1, { offset } = {}) {
      const view = { center: coordinates, zoom, ...(offset && { offset }) };
      if (ready) map.flyTo({ ...view, duration: 650 });
      else nextView = view;
    },
    reset: () => reset(),
    getCenter,
    getZoom,
    getVisibleCenter(bottomInset = 0) {
      return map?.unproject([container.clientWidth / 2, (container.clientHeight - bottomInset) / 2]).toArray() ?? getCenter();
    },
    setUserLocation(coordinates) {
      userLocation = coordinates;
      write('user-location', coordinates ? [feature('Point', coordinates)] : []);
    },
    resize: () => map?.resize(),
    destroy() {
      destroyed = true;
      window.removeEventListener('offline', removeLive);
      window.removeEventListener('online', startLive);
      endPin();
      map?.remove();
      map = undefined;
      ready = false;
    },
  };
}
