import { useEffect, useState } from 'react';
import { Map as GoogleMap, AdvancedMarker, useMap } from '@vis.gl/react-google-maps';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Plus,
  Minus,
  Crosshair,
  Sparkles,
  Compass,
} from 'lucide-react';
import type { GeocodedLocation, MapLayerType } from '../types';

interface MapCanvasProps {
  activeLocation: GeocodedLocation | null;
  mapLayer: MapLayerType;
  onChangeMapLayer: (layer: MapLayerType) => void;
  insights: string[];
  isLoadingInsights: boolean;
  insightsError: string | null;
  onRetryInsights: () => void;
  onOpenQuiz: () => void;
}

function MapCameraController({
  activeLocation,
  recenterSignal,
}: {
  activeLocation: GeocodedLocation | null;
  recenterSignal: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !activeLocation) return;

    const { lat, lng, viewport } = activeLocation;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (
      viewport?.low &&
      viewport?.high &&
      Number.isFinite(viewport.low.latitude) &&
      Number.isFinite(viewport.low.longitude) &&
      Number.isFinite(viewport.high.latitude) &&
      Number.isFinite(viewport.high.longitude)
    ) {
      const latSpan = Math.abs(viewport.high.latitude - viewport.low.latitude);
      const lngSpan = Math.abs(viewport.high.longitude - viewport.low.longitude);
      if (latSpan > 0.0005 && lngSpan > 0.0005) {
        map.fitBounds(
          {
            south: viewport.low.latitude,
            west: viewport.low.longitude,
            north: viewport.high.latitude,
            east: viewport.high.longitude,
          },
          { top: 56, right: 56, bottom: 170, left: 32 }
        );
        return;
      }
    }

    map.panTo({ lat, lng });
    map.setZoom(13);
  }, [map, activeLocation, recenterSignal]);

  return null;
}

