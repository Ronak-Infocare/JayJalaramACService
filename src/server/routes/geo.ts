import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();

interface GeocodeComponent {
  long_name: string;
  short_name: string;
  types: string[];
}

interface GeocodeResult {
  formatted_address?: string;
  place_id?: string;
  geometry?: {
    location?: { lat?: number; lng?: number };
  };
  address_components?: GeocodeComponent[];
}

interface ParsedAddressPayload {
  formattedAddress: string;
  addressLine: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  placeId: string;
}

function getComponent(components: GeocodeComponent[] | undefined, type: string): string {
  if (!Array.isArray(components)) return '';
  return components.find((c) => c.types?.includes(type))?.long_name ?? '';
}

function parseGeocodeResult(item: GeocodeResult): ParsedAddressPayload {
  const comps = item.address_components ?? [];
  const premise = getComponent(comps, 'premise');
  const streetNumber = getComponent(comps, 'street_number');
  const route = getComponent(comps, 'route');
  const sublocality2 = getComponent(comps, 'sublocality_level_2');
  const sublocality1 = getComponent(comps, 'sublocality_level_1') || getComponent(comps, 'sublocality');
  const neighborhood = getComponent(comps, 'neighborhood');
  const city =
    getComponent(comps, 'locality') ||
    getComponent(comps, 'administrative_area_level_2') ||
    getComponent(comps, 'sublocality_level_1') ||
    '';
  const state = getComponent(comps, 'administrative_area_level_1') || '';
  const pincode = getComponent(comps, 'postal_code') || '';
  const landmark = sublocality2 || neighborhood || sublocality1 || '';

  const lineParts = [premise, streetNumber, route, sublocality1].filter(Boolean);
  const addressLine = lineParts.length > 0 ? lineParts.join(', ') : item.formatted_address ?? '';

  const lat = typeof item.geometry?.location?.lat === 'number' ? item.geometry.location.lat : null;
  const lng = typeof item.geometry?.location?.lng === 'number' ? item.geometry.location.lng : null;

  return {
    formattedAddress: item.formatted_address ?? addressLine,
    addressLine,
    landmark,
    city,
    state,
    pincode,
    lat,
    lng,
    placeId: item.place_id ?? '',
  };
}

function getServerMapsKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

// Server-side Reverse Geocoding proxy (avoids browser CORS traps with REST APIs)
router.get('/reverse', requireAuth, async (req: AuthRequest, res) => {
  const apiKey = getServerMapsKey();
  if (!apiKey) {
    res.status(503).json({ error: 'Geocoding service is not configured.' });
    return;
  }

  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    return;
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      `${lat.toFixed(7)},${lng.toFixed(7)}`
    )}&language=en&region=in&key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (upstream.status === 429) {
      res.status(429).json({ error: 'Google Maps quota exceeded.', code: 'OVER_QUERY_LIMIT' });
      return;
    }
    const data = (await upstream.json()) as { status?: string; error_message?: string; results?: GeocodeResult[] };
    if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'RESOURCE_EXHAUSTED') {
      res.status(429).json({ error: 'Google Maps quota exceeded.', code: data.status });
      return;
    }
    if (data.status === 'REQUEST_DENIED') {
      res.status(502).json({
        error: 'Geocoding request was rejected by Maps API key configuration.',
        code: 'REQUEST_DENIED',
      });
      return;
    }
    if (data.status === 'ZERO_RESULTS' || !Array.isArray(data.results) || data.results.length === 0) {
      res.json({ result: null });
      return;
    }
    if (data.status !== 'OK') {
      res.status(502).json({ error: 'Unable to resolve coordinates right now.' });
      return;
    }
    const parsed = parseGeocodeResult(data.results[0]);
    res.json({ result: { ...parsed, lat: parsed.lat ?? lat, lng: parsed.lng ?? lng } });
  } catch (err) {
    console.error('Reverse geocode error:', err);
    res.status(502).json({ error: 'Failed to contact geocoding service.' });
  }
});

// Server-side Forward Geocoding proxy
router.get('/geocode', requireAuth, async (req: AuthRequest, res) => {
  const apiKey = getServerMapsKey();
  if (!apiKey) {
    res.status(503).json({ error: 'Geocoding service is not configured.' });
    return;
  }

  const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
  if (address.length < 3 || address.length > 300) {
    res.status(400).json({ error: 'Please provide an address between 3 and 300 characters.' });
    return;
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      address
    )}&language=en&region=in&key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (upstream.status === 429) {
      res.status(429).json({ error: 'Google Maps quota exceeded.', code: 'OVER_QUERY_LIMIT' });
      return;
    }
    const data = (await upstream.json()) as { status?: string; results?: GeocodeResult[] };
    if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'RESOURCE_EXHAUSTED') {
      res.status(429).json({ error: 'Google Maps quota exceeded.', code: data.status });
      return;
    }
    if (data.status === 'REQUEST_DENIED') {
      res.status(502).json({ error: 'Geocoding request was rejected by Maps API key configuration.', code: 'REQUEST_DENIED' });
      return;
    }
    if (data.status === 'ZERO_RESULTS' || !Array.isArray(data.results) || data.results.length === 0) {
      res.json({ result: null });
      return;
    }
    if (data.status !== 'OK') {
      res.status(502).json({ error: 'Unable to geocode address right now.' });
      return;
    }
    res.json({ result: parseGeocodeResult(data.results[0]) });
  } catch (err) {
    console.error('Forward geocode error:', err);
    res.status(502).json({ error: 'Failed to contact geocoding service.' });
  }
});

export default router;
