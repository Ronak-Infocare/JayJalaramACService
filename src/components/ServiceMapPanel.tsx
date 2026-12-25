import React, { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Navigation, Clock, Route as RouteIcon } from 'lucide-react';
import {
  DEFAULT_CENTER,
  MAPS_API_KEY,
  MAPS_ATTRIBUTION_IDS,
  MAPS_MAP_ID,
  handleMapsErrorForQuota,
} from '../lib/mapsQuota.ts';

interface RouteDetails {
  distanceMeters: number;
  durationMillis: number;
}

interface RouteOverlayProps {
  origin: string | google.maps.LatLngLiteral;
  destination: string | google.maps.LatLngLiteral;
  onSummary?: (details: RouteDetails | null) => void;
}

function serializeEndpoint(val: string | google.maps.LatLngLiteral): string {
  if (typeof val === 'string') return val.trim();
  return `${val.lat.toFixed(6)},${val.lng.toFixed(6)}`;
}

function RoutePolylineOverlay({ origin, destination, onSummary }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const originRef = useRef(origin);
  const destRef = useRef(destination);
  const onSummaryRef = useRef(onSummary);

  useEffect(() => {
    originRef.current = origin;
    destRef.current = destination;
    onSummaryRef.current = onSummary;
  });

  const originKey = serializeEndpoint(origin);
  const destKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destKey || !routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    lastFetchedKeyRef.current = requestKey;

    const req: google.maps.routes.ComputeRoutesRequest = {
      origin: originRef.current,
      destination: destRef.current,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    routesLib.Route.computeRoutes(req)
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) {
          onSummaryRef.current?.(null);
          return;
        }
        const created = primary.createPolylines();
        created.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({ strokeColor: '#0f2447', strokeWeight: 5, strokeOpacity: 0.85 });
          polyline.setMap(map);
        });
        polylinesRef.current = created;
        if (primary.viewport) {
          map.fitBounds(primary.viewport, 48);
        }
        onSummaryRef.current?.({
          distanceMeters: primary.distanceMeters ?? 0,
          durationMillis: primary.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        handleMapsErrorForQuota(err);
        onSummaryRef.current?.(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface ServiceMapPanelProps {
  customerAddress: string;
  customerLat?: number | string | null;
  customerLng?: number | string | null;
  technicianName?: string | null;
  technicianLat?: number | string | null;
  technicianLng?: number | string | null;
  heightClass?: string;
}

function toNum(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function ServiceMapPanel({
  customerAddress,
  customerLat,
  customerLng,
  technicianName,
  technicianLat,
  technicianLng,
  heightClass = 'h-56',
}: ServiceMapPanelProps) {
  const [routeSummary, setRouteSummary] = useState<RouteDetails | null>(null);

  const cLat = toNum(customerLat);
  const cLng = toNum(customerLng);
  const tLat = toNum(technicianLat);
  const tLng = toNum(technicianLng);

  const hasCustomerPin = cLat != null && cLng != null;
  const hasTechPin = tLat != null && tLng != null;

  const customerPos = hasCustomerPin ? { lat: cLat, lng: cLng } : null;
  const techPos = hasTechPin ? { lat: tLat, lng: tLng } : null;

  const navUrl = hasCustomerPin
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${cLat},${cLng}`)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customerAddress)}`;

  if (!MAPS_API_KEY || (!hasCustomerPin && !hasTechPin)) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
        <span>{customerAddress}</span>
        <a
          href={navUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline whitespace-nowrap"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Open in Google Maps
        </a>
      </div>
    );
  }

  const center = customerPos ?? techPos ?? DEFAULT_CENTER;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className={`w-full ${heightClass}`}>
        <GoogleMap
          mapId={MAPS_MAP_ID}
          defaultCenter={center}
          defaultZoom={hasCustomerPin && hasTechPin ? 12 : 15}
          gestureHandling="cooperative"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
        >
          {customerPos && (
            <AdvancedMarker position={customerPos} title="Customer Service Location">
              <Pin background="#dc2626" glyphColor="#ffffff" borderColor="#991b1b" />
            </AdvancedMarker>
          )}
          {techPos && (
            <AdvancedMarker position={techPos} title={technicianName || 'Assigned Technician'}>
              <Pin background="#0f2447" glyphColor="#ffffff" borderColor="#0a1931" />
            </AdvancedMarker>
          )}
          {techPos && customerPos && (
            <RoutePolylineOverlay
              origin={techPos}
              destination={customerPos}
              onSummary={setRouteSummary}
            />
          )}
        </GoogleMap>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-700">
          {routeSummary ? (
            <>
              <span className="inline-flex items-center gap-1 font-semibold text-navy-900 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-navy-800" />
                ETA {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums text-slate-600">
                <RouteIcon className="h-3.5 w-3.5" />
                {(routeSummary.distanceMeters / 1000).toFixed(1)} km away
              </span>
            </>
          ) : (
            <span className="text-slate-600">
              {hasTechPin && hasCustomerPin
                ? 'Technician & customer pins active'
                : hasCustomerPin
                ? 'Verified doorstep pin'
                : `${technicianName || 'Technician'} live position`}
            </span>
          )}
        </div>
        <a
          href={navUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline whitespace-nowrap"
        >
          <Navigation className="h-3.5 w-3.5" /> Navigate
        </a>
      </div>
    </div>
  );
}
