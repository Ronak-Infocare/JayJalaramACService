import React, { useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  Pin,
} from '@vis.gl/react-google-maps';
import type { ComplaintItem, TechnicianItem } from '../types/erp.ts';
import {
  DEFAULT_CENTER,
  MAPS_API_KEY,
  MAPS_ATTRIBUTION_IDS,
  MAPS_MAP_ID,
} from '../lib/mapsQuota.ts';

interface Props {
  complaints?: ComplaintItem[];
  technicians?: TechnicianItem[];
  onSelectComplaint?: (id: number) => void;
  heightClass?: string;
}

type SelectedPin =
  | { kind: 'complaint'; item: ComplaintItem; lat: number; lng: number }
  | { kind: 'technician'; item: TechnicianItem; lat: number; lng: number };

function toNum(v: string | number | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function AdminServiceMapView({
  complaints = [],
  technicians = [],
  onSelectComplaint,
  heightClass = 'h-[420px]',
}: Props) {
  const [selected, setSelected] = useState<SelectedPin | null>(null);

  const complaintPins = complaints
    .map((c) => ({ item: c, lat: toNum(c.addressLat), lng: toNum(c.addressLng) }))
    .filter((p): p is { item: ComplaintItem; lat: number; lng: number } => p.lat != null && p.lng != null);

  const techPins = technicians
    .map((t) => ({ item: t, lat: toNum(t.currentLat), lng: toNum(t.currentLng) }))
    .filter((p): p is { item: TechnicianItem; lat: number; lng: number } => p.lat != null && p.lng != null);

  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
        Dispatch map requires a configured Google Maps API key.
      </div>
    );
  }

  const first = complaintPins[0] ?? techPins[0];
  const center = first ? { lat: first.lat, lng: first.lng } : DEFAULT_CENTER;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 text-xs text-slate-600">
        <div className="font-semibold text-slate-900">Live Dispatch Map</div>
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
            {complaintPins.length} pinned jobs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            {techPins.filter((t) => t.item.isFree).length} free techs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-navy-900" />
            {techPins.filter((t) => !t.item.isFree).length} busy/offline
          </span>
        </div>
      </div>

      <div className={`w-full ${heightClass}`}>
        <GoogleMap
          mapId={MAPS_MAP_ID}
          defaultCenter={center}
          defaultZoom={12}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
        >
          {complaintPins.map((p) => (
            <AdvancedMarker
              key={`c-${p.item.id}`}
              position={{ lat: p.lat, lng: p.lng }}
              title={p.item.complaintNumber}
              onClick={() => setSelected({ kind: 'complaint', item: p.item, lat: p.lat, lng: p.lng })}
            >
              <Pin background="#dc2626" glyphColor="#ffffff" borderColor="#991b1b" />
            </AdvancedMarker>
          ))}

          {techPins.map((p) => (
            <AdvancedMarker
              key={`t-${p.item.id}`}
              position={{ lat: p.lat, lng: p.lng }}
              title={p.item.fullName}
              onClick={() => setSelected({ kind: 'technician', item: p.item, lat: p.lat, lng: p.lng })}
            >
              <Pin
                background={p.item.isFree ? '#059669' : '#0f2447'}
                glyphColor="#ffffff"
                borderColor={p.item.isFree ? '#047857' : '#0a1931'}
              />
            </AdvancedMarker>
          ))}

          {selected && (
            <InfoWindow
              position={{ lat: selected.lat, lng: selected.lng }}
              onCloseClick={() => setSelected(null)}
            >
              {selected.kind === 'complaint' ? (
                <div className="max-w-[220px] space-y-1 text-xs text-slate-800">
                  <div className="font-bold text-slate-900">{selected.item.complaintNumber}</div>
                  <div>{selected.item.serviceTypeName} · {selected.item.status.replace(/_/g, ' ')}</div>
                  <div className="text-[11px] text-slate-600">{selected.item.address}</div>
                  <div className="text-[11px] text-slate-600">
                    Tech: {selected.item.technicianName || 'Unassigned'}
                  </div>
                  {onSelectComplaint && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectComplaint(selected.item.id);
                        setSelected(null);
                      }}
                      className="pt-1 font-semibold text-navy-800 underline"
                    >
                      Open Complaint
                    </button>
                  )}
                </div>
              ) : (
                <div className="max-w-[200px] space-y-1 text-xs text-slate-800">
                  <div className="font-bold text-slate-900">{selected.item.fullName}</div>
                  <div className="text-[11px] text-slate-600">{selected.item.employeeCode} · {selected.item.city}</div>
                  <div className="text-[11px] text-slate-600">
                    Status: {selected.item.isFree ? 'Free' : selected.item.status} · {selected.item.activeJobs}/{selected.item.maxActiveJobs} jobs
                  </div>
                </div>
              )}
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {complaintPins.length === 0 && techPins.length === 0 && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">
          No GPS pins recorded yet. New bookings with Google address selection and technician GPS check-ins appear here automatically.
        </div>
      )}
    </div>
  );
}
