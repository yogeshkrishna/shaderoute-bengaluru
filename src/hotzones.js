import { CITY_BOUNDS, neighborhoodAt } from './places.js';

export const MIN_HOTZONE_REPORTS = 3;
export const HOTZONE_RADIUS_METRES = 20;

const METRES_PER_DEGREE = 111_320;
const radians = (degrees) => degrees * Math.PI / 180;
const longitudeBucketScale = METRES_PER_DEGREE * Math.cos(radians(CITY_BOUNDS[3]));
const bucketKey = (x, y) => `${x}:${y}`;

function isNearby(a, b) {
  const [aLng, aLat] = a.coordinates;
  const [bLng, bLat] = b.coordinates;
  const atLatitude = Math.cos(radians((aLat + bLat) / 2));
  return METRES_PER_DEGREE * Math.hypot((aLng - bLng) * atLatitude, aLat - bLat) <= HOTZONE_RADIUS_METRES;
}

function summarize(anchor, group) {
  const { coordinates } = anchor;
  const latestReport = group.reduce((latest, { reportedOn }) => reportedOn > latest ? reportedOn : latest, '');
  return {
    id: group.length === 1 ? anchor.id : 'hotzone-' + anchor.id,
    coordinates, count: group.length, label: neighborhoodAt(coordinates),
    last_reported_at: latestReport, reportIds: group.map(({ id }) => id).sort(),
  };
}

const rankByCount = (a, b) => b.count - a.count || b.last_reported_at.localeCompare(a.last_reported_at) || a.id.localeCompare(b.id);

function indexReports(reports) {
  const buckets = new Map();
  const points = [];
  const byId = new Map(reports.map((report) => [report.id, report]));

  for (const report of [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const [longitude, latitude] = report.coordinates ?? [];
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    // Use the shortest longitude metre scale in the city so a nearby report
    // always falls in this bucket or an immediate neighbour.
    const x = Math.floor((longitude - CITY_BOUNDS[0]) * longitudeBucketScale / HOTZONE_RADIUS_METRES);
    const y = Math.floor((latitude - CITY_BOUNDS[1]) * METRES_PER_DEGREE / HOTZONE_RADIUS_METRES);
    const key = bucketKey(x, y);
    const bucket = buckets.get(key) ?? [];
    const point = { id: report.id, coordinates: report.coordinates, reportedOn: report.reportedOn, x, y };
    bucket.push(point);
    buckets.set(key, bucket);
    points.push(point);
  }
  return { buckets, points };
}

function* nearbyReports(anchor, buckets) {
  for (let x = anchor.x - 1; x <= anchor.x + 1; x += 1) {
    for (let y = anchor.y - 1; y <= anchor.y + 1; y += 1) {
      for (const candidate of buckets.get(bucketKey(x, y)) ?? []) {
        if (isNearby(anchor, candidate)) yield candidate;
      }
    }
  }
}

export function groupNearbyReports(reports) {
  const { buckets, points } = indexReports(reports);
  const assigned = new Set();
  const zones = [];
  for (const seed of points) {
    if (assigned.has(seed.id)) continue;
    const group = [];
    for (const candidate of nearbyReports(seed, buckets)) {
      if (assigned.has(candidate.id)) continue;
      assigned.add(candidate.id);
      group.push(candidate);
    }
    zones.push(summarize(seed, group));
  }

  return zones.sort(rankByCount);
}

export function rankHotzones(reports) {
  const { buckets, points } = indexReports(reports);
  const centers = new Set();
  const candidates = [];

  for (const center of points) {
    const key = center.coordinates.join(',');
    if (centers.has(key)) continue;
    centers.add(key);
    let count = 0;
    let latestReport = '';
    for (const report of nearbyReports(center, buckets)) {
      count += 1;
      if (report.reportedOn > latestReport) latestReport = report.reportedOn;
    }
    if (count >= MIN_HOTZONE_REPORTS) candidates.push({ id: center.id, center, count, last_reported_at: latestReport });
  }

  const coveredCenters = new Set();
  const zones = [];
  for (const { center } of candidates.sort(rankByCount)) {
    if (coveredCenters.has(center.id)) continue;
    const members = [...nearbyReports(center, buckets)];
    // Suppress nearby duplicate centers while keeping each radius's complete count.
    for (const { id } of members) coveredCenters.add(id);
    zones.push(summarize(center, members));
  }
  return zones;
}
