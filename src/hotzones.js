import { CITY_CENTER, neighborhoodAt } from './places.js';

export const MIN_HOTZONE_REPORTS = 3;
export const HOTZONE_RADIUS_METRES = 20;

const radius = HOTZONE_RADIUS_METRES;
const diameter = 2 * radius;
const metresPerDegree = 6_371_008.8 * Math.PI / 180;
const longitudeScale = metresPerDegree * Math.cos(CITY_CENTER[1] * Math.PI / 180);
const tolerance = 1e-6;
const dayMs = 86_400_000;
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const inCircle = (a, b) => distanceSquared(a, b) <= (radius + tolerance) ** 2;
const bucketKey = (x, y) => `${x}:${y}`;

function reportSites(reports) {
  const sites = new Map();
  const uniqueReports = new Map(reports.map((report) => [report.id, report]));
  for (const report of [...uniqueReports.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const [longitude, latitude] = report.coordinates ?? [];
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    const key = `${longitude},${latitude}`;
    if (!sites.has(key)) sites.set(key, {
      x: (longitude - CITY_CENTER[0]) * longitudeScale,
      y: (latitude - CITY_CENTER[1]) * metresPerDegree,
      index: sites.size,
      reports: [],
      latest: '',
    });
    const site = sites.get(key);
    site.reports.push(report);
    if (report.reportedOn > site.latest) site.latest = report.reportedOn;
  }
  return [...sites.values()];
}

function makeIndex(sites) {
  const buckets = new Map();
  for (const site of sites) {
    const key = bucketKey(Math.floor(site.x / diameter), Math.floor(site.y / diameter));
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(site);
  }
  return function nearby(center, range, includes) {
    const matches = [];
    for (let x = Math.floor((center.x - range) / diameter); x <= Math.floor((center.x + range) / diameter); x += 1) {
      for (let y = Math.floor((center.y - range) / diameter); y <= Math.floor((center.y + range) / diameter); y += 1) {
        for (const site of buckets.get(bucketKey(x, y)) ?? []) {
          if (includes(center, site)) matches.push(site);
        }
      }
    }
    return matches;
  };
}

function centroid(sites) {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const site of sites) {
    x += site.x * site.reports.length;
    y += site.y * site.reports.length;
    count += site.reports.length;
  }
  return { x: x / count, y: y / count };
}

function candidateCircles(sites) {
  const nearby = makeIndex(sites);
  const candidates = new Map();

  function consider(center, members = nearby(center, radius + tolerance, inCircle)) {
    let count = 0;
    let spread = 0;
    let latest = '';
    for (const site of members) {
      count += site.reports.length;
      spread += distanceSquared(site, center) * site.reports.length;
      if (site.latest > latest) latest = site.latest;
    }
    if (count < 2) return;
    const key = members.map((site) => site.index).sort((a, b) => a - b).join(',');
    const existing = candidates.get(key);
    if (!existing || spread + tolerance < existing.spread) candidates.set(key, { center, members, count, latest, spread, key });
  }

  const neighbors = sites.map((site) => nearby(site, diameter + tolerance,
    (a, b) => distanceSquared(a, b) <= (diameter + tolerance) ** 2));
  const visited = new Set();
  for (const seed of sites) {
    if (visited.has(seed.index)) continue;
    visited.add(seed.index);
    const pocket = [seed];
    for (const site of pocket) {
      for (const neighbor of neighbors[site.index]) {
        if (visited.has(neighbor.index)) continue;
        visited.add(neighbor.index);
        pocket.push(neighbor);
      }
    }

    // When the whole pocket fits one disk, no other centre can add any demand there.
    const middle = centroid(pocket);
    if (pocket.every((site) => inCircle(middle, site))) {
      consider(middle, pocket);
      continue;
    }

    for (const left of pocket) {
      consider(left);
      for (const right of neighbors[left.index]) {
        if (left.index >= right.index) continue;
        const dx = right.x - left.x;
        const dy = right.y - left.y;
        const separation = Math.hypot(dx, dy);
        if (separation <= tolerance) continue;
        const midpoint = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
        consider(midpoint);
        // The two circle intersections are the centres where both reports lie on the rim.
        const offset = Math.sqrt(Math.max(0, radius ** 2 - (separation / 2) ** 2)) / separation;
        if (!offset) continue;
        consider({ x: midpoint.x - dy * offset, y: midpoint.y + dx * offset });
        consider({ x: midpoint.x + dy * offset, y: midpoint.y - dx * offset });
      }
    }
  }

  const roundedSpread = ({ spread }) => Math.round(spread / tolerance);
  return [...candidates.values()].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest)
    || roundedSpread(a) - roundedSpread(b) || a.key.localeCompare(b.key));
}

