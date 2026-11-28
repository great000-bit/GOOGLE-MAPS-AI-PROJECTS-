import React, { useState } from 'react';
import {
  Search,
  MapPin,
  Copy,
  Check,
  Compass,
  Clock,
  AlertCircle,
  Loader2,
  X,
  Trash2,
  ImageIcon,
} from 'lucide-react';
import type { GeocodedLocation, PlacePhotoData } from '../types';

export const PRESET_LOCATIONS = [
  'Buenos Aires',
  'Shibuya',
  'Copacabana',
  'Cologne',
  'Lima',
] as const;

interface ControlPanelProps {
  activeLocation: GeocodedLocation | null;
  activePhoto: PlacePhotoData | null;
  isLoadingPhoto: boolean;
  recentExpeditions: GeocodedLocation[];
  isGeocoding: boolean;
  geocodeError: string | null;
  onSearch: (query: string) => void;
  onSelectPreset: (preset: string) => void;
  onSelectExpedition: (location: GeocodedLocation) => void;
  onClearExpeditions: () => void;
  onDismissError: () => void;
}

function formatCoord(value: number, posLabel: string, negLabel: string): string {
  const dir = value >= 0 ? posLabel : negLabel;
  return `${Math.abs(value).toFixed(5)}° ${dir}`;
}

