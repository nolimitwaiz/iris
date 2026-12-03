import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

const MAPS_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

interface FindArgs {
  patient_id: string;
  specialty: string;
  location: string;
  max_distance_miles?: number;
  insurance_plan?: string;
  accepts_uninsured?: boolean;
  accepts_medicaid?: boolean;
  accepts_medicare?: boolean;
  languages?: string[];
  max_results?: number;
}

// Haversine distance in miles
function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3959;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

const SPECIALTY_MAP: Record<string, string> = {
  'cardiology': 'cardiologist',
  'cardiologist': 'cardiologist',
  'heart failure': 'heart failure specialist',
  'heart failure specialist': 'heart failure specialist',
  'heart doctor': 'cardiologist',
  'primary care': 'primary care doctor',
  'family medicine': 'family medicine doctor',
  'family doctor': 'family doctor',
  'pulmonology': 'pulmonologist',
  'nephrology': 'nephrologist',
  'endocrinology': 'endocrinologist',
};

const NPI_SPECIALTY_MAP: Record<string, string> = {
  'cardiology': 'Cardiovascular Disease',
  'cardiologist': 'Cardiovascular Disease',
  'heart failure': 'Advanced Heart Failure and Transplant Cardiology',
  'heart failure specialist': 'Advanced Heart Failure and Transplant Cardiology',
  'heart doctor': 'Cardiovascular Disease',
  'primary care': 'Internal Medicine',
  'family medicine': 'Family Medicine',
  'family doctor': 'Family Medicine',
  'pulmonology': 'Pulmonary Disease',
  'nephrology': 'Nephrology',
  'endocrinology': 'Endocrinology, Diabetes & Metabolism',
};

export async function findProviders(args: FindArgs): Promise<ToolResult> {
  const { specialty, location, max_results = 5, max_distance_miles = 25 } = args;
  const providers: any[] = [];

  // 1. Geocode the patient's location
  let patientLat = 0, patientLng = 0;
  try {
    const geo = await geocodeLocation(location);
    patientLat = geo.lat;
    patientLng = geo.lng;
  } catch (e) {
    console.error('[GEO] Geocoding failed:', e);
  }

  // 2. Google Places API — real businesses with ratings
  if (MAPS_KEY) {
    try {
      const placesResults = await searchGooglePlaces(specialty, location);
      for (const place of placesResults) {
        let distance: number | null = null;
        if (patientLat && place.lat && place.lng) {
          distance = Math.round(haversine(patientLat, patientLng, place.lat, place.lng) * 10) / 10;
        }
        if (distance !== null && distance > max_distance_miles) continue;

        providers.push({
          ...place,
          distance_miles: distance,
          source: 'google_places',
        });
      }
    } catch (e) {
      console.error('[PLACES] Google Places search failed:', e);
    }
  }

  // 3. NPI Registry — cross-reference for additional providers
  try {
    const npiResults = await queryNPIRegistry(specialty, location);
    for (const npi of npiResults) {
      // Don't duplicate if already found via Places
      const isDuplicate = providers.some(p =>
        p.name?.toLowerCase().includes(npi.name.split(' ').pop()?.toLowerCase() || '') &&
        p.city?.toLowerCase() === npi.city?.toLowerCase()
      );
      if (!isDuplicate) {
        providers.push({ ...npi, source: 'npi_registry' });
      }
    }
  } catch (e) {
    console.error('[NPI] Registry query failed:', e);
  }

  // 4. Sort: rated first, then by distance, then by name
  providers.sort((a, b) => {
    // Places results (with ratings) first
    if (a.rating && !b.rating) return -1;
    if (!a.rating && b.rating) return 1;
    // Then by rating
    if (a.rating && b.rating) {
      if (b.rating !== a.rating) return b.rating - a.rating;
    }
    // Then by distance
    if (a.distance_miles != null && b.distance_miles != null) {
      return a.distance_miles - b.distance_miles;
    }
    return 0;
  });

  const results = providers.slice(0, max_results);

  /*
   * 5. Cache in DB — and keep the id it hands back.
   *
   * The return value used to be discarded, so every provider went out to the model with
   * `id: p.id || null` — always null, because these come from Google Places and have no row
   * id until they are persisted. get_provider_details, check_provider_availability and
   * prepare_booking all require that id, so the whole booking chain was unreachable: the
   * model was shown clinics it could never ask a second question about.
   */
  await Promise.all(results.map(async (p: any) => {
    try { p.id = await db.upsertProvider(p); } catch { /* keep the search result regardless */ }
  }));

  return {
    success: true,
    data: {
      providers_found: results.length,
      search_criteria: { specialty, location, max_distance_miles },
      patient_location: patientLat ? { lat: patientLat, lng: patientLng } : null,
      providers: results.map(p => ({
        id: p.id || null,
        name: p.name,
        specialty: p.specialty || specialty,
        address: p.address || p.formatted_address,
        city: p.city,
        state: p.state,
        phone: p.phone,
        website: p.website,
        google_maps_url: p.google_maps_url || null,
        rating: p.rating || null,
        review_count: p.review_count || null,
        distance_miles: p.distance_miles || null,
        source: p.source,
      })),
    },
  };
}

