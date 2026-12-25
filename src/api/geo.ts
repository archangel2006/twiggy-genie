import type { AreaLocation, CityName } from '../../shared/types';

export const CITY_AREAS: Record<CityName, AreaLocation[]> = {
  Bengaluru: [
    { id: 'blr-indiranagar', city: 'Bengaluru', name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
    { id: 'blr-koramangala', city: 'Bengaluru', name: 'Koramangala 4th Block', lat: 12.9352, lng: 77.6245 },
    { id: 'blr-jayanagar', city: 'Bengaluru', name: 'Jayanagar 3rd Block', lat: 12.9279, lng: 77.5838 },
    { id: 'blr-malleshwaram', city: 'Bengaluru', name: 'Malleshwaram', lat: 13.0031, lng: 77.5643 },
    { id: 'blr-hsr', city: 'Bengaluru', name: 'HSR Layout Sector 2', lat: 12.9121, lng: 77.6446 },
    { id: 'blr-hebbal', city: 'Bengaluru', name: 'Hebbal', lat: 13.0358, lng: 77.5970 },
  ],
  Mumbai: [
    { id: 'bom-bandra', city: 'Mumbai', name: 'Bandra West', lat: 19.0596, lng: 72.8295 },
    { id: 'bom-andheri', city: 'Mumbai', name: 'Andheri West', lat: 19.1136, lng: 72.8697 },
    { id: 'bom-powai', city: 'Mumbai', name: 'Powai', lat: 19.1176, lng: 72.9060 },
    { id: 'bom-lower-parel', city: 'Mumbai', name: 'Lower Parel', lat: 18.9977, lng: 72.8300 },
    { id: 'bom-colaba', city: 'Mumbai', name: 'Colaba', lat: 18.9067, lng: 72.8147 },
  ],
  Delhi: [
    { id: 'del-connaught', city: 'Delhi', name: 'Connaught Place', lat: 28.6315, lng: 77.2167 },
    { id: 'del-hauz-khas', city: 'Delhi', name: 'Hauz Khas', lat: 28.5494, lng: 77.2001 },
    { id: 'del-lajpat', city: 'Delhi', name: 'Lajpat Nagar', lat: 28.5677, lng: 77.2433 },
    { id: 'del-dwarka', city: 'Delhi', name: 'Dwarka Sector 10', lat: 28.5823, lng: 77.0500 },
    { id: 'del-karol-bagh', city: 'Delhi', name: 'Karol Bagh', lat: 28.6519, lng: 77.1909 },
  ],
  Hyderabad: [
    { id: 'hyd-banjara', city: 'Hyderabad', name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
    { id: 'hyd-jubilee', city: 'Hyderabad', name: 'Jubilee Hills', lat: 17.4319, lng: 78.4073 },
    { id: 'hyd-hitech', city: 'Hyderabad', name: 'HITEC City', lat: 17.4435, lng: 78.3772 },
    { id: 'hyd-gachibowli', city: 'Hyderabad', name: 'Gachibowli', lat: 17.4401, lng: 78.3489 },
    { id: 'hyd-secunderabad', city: 'Hyderabad', name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
  ],
  Chennai: [
    { id: 'maa-adyar', city: 'Chennai', name: 'Adyar', lat: 13.0012, lng: 80.2565 },
    { id: 'maa-tnagar', city: 'Chennai', name: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
    { id: 'maa-anna-nagar', city: 'Chennai', name: 'Anna Nagar', lat: 13.0850, lng: 80.2101 },
    { id: 'maa-velachery', city: 'Chennai', name: 'Velachery', lat: 12.9815, lng: 80.2180 },
    { id: 'maa-mylapore', city: 'Chennai', name: 'Mylapore', lat: 13.0339, lng: 80.2619 },
  ],
  Pune: [
    { id: 'pnq-koregaon', city: 'Pune', name: 'Koregaon Park', lat: 18.5362, lng: 73.8939 },
    { id: 'pnq-baner', city: 'Pune', name: 'Baner', lat: 18.5590, lng: 73.7868 },
    { id: 'pnq-kothrud', city: 'Pune', name: 'Kothrud', lat: 18.5074, lng: 73.8077 },
    { id: 'pnq-viman', city: 'Pune', name: 'Viman Nagar', lat: 18.5679, lng: 73.9143 },
    { id: 'pnq-shivajinagar', city: 'Pune', name: 'Shivajinagar', lat: 18.5308, lng: 73.8475 },
  ],
};

export function getAreasForCity(city: CityName): AreaLocation[] {
  return CITY_AREAS[city];
}

export function getDefaultArea(city: CityName): AreaLocation {
  return CITY_AREAS[city][0];
}

/**
 * Haversine distance in km between two coordinates.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Dataset formula from data/README.md:
 * Delivery ETA = prep_minutes + travel time from restaurant lat/lng to user address.
 */
export function estimateEtaMinutes(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number,
): number {
  const km = haversineKm(restLat, restLng, userLat, userLng);
  // Assume ~22 km/h average urban delivery speed + 4 min pickup/handoff
  const travelMins = Math.round(km * 2.7 + 4);
  return Math.max(prepMinutes + 6, prepMinutes + Math.min(travelMins, 45));
}