export function ControlPanel({
  activeLocation,
  activePhoto,
  isLoadingPhoto,
  recentExpeditions,
  isGeocoding,
  geocodeError,
  onSearch,
  onSelectPreset,
  onSelectExpedition,
  onClearExpeditions,
  onDismissError,
}: ControlPanelProps) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);

  React.useEffect(() => {
    setPhotoLoadFailed(false);
  }, [activePhoto?.url, activeLocation?.id]);

  React.useEffect(() => {
    if (activeLocation?.query) {
      setQuery(activeLocation.query);
    }
  }, [activeLocation?.id, activeLocation?.query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      onSearch('');
      return;
    }
    onSearch(trimmed);
  };

  const handlePresetClick = (preset: string) => {
    setQuery(preset);
    onSelectPreset(preset);
  };

  const handleCopyCoords = async () => {
    if (!activeLocation) return;
    const text = `${activeLocation.lat.toFixed(6)}, ${activeLocation.lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <aside className="w-full lg:w-1/3 lg:min-w-[360px] lg:max-w-[460px] lg:h-full bg-[#FBF9F5] border-b lg:border-b-0 lg:border-r border-[#E6E1D8] flex flex-col shrink-0 z-10">
      {/* Masthead */}
      <div className="px-4 sm:px-6 pt-5 sm:pt-6 pb-5 border-b border-[#E6E1D8]">
        <div className="flex items-center justify-between gap-4">
          <h1
            className="text-2xl sm:text-[26px] font-semibold tracking-tight text-zinc-900 leading-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Block Explorer
          </h1>
          <Compass className="w-5 h-5 text-blue-800 shrink-0" aria-hidden="true" />
        </div>
        <p className="mt-1.5 text-xs uppercase tracking-[0.16em] text-zinc-500 font-medium">
          Cartographic Field Guide &amp; Trivia
        </p>

        {/* Search Bar */}
        <form onSubmit={handleSubmit} className="mt-5" noValidate>
          <label htmlFor="location-search" className="sr-only">
            Search city or neighborhood
          </label>
          <div className="flex items-stretch gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="location-search"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (geocodeError) onDismissError();
                }}
                placeholder="City, neighborhood, or district…"
                disabled={isGeocoding}
                className="w-full h-11 pl-10 pr-9 bg-white border border-[#DCD6CA] rounded-lg text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:border-blue-800 disabled:opacity-60 transition-colors"
              />
              {query && !isGeocoding && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    if (geocodeError) onDismissError();
                  }}
                  aria-label="Clear search text"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isGeocoding}
              className="h-11 px-4 bg-zinc-900 text-[#FBF9F5] text-sm font-medium rounded-lg hover:bg-zinc-800 active:bg-zinc-950 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-900"
            >
              {isGeocoding ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Locating</span>
                </>
              ) : (
                <span>Explore</span>
              )}
            </button>
          </div>
        </form>

        {/* Search Error State */}
        {geocodeError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 leading-relaxed">{geocodeError}</div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="text-red-500 hover:text-red-800 p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Preset Expeditions */}
        <div className="mt-5">
          <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-500 font-semibold mb-2.5">
            Featured Destinations
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_LOCATIONS.map((preset) => {
              const isSelected =
                Boolean(activeLocation?.id.startsWith('preset-')) &&
                activeLocation?.displayName.toLowerCase() === preset.toLowerCase();
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={isGeocoding}
                  onClick={() => handlePresetClick(preset)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 disabled:opacity-50 ${
                    isSelected
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-zinc-800 border-[#DCD6CA] hover:border-zinc-400 hover:bg-[#F4F0E8]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Editorial Body */}
      <div className="lg:flex-1 lg:overflow-y-auto editorial-scroll px-4 sm:px-6 py-5 space-y-5 sm:space-y-6">
        {/* Active Viewport Card */}
        <section aria-labelledby="active-viewport-heading">
          <div className="flex items-center justify-between mb-2.5">
            <h2
              id="active-viewport-heading"
              className="text-[11px] uppercase tracking-[0.14em] text-zinc-500 font-semibold"
            >
              Active Viewport
            </h2>
            {activeLocation && (
              <span className="text-[11px] uppercase tracking-[0.12em] text-blue-800 font-medium">
                Locked
              </span>
            )}
          </div>

          {isGeocoding ? (
            <div className="bg-white border border-[#E6E1D8] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-800" aria-hidden="true" />
                <span>Resolving coordinates via Google Maps…</span>
              </div>
              <div className="h-32 w-full bg-[#F5F2EC] rounded-lg animate-pulse" />
              <div className="h-5 w-2/3 bg-[#EFECE6] rounded animate-pulse" />
              <div className="h-3.5 w-full bg-[#F5F2EC] rounded animate-pulse" />
            </div>
          ) : activeLocation ? (
            <div className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden">
              {/* Featured Place Photo (Google Places API) */}
              {isLoadingPhoto ? (
                <div className="w-full aspect-[16/9] bg-[#EFECE6] animate-pulse flex items-center justify-center border-b border-[#E6E1D8]">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-800" aria-hidden="true" />
                    <span>Fetching featured photo…</span>
                  </div>
                </div>
              ) : activePhoto && !photoLoadFailed ? (
                <figure className="border-b border-[#E6E1D8] bg-[#F4F0E8]">
                  <div className="relative w-full aspect-[16/9] overflow-hidden">
                    <img
                      src={activePhoto.url}
                      alt={
                        activePhoto.placeName
                          ? `Featured view of ${activePhoto.placeName}`
                          : `Featured view of ${activeLocation.displayName}`
                      }
                      referrerPolicy="no-referrer"
                      onError={() => setPhotoLoadFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {(activePhoto.attributionText || activePhoto.placeName) && (
                    <figcaption className="px-4 py-1.5 bg-[#FAF8F4] text-[11px] text-zinc-500 flex items-center justify-between gap-2 truncate">
                      <span className="truncate">
                        {activePhoto.placeName || activeLocation.displayName}
                      </span>
                      {activePhoto.attributionText && (
                        <span className="shrink-0 truncate max-w-[55%]">
                          Photo:{' '}
                          {activePhoto.attributionUrl ? (
                            <a
                              href={activePhoto.attributionUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline hover:text-zinc-800"
                            >
                              {activePhoto.attributionText}
                            </a>
                          ) : (
                            activePhoto.attributionText
                          )}
                        </span>
                      )}
                    </figcaption>
                  )}
                </figure>
              ) : (
                <div className="w-full py-5 px-4 bg-[#F5F1E9] border-b border-[#E6E1D8] flex items-center gap-2.5 text-xs text-zinc-500">
                  <ImageIcon className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                  <span>No featured photo available for this location</span>
                </div>
              )}

              <div className="p-4">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-blue-800 shrink-0 mt-1" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h3
                      className="text-xl font-semibold text-zinc-900 leading-snug break-words"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {activeLocation.displayName}
                    </h3>
                    <p className="mt-1 text-xs text-zinc-600 leading-relaxed">
                      {activeLocation.formattedAddress}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-500">
                      <span>{activeLocation.cityRegion}</span>
                      {activeLocation.types[0] && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">
                            {activeLocation.types[0].replace(/_/g, ' ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[#F5F1E9] border border-dashed border-[#D6CFC2] rounded-xl p-4">
              <p className="text-sm font-medium text-zinc-800">No coordinates locked yet</p>
              <p className="mt-1 text-xs text-zinc-600 leading-relaxed">
                Search for a city or select one of the featured destinations above to center the map and uncover local insights.
              </p>
            </div>
          )}
        </section>

        {/* Recent Expeditions */}
        <section aria-labelledby="recent-expeditions-heading">
          <div className="flex items-center justify-between mb-2.5">
            <h2
              id="recent-expeditions-heading"
              className="text-[11px] uppercase tracking-[0.14em] text-zinc-500 font-semibold"
            >
              Recent Expeditions
            </h2>
            {recentExpeditions.length > 0 && (
              <button
                type="button"
                onClick={onClearExpeditions}
                className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.1em] text-zinc-500 hover:text-zinc-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 rounded px-1 py-0.5"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {recentExpeditions.length === 0 ? (
            <div className="py-5 px-4 border border-[#E6E1D8] rounded-xl bg-white/60 text-center">
              <Clock className="w-4 h-4 text-zinc-400 mx-auto mb-1.5" aria-hidden="true" />
              <p className="text-xs text-zinc-600">
                Your past searches will be logged here for quick backtracking.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E6E1D8] border border-[#E6E1D8] rounded-xl bg-white overflow-hidden">
              {recentExpeditions.map((item) => {
                const isActive = activeLocation?.placeId
                  ? activeLocation.placeId === item.placeId
                  : activeLocation?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectExpedition(item)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-800 ${
                        isActive ? 'bg-[#F2EFE8]' : 'hover:bg-[#FAF8F4]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-zinc-900 truncate">
                          {item.displayName}
                        </div>
                        <div className="text-xs text-zinc-500 truncate mt-0.5">
                          {item.cityRegion}
                        </div>
                      </div>
                      <span
                        className="text-[11px] text-zinc-500 tabular-nums shrink-0"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {item.lat.toFixed(2)}, {item.lng.toFixed(2)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Retrieved Coordinates Footer */}
      <div className="px-4 sm:px-6 py-4 border-t border-[#E6E1D8] bg-[#F5F1E9]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-500 font-semibold">
              Retrieved Coordinates
            </div>
            {activeLocation ? (
              <div
                className="mt-1 text-xs sm:text-[13px] text-zinc-900 tabular-nums truncate"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {formatCoord(activeLocation.lat, 'N', 'S')} ·{' '}
                {formatCoord(activeLocation.lng, 'E', 'W')}
              </div>
            ) : (
              <div
                className="mt-1 text-xs text-zinc-400 tabular-nums"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                — . ————— , — . —————
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!activeLocation}
            onClick={handleCopyCoords}
            className="min-h-[38px] px-3 py-1.5 bg-white border border-[#DCD6CA] rounded-md text-xs font-medium text-zinc-800 hover:bg-[#FAF8F4] hover:border-zinc-400 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
