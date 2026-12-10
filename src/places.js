export const CITY_CENTER = [77.5946, 12.975];
export const CITY_BOUNDS = [77.35, 12.70, 77.90, 13.25];

const locations = [
  ['indiranagar', 'Indiranagar', 'East Bengaluru', 77.6408, 12.9735],
  ['koramangala', 'Koramangala', 'South Bengaluru', 77.6235, 12.9347],
  ['jayanagar', 'Jayanagar', 'South Bengaluru', 77.5837, 12.925],
  ['whitefield', 'Whitefield', 'East Bengaluru', 77.7464, 12.9698],
  ['hebbal', 'Hebbal', 'North Bengaluru', 77.597, 13.0452],
  ['malleshwaram', 'Malleshwaram', 'Northwest Bengaluru', 77.5716, 13.0031, 'Malleswaram'],
  ['mg-road', 'MG Road', 'Central Bengaluru', 77.6097, 12.9755, 'Mahatma Gandhi Road', true],
  ['cubbon-park', 'Cubbon Park', 'Central Bengaluru', 77.5928, 12.9766, '', true],
  ['hsr-layout', 'HSR Layout', 'Southeast Bengaluru', 77.6388, 12.9116],
  ['basavanagudi', 'Basavanagudi', 'South Bengaluru', 77.5729, 12.9422],
  ['marathahalli', 'Marathahalli', 'East Bengaluru', 77.6991, 12.9565],
  ['bellandur', 'Bellandur', 'Southeast Bengaluru', 77.678, 12.9299],
  ['domlur', 'Domlur', 'East Bengaluru', 77.6357, 12.9626],
  ['banashankari', 'Banashankari', 'Southwest Bengaluru', 77.5557, 12.9255],
  ['jp-nagar', 'JP Nagar', 'South Bengaluru', 77.585, 12.9021, 'J P Nagar Jayaprakash Nagar'],
  ['btm-layout', 'BTM Layout', 'South Bengaluru', 77.6101, 12.9166],
  ['bilekahalli', 'Bilekahalli', 'South Bengaluru', 77.6045, 12.8976],
  ['electronic-city', 'Electronic City', 'Southeast Bengaluru', 77.672, 12.8458],
  ['kengeri', 'Kengeri', 'Southwest Bengaluru', 77.4873, 12.9142],
  // The bundled OpenStreetMap basemap spells the Kengeri locality Mailasandra.
  ['mylasandra-kengeri', 'Mylasandra', 'Kengeri, Southwest Bengaluru', 77.49323, 12.91594, 'Mailasandra Mysuru Road'],
  ['pattanagere', 'Pattanagere', 'Southwest Bengaluru', 77.5067, 12.92006],
  ['rvce', 'RV College of Engineering', 'Mysuru Road', 77.5006, 12.9237, 'RVCE Mysore Road', true],
  ['rajarajeshwari-nagar', 'Rajarajeshwari Nagar', 'Southwest Bengaluru', 77.525, 12.9239, 'RR Nagar'],
  ['nagarbhavi', 'Nagarbhavi', 'West Bengaluru', 77.5129, 12.9597],
  ['vijayanagar', 'Vijayanagar', 'West Bengaluru', 77.5378, 12.9713],
  ['rajajinagar', 'Rajajinagar', 'West Bengaluru', 77.5505, 12.9932],
  ['yeshwanthpur', 'Yeshwanthpur', 'Northwest Bengaluru', 77.5532, 13.0282, 'Yeshwantpur Yesvantpur'],
  ['peenya', 'Peenya', 'Northwest Bengaluru', 77.5212, 13.0288],
  ['jalahalli', 'Jalahalli', 'Northwest Bengaluru', 77.5487, 13.0524],
  ['yelahanka', 'Yelahanka', 'North Bengaluru', 77.5963, 13.1011],
  ['sahakara-nagar', 'Sahakara Nagar', 'North Bengaluru', 77.589, 13.0617],
  ['rt-nagar', 'RT Nagar', 'North Bengaluru', 77.5963, 13.0231, 'R T Nagar'],
  ['thanisandra', 'Thanisandra', 'North Bengaluru', 77.634, 13.0559],
  ['hegganahalli', 'Hegganahalli', 'West Bengaluru', 77.5156, 13.0092],
  ['sanjay-nagar', 'Sanjay Nagar', 'North Bengaluru', 77.5768, 13.0373],
  ['sadashivanagar', 'Sadashivanagar', 'North Bengaluru', 77.5795, 13.0093, 'Sadashivnagar'],
  ['frazer-town', 'Frazer Town', 'Central Bengaluru', 77.6148, 12.9973, 'Pulikeshi Nagar Fraser Town'],
  ['shivajinagar', 'Shivajinagar', 'Central Bengaluru', 77.6037, 12.986],
  ['majestic', 'Majestic', 'Central Bengaluru', 77.5729, 12.9764, 'Kempegowda Bus Station KSR SBC'],
  ['lalbagh', 'Lalbagh', 'South Bengaluru', 77.5859, 12.9497, 'Lal Bagh Botanical Garden', true],
  ['k-r-market', 'K R Market', 'Central Bengaluru', 77.5763, 12.9637, 'KR Market City Market'],
  ['wilson-garden', 'Wilson Garden', 'Central Bengaluru', 77.5973, 12.9498],
  ['halasuru', 'Halasuru', 'Central Bengaluru', 77.6244, 12.9778, 'Ulsoor'],
  ['cv-raman-nagar', 'CV Raman Nagar', 'East Bengaluru', 77.666, 12.9858, 'C V Raman Nagar'],
  ['kr-puram', 'KR Puram', 'East Bengaluru', 77.7049, 13.0139, 'Krishnarajapuram K R Puram'],
  ['ramamurthy-nagar', 'Ramamurthy Nagar', 'East Bengaluru', 77.6778, 13.0221],
  ['horamavu', 'Horamavu', 'Northeast Bengaluru', 77.6582, 13.0334],
  ['hennur', 'Hennur', 'Northeast Bengaluru', 77.6358, 13.041],
  ['kalyan-nagar', 'Kalyan Nagar', 'Northeast Bengaluru', 77.6406, 13.0249],
  ['doddanekkundi', 'Doddanekkundi', 'East Bengaluru', 77.6998, 12.9797, 'Doddanekundi'],
  ['hoodi', 'Hoodi', 'East Bengaluru', 77.7192, 12.9927],
  ['varthur', 'Varthur', 'East Bengaluru', 77.7468, 12.9406],
  ['kadugodi', 'Kadugodi', 'East Bengaluru', 77.7622, 12.9966],
  ['sarjapur-road', 'Sarjapur Road', 'Southeast Bengaluru', 77.6895, 12.9136, 'Sarjapura Road'],
  ['begur', 'Begur', 'South Bengaluru', 77.6307, 12.8773],
  // The Begur locality is distinct from Kengeri; this anchor is near Mylasandra Chikka Kere.
  ['mylasandra-begur', 'Mylasandra', 'Begur, South Bengaluru', 77.615, 12.847, 'Mailasandra'],
  ['harlur', 'Harlur', 'Southeast Bengaluru', 77.6574, 12.905, 'Haralur'],
  ['uttarahalli', 'Uttarahalli', 'Southwest Bengaluru', 77.5464, 12.9054],
  ['kamakshipalya', 'Kamakshipalya', 'West Bengaluru', 77.5325, 12.9888],
  ['anjanapura', 'Anjanapura', 'South Bengaluru', 77.5647, 12.8628],
];

export const PLACES = locations.map(([id, name, area, longitude, latitude, aliases, searchOnly = false]) => ({
  id,
  name,
  area,
  coordinates: [longitude, latitude],
  aliases: aliases ? [aliases] : [],
  searchOnly,
}));

const NEIGHBORHOODS = PLACES.filter((place) => !place.searchOnly);
const MAX_NEIGHBORHOOD_DISTANCE_METRES = 2500;

export function neighborhoodAt([longitude, latitude]) {
  const longitudeScale = Math.cos(latitude * Math.PI / 180);
  let nearest = 'Bengaluru';
  let bestDistance = MAX_NEIGHBORHOOD_DISTANCE_METRES;
  for (const place of NEIGHBORHOODS) {
    const [placeLongitude, placeLatitude] = place.coordinates;
    const distance = 111_320 * Math.hypot((longitude - placeLongitude) * longitudeScale, latitude - placeLatitude);
    if (distance < bestDistance) {
      nearest = place.name;
      bestDistance = distance;
    }
  }
  return nearest;
}
