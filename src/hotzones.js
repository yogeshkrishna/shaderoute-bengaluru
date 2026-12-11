import { CITY_BOUNDS, neighborhoodAt } from './places.js';

export const MIN_HOTZONE_REPORTS = 3;

const LINK_DISTANCE_METRES = 225;
const METRES_PER_DEGREE = 111_320;
const radians = (degrees) => degrees * Math.PI / 180;
const longitudeBucketScale = METRES_PER_DEGREE * Math.cos(radians(CITY_BOUNDS[3]));
const bucketKey = (x, y) => `${x}:${y}`;

function isNearby(a, b) {
  const [aLng, aLat] = a.coordinates;
  const [bLng, bLat] = b.coordinates;
  const atLatitude = Math.cos(radians((aLat + bLat) / 2));
  return METRES_PER_DEGREE * Math.hypot((aLng - bLng) * atLatitude, aLat - bLat) <= LINK_DISTANCE_METRES;
}

function summarize(group) {
  const reportIds = group.map(({ id }) => id).sort();
  const total = [0, 0];
  let latestReport = '';
  for (const report of group) {
    total[0] += report.coordinates[0];
    total[1] += report.coordinates[1];
    if (report.reportedOn > latestReport) latestReport = report.reportedOn;
  }
  const coordinates = total.map((coordinate) => coordinate / group.length);
  return {
    id: `hotzone-${reportIds[0]}`, coordinates, count: group.length, label: neighborhoodAt(coordinates),
    last_reported_at: latestReport, reportIds,
  };
}

export function groupHotzones(reports) {
  const buckets = new Map();
  const points = [];
  const byId = new Map(reports.map((report) => [report.id, report]));

  for (const report of [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const [longitude, latitude] = report.coordinates ?? [];
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    // Use the shortest longitude metre scale in the city so a nearby report
    // always falls in this bucket or an immediate neighbour.
    const x = Math.floor((longitude - CITY_BOUNDS[0]) * longitudeBucketScale / LINK_DISTANCE_METRES);
    const y = Math.floor((latitude - CITY_BOUNDS[1]) * METRES_PER_DEGREE / LINK_DISTANCE_METRES);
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
    for (let index = 0; index < group.length; index += 1) {
      const point = group[index];
      for (let x = point.x - 1; x <= point.x + 1; x += 1) {
        for (let y = point.y - 1; y <= point.y + 1; y += 1) {
          const bucket = buckets.get(bucketKey(x, y));
          if (!bucket) continue;
          for (const candidate of bucket) {
            if (isNearby(point, candidate)) {
              bucket.delete(candidate);
              group.push(candidate);
            }
          }
        }
      }
    }
    if (group.length >= MIN_HOTZONE_REPORTS) zones.push(summarize(group));
  }

  return zones.sort((a, b) => b.count - a.count || b.last_reported_at.localeCompare(a.last_reported_at) || a.id.localeCompare(b.id));
}
