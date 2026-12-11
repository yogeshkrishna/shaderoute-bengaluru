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

export function groupNearbyReports(reports) {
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
    const bucket = buckets.get(key) ?? new Set();
    const point = { id: report.id, coordinates: report.coordinates, reportedOn: report.reportedOn, x, y, bucket };
    bucket.add(point);
    buckets.set(key, bucket);
    points.push(point);
  }

  const zones = [];
  for (const seed of points) {
    if (!seed.bucket.delete(seed)) continue;
    const group = [seed];
    // Each report must be within the radius of the displayed anchor.
    for (let x = seed.x - 1; x <= seed.x + 1; x += 1) {
      for (let y = seed.y - 1; y <= seed.y + 1; y += 1) {
        const bucket = buckets.get(bucketKey(x, y));
        if (!bucket) continue;
        for (const candidate of bucket) {
          if (isNearby(seed, candidate)) {
            bucket.delete(candidate);
            group.push(candidate);
          }
        }
      }
    }
    zones.push(summarize(seed, group));
  }

  return zones.sort((a, b) => b.count - a.count || b.last_reported_at.localeCompare(a.last_reported_at) || a.id.localeCompare(b.id));
}
