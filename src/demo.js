import { PLACES } from './places.js';

function exampleReports(examples, now) {
  const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const today = Date.parse(dayFormat.format(now));
  const offsets = [[0, 0], [0, 0.00006], [0.00005, 0], [0, -0.000075], [-0.000065, 0], [0.000035, 0.000045]];
  return examples.flatMap(([id, count], zoneIndex) => {
    const place = PLACES.find((entry) => entry.id === id);
    const [longitude, latitude] = place.coordinates;
    return offsets.slice(0, count).map(([east, north], index) => ({
      id: 'demo-' + id + '-' + index,
      coordinates: [longitude + east, latitude + north],
      precise: true,
      label: place.name,
      reportedOn: new Date(today - ((index + zoneIndex * 2) % 7) * 86_400_000).toISOString().slice(0, 10),
    }));
  });
}

export function demoReports(now = new Date()) {
  return exampleReports([['jayanagar', 6], ['whitefield', 5], ['yelahanka', 4], ['kengeri', 3]], now);
}

export function sampleReports(now = new Date()) {
  return exampleReports([['whitefield', 4], ['yelahanka', 3]], now).map((report) => ({ ...report, sample: true }));
}
