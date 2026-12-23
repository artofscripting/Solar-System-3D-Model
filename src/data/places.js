// Notable places on Earth you can fly straight to, to show off the streaming high-resolution
// imagery (Esri World Imagery, down to ~0.3 m/pixel over US metros). Each is a latitude and
// longitude in degrees and a default arrival altitude in km.
//
// The list leans toward Texas and the US because that is where the aerial imagery is finest,
// but every spot on Earth streams to at least ~0.5 m.

export const EARTH_PLACES = [
  // --- Texas (finest imagery) ---
  { name: "Houston, Texas", lat: 29.7589, lon: -95.3677, alt: 9, blurb: "Downtown Houston and the bayous" },
  { name: "Houston Ship Channel", lat: 29.7278, lon: -95.0861, alt: 7, blurb: "Refineries and the Port of Houston" },
  { name: "NASA Johnson Space Center", lat: 29.5593, lon: -95.0900, alt: 3, blurb: "Mission Control, Houston" },
  { name: "NRG Stadium (Houston)", lat: 29.6847, lon: -95.4107, alt: 2.5, blurb: "Home of the Texans" },
  { name: "Dallas, Texas", lat: 32.7791, lon: -96.8008, alt: 9, blurb: "Downtown Dallas" },
  { name: "Fort Worth, Texas", lat: 32.7555, lon: -97.3308, alt: 8 },
  { name: "San Antonio (The Alamo)", lat: 29.4260, lon: -98.4861, alt: 4 },
  { name: "Austin, Texas", lat: 30.2672, lon: -97.7431, alt: 8, blurb: "The Texas State Capitol" },
  { name: "Big Bend, Texas", lat: 29.1275, lon: -103.2425, alt: 30, blurb: "Canyons of the Rio Grande" },
  // --- rest of the US ---
  { name: "New York City", lat: 40.7128, lon: -74.0060, alt: 9, blurb: "Manhattan" },
  { name: "Grand Canyon", lat: 36.1069, lon: -112.1129, alt: 18 },
  { name: "Golden Gate Bridge", lat: 37.8199, lon: -122.4786, alt: 4 },
  { name: "Las Vegas Strip", lat: 36.1147, lon: -115.1728, alt: 7 },
  { name: "Washington, D.C.", lat: 38.8895, lon: -77.0353, alt: 6, blurb: "The National Mall" },
  { name: "Kennedy Space Center", lat: 28.5729, lon: -80.6490, alt: 6, blurb: "Launch Complex 39" },
  { name: "Mount Rushmore", lat: 43.8791, lon: -103.4591, alt: 3 },
  { name: "Chicago", lat: 41.8781, lon: -87.6298, alt: 9 },
  { name: "Los Angeles", lat: 34.0522, lon: -118.2437, alt: 10 },
  { name: "Niagara Falls", lat: 43.0799, lon: -79.0747, alt: 5 },
  // --- world landmarks ---
  { name: "Grand Prismatic Spring", lat: 44.5251, lon: -110.8382, alt: 3, blurb: "Yellowstone" },
  { name: "The Pyramids of Giza", lat: 29.9792, lon: 31.1342, alt: 5 },
  { name: "Eiffel Tower (Paris)", lat: 48.8584, lon: 2.2945, alt: 4 },
  { name: "Colosseum (Rome)", lat: 41.8902, lon: 12.4922, alt: 3 },
  { name: "Mount Everest", lat: 27.9881, lon: 86.9250, alt: 20 },
  { name: "Grand Canal (Venice)", lat: 45.4380, lon: 12.3270, alt: 4 },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503, alt: 10 },
  { name: "Dubai (Palm Jumeirah)", lat: 25.1124, lon: 55.1390, alt: 9 },
  { name: "Sydney Opera House", lat: -33.8568, lon: 151.2153, alt: 4 },
  { name: "Great Barrier Reef", lat: -16.7, lon: 146.0, alt: 40 },
  { name: "Uluru (Ayers Rock)", lat: -25.3444, lon: 131.0369, alt: 9 },
  { name: "Table Mountain (Cape Town)", lat: -33.9575, lon: 18.4030, alt: 9 },
  { name: "Christ the Redeemer (Rio)", lat: -22.9519, lon: -43.2105, alt: 5 },
  { name: "Machu Picchu", lat: -13.1631, lon: -72.5450, alt: 6 },
  { name: "North Pole", lat: 89.9, lon: 0, alt: 1200, blurb: "Arctic sea ice" },
];