function MapZoomButtons({
  activeLocation,
  onRecenter,
}: {
  activeLocation: GeocodedLocation | null;
  onRecenter: () => void;
}) {
  const map = useMap();

  const adjustZoom = (delta: number) => {
    if (!map) return;
    const current = map.getZoom() ?? 3;
    map.setZoom(Math.min(20, Math.max(2, current + delta)));
  };

  return (
    <div className="flex flex-col bg-[#FBF9F5]/95 backdrop-blur-sm border border-[#DCD6CA] rounded-lg shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => adjustZoom(1)}
        aria-label="Zoom in"
        className="w-10 h-10 flex items-center justify-center text-zinc-800 hover:bg-[#EFECE4] transition-colors border-b border-[#E6E1D8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-800"
      >
        <Plus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => adjustZoom(-1)}
        aria-label="Zoom out"
        className="w-10 h-10 flex items-center justify-center text-zinc-800 hover:bg-[#EFECE4] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-800"
      >
        <Minus className="w-4 h-4" />
      </button>
      {activeLocation && (
        <button
          type="button"
          onClick={onRecenter}
          aria-label="Re-center on selected location"
          title="Re-center on selected location"
          className="w-10 h-10 flex items-center justify-center text-blue-900 hover:bg-[#EFECE4] transition-colors border-t border-[#E6E1D8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-800"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

const LAYER_OPTIONS: { id: MapLayerType; label: string }[] = [
  { id: 'roadmap', label: 'Road' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'terrain', label: 'Terrain' },
];

export function MapCanvas({
  activeLocation,
  mapLayer,
  onChangeMapLayer,
  insights,
  isLoadingInsights,
  insightsError,
  onRetryInsights,
  onOpenQuiz,
}: MapCanvasProps) {
  const [insightsCollapsed, setInsightsCollapsed] = useState(false);
  const [recenterSignal, setRecenterSignal] = useState(0);

  // Auto-expand insights banner whenever a new location starts loading
  useEffect(() => {
    if (activeLocation) {
      setInsightsCollapsed(false);
    }
  }, [activeLocation]);

  return (
    <main className="relative flex-none lg:flex-1 w-full h-[68vh] min-h-[460px] lg:h-full bg-zinc-200 overflow-hidden">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        mapTypeId={mapLayer}
        defaultCenter={{ lat: 20, lng: -10 }}
        defaultZoom={2.5}
        gestureHandling="greedy"
        disableDefaultUI={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        className="w-full h-full"
      >
        <MapCameraController
          activeLocation={activeLocation}
          recenterSignal={recenterSignal}
        />

        {activeLocation && (
          <AdvancedMarker
            position={{ lat: activeLocation.lat, lng: activeLocation.lng }}
            title={activeLocation.displayName}
          >
            <div className="relative flex items-center justify-center">
              <span
                className="w-9 h-9 rounded-full bg-blue-800/20 border border-blue-900/40 absolute"
                aria-hidden="true"
              />
              <div className="relative w-5 h-5 rounded-full bg-blue-900 border-2 border-[#FBF9F5] shadow-md flex items-center justify-center">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FBF9F5]" />
              </div>
            </div>
          </AdvancedMarker>
        )}
      </GoogleMap>

      {/* Top-Right Floating Layer Toggle & Zoom Controls */}
      <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-2.5">
        <div
          role="group"
          aria-label="Map layer type"
          className="inline-flex items-center p-1 bg-[#FBF9F5]/95 backdrop-blur-sm border border-[#DCD6CA] rounded-lg shadow-sm"
        >
          {LAYER_OPTIONS.map((layer) => {
            const active = mapLayer === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => onChangeMapLayer(layer.id)}
                aria-pressed={active}
                className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 ${
                  active
                    ? 'bg-zinc-900 text-[#FBF9F5]'
                    : 'text-zinc-700 hover:text-zinc-950 hover:bg-[#EFECE4]'
                }`}
              >
                {layer.label}
              </button>
            );
          })}
        </div>

        <MapZoomButtons
          activeLocation={activeLocation}
          onRecenter={() => setRecenterSignal((n) => n + 1)}
        />
      </div>

      {/* Bottom Dark Collapsible "Local Insights" Banner */}
      <section
        aria-label="Local Insights"
        className="absolute bottom-0 inset-x-0 z-20 bg-zinc-950/95 backdrop-blur-md text-zinc-100 border-t border-zinc-800 shadow-2xl"
      >
        {/* Banner Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[11px] uppercase tracking-[0.16em] text-amber-300 font-semibold whitespace-nowrap">
              Local Insights
            </span>
            {activeLocation ? (
              <>
                <span className="text-zinc-600" aria-hidden="true">
                  /
                </span>
                <span className="text-sm font-medium text-zinc-100 truncate">
                  {activeLocation.cityRegion}
                </span>
              </>
            ) : (
              <>
                <span className="text-zinc-600" aria-hidden="true">
                  /
                </span>
                <span className="text-xs text-zinc-400 truncate">
                  Awaiting destination
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeLocation && !isLoadingInsights && insights.length > 0 && !insightsError && (
              <button
                type="button"
                onClick={onOpenQuiz}
                className="min-h-[38px] px-3.5 py-1.5 bg-amber-400 text-zinc-950 text-xs font-semibold rounded-md hover:bg-amber-300 active:bg-amber-500 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Test your local knowledge</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setInsightsCollapsed((c) => !c)}
              aria-expanded={!insightsCollapsed}
              aria-label={insightsCollapsed ? 'Expand Local Insights' : 'Collapse Local Insights'}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              <span>{insightsCollapsed ? 'Show' : 'Hide'}</span>
              {insightsCollapsed ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Body */}
        {!insightsCollapsed && (
          <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-1 border-t border-zinc-800/80 max-h-[200px] sm:max-h-[34vh] overflow-y-auto editorial-scroll">
            {!activeLocation ? (
              <div className="py-2 flex items-center gap-3 text-xs sm:text-sm text-zinc-400">
                <Compass className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                <p>
                  Select a featured destination or search any neighborhood to unlock three surprising local facts and a custom trivia challenge.
                </p>
              </div>
            ) : isLoadingInsights ? (
              <div className="py-3 flex items-center gap-3 text-sm text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin text-amber-300 shrink-0" aria-hidden="true" />
                <span>Consulting local tour notes for {activeLocation.cityRegion}…</span>
              </div>
            ) : insightsError ? (
              <div
                role="alert"
                className="mt-2 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-red-950/60 border border-red-800/70 rounded-lg text-xs sm:text-sm text-red-200"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
                  <span>{insightsError}</span>
                </div>
                <button
                  type="button"
                  onClick={onRetryInsights}
                  className="min-h-[36px] px-3 py-1 bg-red-900/70 hover:bg-red-800 text-red-50 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            ) : insights.length > 0 ? (
              <ul className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-4 list-none p-0 m-0">
                {insights.map((fact, idx) => (
                  <li
                    key={idx}
                    className="text-xs sm:text-[13px] text-zinc-200 leading-relaxed flex items-start gap-2.5"
                  >
                    <span
                      className="text-[11px] font-medium text-amber-300/90 tabular-nums mt-0.5 shrink-0"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      0{idx + 1}
                    </span>
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-xs text-zinc-400">
                No local insights available for this area yet.
              </p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
