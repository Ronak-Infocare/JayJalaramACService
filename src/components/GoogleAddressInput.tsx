import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin, Loader2, Search, X, Map as MapIcon } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions.ts';
import {
  DEFAULT_CENTER,
  MAPS_API_KEY,
  MAPS_ATTRIBUTION_IDS,
  MAPS_MAP_ID,
  dispatchGmpQuotaExceeded,
  handleMapsErrorForQuota,
  parsePlaceComponents,
  type ParsedGoogleAddress,
} from '../lib/mapsQuota.ts';
import { authFetch } from '../lib/firebase.ts';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSelectAddress?: (address: ParsedGoogleAddress) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  multiline?: boolean;
  rows?: number;
  allowGps?: boolean;
  allowMapPicker?: boolean;
  isAuthenticated?: boolean;
  initialLat?: number | null;
  initialLng?: number | null;
  includedPrimaryTypes?: string[];
  compact?: boolean;
  showCoordinates?: boolean;
}

function InnerGoogleAddressInput({
  value,
  onChange,
  onSelectAddress,
  placeholder = 'Search address, society, landmark, or city...',
  className = '',
  id,
  name,
  required,
  disabled,
  multiline = false,
  rows = 2,
  allowGps = true,
  allowMapPicker = false,
  isAuthenticated = true,
  initialLat = null,
  initialLng = null,
  includedPrimaryTypes,
  compact = false,
  showCoordinates = false,
}: Props) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [pinPos, setPinPos] = useState<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null ? { lat: initialLat, lng: initialLng } : null
  );
  const wrapperRef = useRef<HTMLDivElement>(null);
  const hasTypedRef = useRef(false);

  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(
    hasTypedRef.current ? query : '',
    {
      language: 'en',
      region: 'in',
      includedRegionCodes: ['in'],
      ...(includedPrimaryTypes && includedPrimaryTypes.length > 0 ? { includedPrimaryTypes } : {}),
    }
  );

  useEffect(() => {
    if (initialLat != null && initialLng != null) {
      setPinPos({ lat: initialLat, lng: initialLng });
    }
  }, [initialLat, initialLng]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const reverseGeocodeServer = useCallback(
    async (lat: number, lng: number): Promise<ParsedGoogleAddress | null> => {
      if (!isAuthenticated) {
        return {
          formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          addressLine: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          landmark: '',
          city: '',
          state: '',
          pincode: '',
          lat,
          lng,
          placeId: '',
        };
      }
      const res = await authFetch(`/api/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`);
      if (res.status === 429) {
        dispatchGmpQuotaExceeded();
        throw new Error('Google Maps quota exceeded.');
      }
      const json = (await res.json().catch(() => ({}))) as { result?: ParsedGoogleAddress | null; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not resolve this pin location.');
      return json.result ?? null;
    },
    [isAuthenticated]
  );

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    const pred = suggestion.placePrediction;
    if (!placesLib || !pred) return;

    setSelecting(true);
    setGeoError('');
    try {
      const place = pred.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'addressComponents', 'location', 'id'],
      });
      const parsed = parsePlaceComponents(
        place.addressComponents,
        place.formattedAddress || pred.text.text,
        place.location,
        place.id || pred.placeId || ''
      );
      hasTypedRef.current = false;
      setQuery('');
      setOpen(false);
      resetSession();
      if (parsed.lat != null && parsed.lng != null) {
        setPinPos({ lat: parsed.lat, lng: parsed.lng });
      }
      onChange(parsed.formattedAddress || parsed.addressLine);
      onSelectAddress?.(parsed);
    } catch (err) {
      handleMapsErrorForQuota(err);
      setGeoError('Could not load details for that address. You can still type it manually.');
    } finally {
      setSelecting(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Location services are not supported in this browser.');
      return;
    }
    setGpsBusy(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPinPos({ lat, lng });
        try {
          const resolved = await reverseGeocodeServer(lat, lng);
          hasTypedRef.current = false;
          setOpen(false);
          if (resolved) {
            onChange(resolved.formattedAddress);
            onSelectAddress?.({ ...resolved, lat, lng });
          } else {
            onSelectAddress?.({
              formattedAddress: value || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
              addressLine: value || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
              landmark: '',
              city: '',
              state: '',
              pincode: '',
              lat,
              lng,
              placeId: '',
            });
          }
          if (allowMapPicker) setShowMap(true);
        } catch (err) {
          setGeoError(err instanceof Error ? err.message : 'Unable to fetch address for current location.');
        } finally {
          setGpsBusy(false);
        }
      },
      (err) => {
        setGpsBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Location permission denied. Please search or type your address.');
        } else {
          setGeoError('Unable to detect GPS location right now.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapPinMove = async (lat: number, lng: number) => {
    setPinPos({ lat, lng });
    setGpsBusy(true);
    setGeoError('');
    try {
      const resolved = await reverseGeocodeServer(lat, lng);
      if (resolved) {
        onChange(resolved.formattedAddress);
        onSelectAddress?.({ ...resolved, lat, lng });
      }
    } catch (err) {
      setGeoError(err instanceof Error ? err.message : 'Failed to resolve dropped pin.');
    } finally {
      setGpsBusy(false);
    }
  };

  const baseInputClasses =
    className ||
    `w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 ${
      compact ? 'py-2 text-xs' : 'py-2.5 text-sm'
    } text-slate-900 placeholder:text-slate-400 focus:border-navy-800 focus:outline-none focus:ring-2 focus:ring-navy-800/15 disabled:bg-slate-50`;

  const handleValueChange = (nextVal: string) => {
    hasTypedRef.current = true;
    onChange(nextVal);
    setQuery(nextVal);
    setOpen(true);
    setGeoError('');
  };

  const showDropdown = open && hasTypedRef.current && (isLoading || suggestions.length > 0 || Boolean(error));

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <div className="relative">
        <Search className={`pointer-events-none absolute left-3 ${multiline ? 'top-3' : 'top-1/2 -translate-y-1/2'} h-3.5 w-3.5 text-slate-400`} />
        {multiline ? (
          <textarea
            id={id}
            name={name}
            rows={rows}
            required={required}
            disabled={disabled}
            value={value}
            onChange={(e) => handleValueChange(e.target.value)}
            onFocus={() => {
              if (hasTypedRef.current && query.trim().length >= 2) setOpen(true);
            }}
            placeholder={placeholder}
            autoComplete="off"
            className={baseInputClasses}
          />
        ) : (
          <input
            id={id}
            name={name}
            type="text"
            required={required}
            disabled={disabled}
            value={value}
            onChange={(e) => handleValueChange(e.target.value)}
            onFocus={() => {
              if (hasTypedRef.current && query.trim().length >= 2) setOpen(true);
            }}
            placeholder={placeholder}
            autoComplete="off"
            className={`${baseInputClasses} ${value && !disabled ? 'pr-8' : ''}`}
          />
        )}
        {!multiline && value && !disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              hasTypedRef.current = false;
              setOpen(false);
              resetSession();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
            aria-label="Clear address"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {showDropdown && (
          <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            {(isLoading || selecting) && (
              <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-navy-800" />
                {selecting ? 'Loading address details...' : 'Searching Google Places...'}
              </div>
            )}
            {!isLoading && error && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-amber-800 bg-amber-50">
                <span>Address suggestions unavailable. Type manually or retry.</span>
                <button
                  type="button"
                  onClick={retry}
                  className="shrink-0 font-semibold underline hover:text-amber-950"
                >
                  Retry
                </button>
              </div>
            )}
            {!isLoading && !error && suggestions.length > 0 && (
              <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto" role="listbox">
                {suggestions.map((suggestion) => {
                  const pred = suggestion.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(suggestion)}
                        className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-xs hover:bg-slate-50 transition-colors"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">
                            {pred.mainText?.text || pred.text.text}
                          </div>
                          {pred.secondaryText?.text && (
                            <div className="truncate text-[11px] text-slate-500">
                              {pred.secondaryText.text}
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Action Controls Row */}
      {(allowGps || allowMapPicker || (showCoordinates && pinPos)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3">
            {allowGps && (
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={gpsBusy || disabled}
                className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline disabled:opacity-50"
              >
                {gpsBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <LocateFixed className="h-3 w-3" />}
                {gpsBusy ? 'Detecting...' : 'Use current location'}
              </button>
            )}
            {allowMapPicker && (
              <button
                type="button"
                onClick={() => setShowMap((s) => !s)}
                disabled={disabled}
                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-navy-900 hover:underline disabled:opacity-50"
              >
                <MapIcon className="h-3 w-3" />
                {showMap ? 'Hide map pin' : 'Adjust pin on map'}
              </button>
            )}
          </div>
          {showCoordinates && pinPos && (
            <span className="font-mono text-[11px] text-emerald-700 tabular-nums">
              Pin saved ({pinPos.lat.toFixed(4)}, {pinPos.lng.toFixed(4)})
            </span>
          )}
        </div>
      )}

      {geoError && <p className="text-[11px] text-amber-700">{geoError}</p>}

      {/* Interactive Pin Picker Map */}
      {allowMapPicker && showMap && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          <div className="h-56 w-full">
            <GoogleMap
              mapId={MAPS_MAP_ID}
              defaultCenter={pinPos ?? DEFAULT_CENTER}
              center={pinPos ?? DEFAULT_CENTER}
              defaultZoom={pinPos ? 16 : 12}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={false}
              internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
              onClick={(e) => {
                const ll = e.detail.latLng;
                if (ll) void handleMapPinMove(ll.lat, ll.lng);
              }}
            >
              <AdvancedMarker
                position={pinPos ?? DEFAULT_CENTER}
                draggable
                onDragEnd={(e) => {
                  const ll = e.latLng;
                  if (ll) void handleMapPinMove(ll.lat(), ll.lng());
                }}
              >
                <Pin background="#0f2447" glyphColor="#ffffff" borderColor="#0a1931" />
              </AdvancedMarker>
            </GoogleMap>
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
            Click anywhere on the map or drag the pin to set the exact doorstep location.
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Drop-in Google Places (New) address input with automatic fallback to standard
 * text input when VITE_GOOGLE_MAPS_API_KEY is not configured.
 */
export function GoogleAddressInput(props: Props) {
  if (!MAPS_API_KEY) {
    const fallbackClass =
      props.className ||
      `w-full rounded-lg border border-slate-300 bg-white px-3 ${
        props.compact ? 'py-2 text-xs' : 'py-2.5 text-sm'
      } text-slate-900 placeholder:text-slate-400 focus:border-navy-800 focus:outline-none`;
    return props.multiline ? (
      <textarea
        id={props.id}
        name={props.name}
        rows={props.rows ?? 2}
        required={props.required}
        disabled={props.disabled}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className={fallbackClass}
      />
    ) : (
      <input
        id={props.id}
        name={props.name}
        type="text"
        required={props.required}
        disabled={props.disabled}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className={fallbackClass}
      />
    );
  }

  return <InnerGoogleAddressInput {...props} />;
}