async function geocodeLocation(location: string): Promise<{ lat: number; lng: number }> {
  const res = await fetch(
    `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${MAPS_KEY}`
  );
  const data = await res.json();
  if (data.results?.[0]?.geometry?.location) {
    return data.results[0].geometry.location;
  }
  throw new Error('Geocoding returned no results');
}

async function searchGooglePlaces(specialty: string, location: string): Promise<any[]> {
  const searchTerm = SPECIALTY_MAP[specialty.toLowerCase()] || specialty;
  const query = `${searchTerm} near ${location}`;

  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': MAPS_KEY,
      'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.nationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.location',
    },
    body: JSON.stringify({ textQuery: query, maxResultCount: 10 }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error('[PLACES] API error:', err);
    return [];
  }

  const data = await res.json();
  if (!data.places) return [];

  return data.places.map((p: any) => {
    const addr = p.formattedAddress || '';
    const addrParts = addr.split(',').map((s: string) => s.trim());

    return {
      name: p.displayName?.text || 'Unknown',
      formatted_address: addr,
      address: addrParts[0] || addr,
      city: addrParts[1] || '',
      state: addrParts[2]?.split(' ')[0] || '',
      zip: addrParts[2]?.split(' ')[1] || '',
      phone: p.nationalPhoneNumber || null,
      website: p.websiteUri || null,
      google_maps_url: p.googleMapsUri || null,
      rating: p.rating || null,
      review_count: p.userRatingCount || 0,
      lat: p.location?.latitude || null,
      lng: p.location?.longitude || null,
      specialty: specialty,
    };
  });
}

async function queryNPIRegistry(specialty: string, location: string): Promise<any[]> {
  const parts = location.split(',').map(s => s.trim());
  const city = parts[0] || '';
  const state = parts[1] || '';
  const taxonomySearch = NPI_SPECIALTY_MAP[specialty.toLowerCase()] || specialty;

  const params = new URLSearchParams({
    version: '2.1',
    taxonomy_description: taxonomySearch,
    limit: '5',
    ...(city && { city }),
    ...(state && { state }),
  });

  const res = await fetch(`https://npiregistry.cms.hhs.gov/api/?${params}`);
  if (!res.ok) return [];
  const data = await res.json();
  if (!data.results) return [];

  return data.results.map((r: any) => {
    const addr = r.addresses?.[0] || {};
    const taxonomy = r.taxonomies?.[0] || {};
    const basic = r.basic || {};
    const name = r.enumeration_type === 'NPI-1'
      ? `Dr. ${basic.first_name || ''} ${basic.last_name || ''}`.trim()
      : basic.organization_name || 'Unknown';

    return {
      npi_number: r.number?.toString(),
      name,
      specialty: taxonomy.desc || specialty,
      address: `${addr.address_1 || ''} ${addr.address_2 || ''}`.trim(),
      city: addr.city || city,
      state: addr.state || state,
      zip: addr.postal_code?.slice(0, 5) || '',
      phone: addr.telephone_number || null,
    };
  });
}
