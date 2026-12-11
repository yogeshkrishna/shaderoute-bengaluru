import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeHotspots, analyzeZoneActivity, HOTZONE_RADIUS_METRES, hotzoneCsv } from '../src/hotzones.js';
import { CITY_CENTER } from '../src/places.js';

const metresPerDegree = 6_371_008.8 * Math.PI / 180;
const longitudeScale = metresPerDegree * Math.cos(CITY_CENTER[1] * Math.PI / 180);

function report(id, x, y, reportedOn = '2026-12-10') {
  return {
    id,
    coordinates: [CITY_CENTER[0] + x / longitudeScale, CITY_CENTER[1] + y / metresPerDegree],
    reportedOn,
  };
}

function distance(a, b) {
  return Math.hypot((a[0] - b[0]) * longitudeScale, (a[1] - b[1]) * metresPerDegree);
}

function assertRadiusMembership(zones, reports) {
  for (const zone of zones) {
    const inside = reports.filter(({ coordinates }) => distance(coordinates, zone.coordinates) <= HOTZONE_RADIUS_METRES + 1e-6);
    assert.deepEqual(zone.reportIds, inside.map(({ id }) => id).sort());
    assert.equal(zone.count, inside.length);
  }
}

function assertStreetPartition(groups, reports) {
  assert.deepEqual(groups.flatMap(({ reportIds }) => reportIds).sort(), reports.map(({ id }) => id).sort());
  for (const group of groups) {
    assert.equal(group.count, group.reportIds.length);
    for (const id of group.reportIds) {
      const { coordinates } = reports.find((report) => report.id === id);
      assert.ok(distance(coordinates, group.coordinates) <= HOTZONE_RADIUS_METRES + 1e-6);
    }
  }
}

test('finds a triangle that fits a circle between pins even with a connected outlier', () => {
  const halfWidth = Math.sqrt(3) * 19.5 / 2;
  const reports = [report('north', 0, 19.5), report('west', -halfWidth, -9.75),
    report('east', halfWidth, -9.75), report('outlier', 0, 49)];
  const { zones, groups } = analyzeHotspots(reports);

  assert.deepEqual(zones.map(({ reportIds }) => reportIds), [['east', 'north', 'west']]);
  assert.deepEqual(groups.map(({ count }) => count), [3, 1]);
  assertRadiusMembership(zones, reports);
  assertStreetPartition(groups, reports);
});

test('does not stretch a twenty-metre circle along a chain of nearby pins', () => {
  const reports = [0, 18, 36, 54, 72].map((y, index) => report(String(index), 0, y));
  const { zones, groups } = analyzeHotspots(reports);

  assert.deepEqual(zones.map(({ count }) => count), [3, 3]);
  assert.deepEqual(groups.map(({ count }) => count), [3, 2]);
  assertRadiusMembership(zones, reports);
  assertStreetPartition(groups, reports);
});

test('overlapping zones count shared reports and require two new reports for another zone', () => {
  const reports = [-18, -17, -16, 0, 19, 35, 36].map((y, index) => report(String(index), 0, y));
  const { zones, groups } = analyzeHotspots(reports);

  assert.deepEqual(zones.map(({ reportIds }) => reportIds), [['0', '1', '2', '3', '4'], ['3', '4', '5', '6']]);
  assert.deepEqual(zones.map(({ count }) => count), [5, 4]);
  assert.deepEqual(groups.map(({ count }) => count), [5, 2]);
  assertRadiusMembership(zones, reports);
  assertStreetPartition(groups, reports);
  assert.deepEqual(analyzeHotspots([...reports].reverse()), { zones, groups });

  const singleNewReport = reports.slice(0, -1);
  const remaining = analyzeHotspots(singleNewReport);
  assert.deepEqual(remaining.zones.map(({ count }) => count), [5]);
  assert.deepEqual(remaining.groups.map(({ count }) => count), [5, 1]);
  assertStreetPartition(remaining.groups, singleNewReport);
});

test('includes points just inside the radius and excludes a span wider than the diameter', () => {
  const inside = [report('south', 0, -19.99), report('middle', 0, 0), report('north', 0, 19.99)];
  const outside = [report('south', 0, -20.01), report('middle', 0, 0), report('north', 0, 20.01)];
  const exact = analyzeHotspots(inside);
  const split = analyzeHotspots(outside);

  assert.deepEqual(exact.zones.map(({ count }) => count), [3]);
  assertRadiusMembership(exact.zones, inside);
  assert.equal(split.zones.length, 0);
  assert.deepEqual(split.groups.map(({ count }) => count), [2, 1]);
  assertStreetPartition(split.groups, outside);
});

test('seven-day activity rolls over at Bengaluru midnight', () => {
  const zones = [{ id: 'zone', reportDays: ['2026-12-02', '2026-12-03', '2026-12-03', '2026-12-04', '2026-12-09', '2026-12-09', '2026-12-10'] }];
  const before = analyzeZoneActivity(zones, new Date('2026-12-09T18:29:59.999Z')).get('zone');
  const after = analyzeZoneActivity(zones, new Date('2026-12-09T18:30:00.000Z')).get('zone');

  assert.deepEqual(before.days.map(({ date }) => date), ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(after.days.map(({ date }) => date), ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
  assert.deepEqual(before.days.map(({ count }) => count), [2, 1, 0, 0, 0, 0, 2]);
  assert.deepEqual(after.days.map(({ count }) => count), [1, 0, 0, 0, 0, 2, 1]);
  assert.equal(before.recentCount, 5);
  assert.equal(after.recentCount, 4);
  assert.equal(after.activeDays, 5);
});

test('CSV exports ranked aggregate activity without report IDs or individual pins', () => {
  const reports = [report('individual-a', 0, 0, '2026-12-04'), report('individual-b', 1, 2),
    report('individual-c', 2, 3), report('individual-d', 3, 3, '2026-11-29'),
    report('far-a', 500, 0), report('far-b', 501, 0), report('far-c', 502, 0)];
  const { zones } = analyzeHotspots(reports);
  const csv = hotzoneCsv(zones, new Date('2026-12-10T06:00:00Z'));
  const [header, first, second] = csv.split('\r\n');
  assert.match(header, /Active reports on 2026-12-04 \(IST\).*Active reports on 2026-12-10 \(IST\)$/);
  assert.match(first, /^1,.*?,20,4,3,3,2026-12-10,1,0,0,0,0,0,2$/);
  assert.match(second, /^2,.*?,20,3,3,1,2026-12-10,0,0,0,0,0,0,3$/);
  assert.doesNotMatch(csv, /individual-|far-/);
});