function summarize(center, members, markerId) {
  const coordinates = [CITY_CENTER[0] + center.x / longitudeScale, CITY_CENTER[1] + center.y / metresPerDegree];
  const lastReportedAt = members.reduce((latest, report) => report.reportedOn > latest ? report.reportedOn : latest, '');
  return {
    id: markerId, coordinates, count: members.length, label: neighborhoodAt(coordinates),
    last_reported_at: lastReportedAt, reportIds: members.map(({ id }) => id).sort(),
    reportDays: members.map(({ reportedOn }) => reportedOn).filter(Boolean),
  };
}

export function analyzeHotspots(reports) {
  const sites = reportSites(reports);
  const assigned = new Set();
  const zones = [];
  const groups = [];

  for (const { center, members } of candidateCircles(sites)) {
    const all = members.flatMap((site) => site.reports);
    const unassigned = all.filter(({ id }) => !assigned.has(id));
    // Keep a second pocket only when it contributes at least two previously ungrouped reports.
    if (unassigned.length < 2) continue;
    const markerId = 'hotzone-' + unassigned.map(({ id }) => id).sort()[0];
    const group = summarize(center, unassigned, markerId);
    groups.push(group);
    if (all.length >= MIN_HOTZONE_REPORTS) zones.push(all.length === unassigned.length ? group : summarize(center, all, markerId));
    for (const { id } of unassigned) assigned.add(id);
  }

  for (const site of sites) {
    for (const report of site.reports) {
      if (assigned.has(report.id)) continue;
      groups.push({ id: report.id, coordinates: report.coordinates, count: 1, reportIds: [report.id] });
    }
  }

  return { zones, groups };
}

export function analyzeZoneActivity(zones, now = new Date()) {
  const today = Date.parse(localDay.format(now));
  const dates = Array.from({ length: 7 }, (_, index) => new Date(today - (6 - index) * dayMs).toISOString().slice(0, 10));
  return new Map(zones.map((zone) => {
    const totals = new Map();
    for (const date of zone.reportDays) totals.set(date, (totals.get(date) ?? 0) + 1);
    const days = dates.map((date) => ({ date, count: totals.get(date) ?? 0 }));
    return [zone.id, {
      recentCount: days.reduce((total, day) => total + day.count, 0),
      activeDays: totals.size,
      days,
    }];
  }));
}

export function hotzoneCsv(zones, now = new Date()) {
  if (!zones.length) return '';
  const activity = analyzeZoneActivity(zones, now);
  const dateColumns = activity.get(zones[0].id).days.map(({ date }) => 'Active reports on ' + date + ' (IST)');
  const header = ['Rank', 'Area', 'Centre latitude', 'Centre longitude', 'Radius (m)', 'Active reports',
    'Active reports in last 7 days', 'Days with active reports', 'Last reported date (IST)', ...dateColumns];
  const rows = zones.map((zone, index) => {
    const { recentCount, activeDays, days } = activity.get(zone.id);
    const [longitude, latitude] = zone.coordinates;
    const label = '"' + zone.label.replaceAll('"', '""') + '"';
    return [index + 1, label, latitude.toFixed(5), longitude.toFixed(5), radius, zone.count,
      recentCount, activeDays, zone.last_reported_at, ...days.map(({ count }) => count)];
  });
  return [header, ...rows].map((row) => row.join(',')).join('\r\n');
}
