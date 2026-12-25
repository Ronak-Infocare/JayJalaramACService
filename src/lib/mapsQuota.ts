export const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
export const MAPS_MAP_ID = 'DEMO_MAP_ID';
export const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
export const DEFAULT_CENTER = { lat: 23.0225, lng: 72.5714 }; // Ahmedabad, Gujarat

export interface ParsedGoogleAddress {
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

export function dispatchGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function isMapsQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && 'status' in err) {
    const s = (err as { status?: unknown }).status;
    if (s === 429 || s === 'RESOURCE_EXHAUSTED' || s === 'OVER_QUERY_LIMIT') return true;
  }
  const text = err instanceof Error ? err.message : String(err);
  return /OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|\b429\b/i.test(text);
}

export function handleMapsErrorForQuota(err: unknown): boolean {
  if (isMapsQuotaError(err)) {
    dispatchGmpQuotaExceeded();
    return true;
  }
  return false;
}

export function parsePlaceComponents(
  components: google.maps.places.AddressComponent[] | undefined,
  formattedAddress: string,
  location: google.maps.LatLng | null | undefined,
  placeId: string
): ParsedGoogleAddress {
  const list = components ?? [];
  const get = (type: string) =>
    list.find((c) => c.types?.includes(type))?.longText ?? '';

  const premise = get('premise');
  const streetNumber = get('street_number');
  const route = get('route');
  const sublocality2 = get('sublocality_level_2');
  const sublocality1 = get('sublocality_level_1') || get('sublocality');
  const neighborhood = get('neighborhood');
  const city =
    get('locality') ||
    get('administrative_area_level_2') ||
    get('sublocality_level_1') ||
    '';
  const state = get('administrative_area_level_1') || '';
  const pincode = get('postal_code') || '';
  const landmark = sublocality2 || neighborhood || sublocality1 || '';

  const lineParts = [premise, streetNumber, route, sublocality1].filter(Boolean);
  const addressLine = lineParts.length > 0 ? lineParts.join(', ') : formattedAddress;

  return {
    formattedAddress: formattedAddress || addressLine,
    addressLine,
    landmark,
    city,
    state,
    pincode,
    lat: location ? location.lat() : null,
    lng: location ? location.lng() : null,
    placeId,
  };
}
