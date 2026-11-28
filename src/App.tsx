import { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, AlertCircle } from 'lucide-react';
import { ControlPanel } from './components/ControlPanel';
import { MapCanvas } from './components/MapCanvas';
import { QuizModal } from './components/QuizModal';
import type { GeocodedLocation, MapLayerType, PlacePhotoData } from './types';

const RECENT_STORAGE_KEY = 'block_explorer_recent_expeditions_v1';

interface PresetSeed {
  query: string;
  displayName: string;
  cityRegion: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  viewport: {
    low: { latitude: number; longitude: number };
    high: { latitude: number; longitude: number };
  };
  types: string[];
}

const PRESET_LOCATIONS_DATA: Record<string, PresetSeed> = {
  'buenos aires': {
    query: 'Buenos Aires',
    displayName: 'Buenos Aires',
    cityRegion: 'Buenos Aires, Argentina',
    formattedAddress: 'Buenos Aires, Autonomous City of Buenos Aires, Argentina',
    lat: -34.603722,
    lng: -58.381592,
    viewport: {
      low: { latitude: -34.705159, longitude: -58.531452 },
      high: { latitude: -34.526546, longitude: -58.335147 },
    },
    types: ['locality', 'political'],
  },
  shibuya: {
    query: 'Shibuya',
    displayName: 'Shibuya',
    cityRegion: 'Shibuya, Tokyo',
    formattedAddress: 'Shibuya City, Tokyo, Japan',
    lat: 35.6598,
    lng: 139.7006,
    viewport: {
      low: { latitude: 35.6418, longitude: 139.6695 },
      high: { latitude: 35.6897, longitude: 139.7219 },
    },
    types: ['locality', 'political'],
  },
  copacabana: {
    query: 'Copacabana',
    displayName: 'Copacabana',
    cityRegion: 'Copacabana, Rio de Janeiro',
    formattedAddress: 'Copacabana, Rio de Janeiro - State of Rio de Janeiro, Brazil',
    lat: -22.971964,
    lng: -43.182543,
    viewport: {
      low: { latitude: -22.9879, longitude: -43.1995 },
      high: { latitude: -22.9565, longitude: -43.1665 },
    },
    types: ['sublocality', 'political'],
  },
  cologne: {
    query: 'Cologne',
    displayName: 'Cologne',
    cityRegion: 'Cologne, North Rhine-Westphalia',
    formattedAddress: 'Cologne, Germany',
    lat: 50.937531,
    lng: 6.960279,
    viewport: {
      low: { latitude: 50.83045, longitude: 6.77253 },
      high: { latitude: 51.08497, longitude: 7.16202 },
    },
    types: ['locality', 'political'],
  },
  lima: {
    query: 'Lima',
    displayName: 'Lima',
    cityRegion: 'Lima, Peru',
    formattedAddress: 'Lima, Peru',
    lat: -12.046374,
    lng: -77.042793,
    viewport: {
      low: { latitude: -12.2, longitude: -77.15 },
      high: { latitude: -11.93, longitude: -76.92 },
    },
    types: ['locality', 'political'],
  },
};

function loadRecentExpeditions(): GeocodedLocation[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function pickAddressComponent(
  components: google.maps.GeocoderAddressComponent[],
  targetTypes: string[]
): string {
  for (const target of targetTypes) {
    const found = components.find(
      (c) => Array.isArray(c.types) && c.types.includes(target)
    );
    if (found?.long_name) {
      return found.long_name;
    }
  }
  return '';
}

function buildPlaceLabelsFromGeocoder(
  query: string,
  result: google.maps.GeocoderResult
): { displayName: string; cityRegion: string } {
  const components = Array.isArray(result.address_components)
    ? result.address_components
    : [];
  const neighborhood = pickAddressComponent(components, [
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
  ]);
  const locality = pickAddressComponent(components, [
    'locality',
    'postal_town',
    'administrative_area_level_2',
  ]);
  const state = pickAddressComponent(components, ['administrative_area_level_1']);
  const country = pickAddressComponent(components, ['country']);

  const formattedAddress = result.formatted_address || query;
  const displayName =
    neighborhood ||
    locality ||
    state ||
    country ||
    formattedAddress.split(',')[0]?.trim() ||
    query;

  const cityPart =
    neighborhood && locality && neighborhood !== locality
      ? `${neighborhood}, ${locality}`
      : locality || neighborhood || displayName;

  const regionPart =
    state && state !== cityPart
      ? state
      : country && country !== cityPart
        ? country
        : '';

  const cityRegion = regionPart ? `${cityPart}, ${regionPart}` : cityPart;
  return { displayName, cityRegion };
}

function isQuotaErrorLike(err: unknown): boolean {
  const str =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : JSON.stringify(err || '');
  return (
    str.includes('OVER_QUERY_LIMIT') ||
    str.includes('RESOURCE_EXHAUSTED') ||
    str.includes('QuotaExceeded')
  );
}

function ExplorerWorkspace({
  onQuotaExceeded,
  mapsLoadError,
}: {
  onQuotaExceeded: () => void;
  mapsLoadError: string | null;
}) {
  const geocodingLib = useMapsLibrary('geocoding');
  const placesLib = useMapsLibrary('places');

  const [activeLocation, setActiveLocation] = useState<GeocodedLocation | null>(null);
  const [recentExpeditions, setRecentExpeditions] = useState<GeocodedLocation[]>(() =>
    loadRecentExpeditions()
  );
  const [mapLayer, setMapLayer] = useState<MapLayerType>('roadmap');

  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);

  const [activePhoto, setActivePhoto] = useState<PlacePhotoData | null>(null);
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);

  const [insights, setInsights] = useState<string[]>([]);
  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const photoRequestIdRef = useRef(0);
  const insightsRequestIdRef = useRef(0);
  const insightsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      insightsAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        RECENT_STORAGE_KEY,
        JSON.stringify(recentExpeditions.slice(0, 8))
      );
    } catch {
      // Ignore storage failures in private browsing
    }
  }, [recentExpeditions]);

  const fetchInsightsForLocation = useCallback(async (loc: GeocodedLocation) => {
    insightsAbortRef.current?.abort();
    const controller = new AbortController();
    insightsAbortRef.current = controller;
    const requestId = ++insightsRequestIdRef.current;

    setIsLoadingInsights(true);
    setInsightsError(null);
    setInsights([]);

    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          placeName: loc.displayName,
          cityRegion: loc.cityRegion,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (insightsRequestIdRef.current !== requestId) return;

      if (!res.ok) {
        setInsightsError(data?.error || 'Could not load local insights for this location.');
        return;
      }
      if (!Array.isArray(data?.facts) || data.facts.length === 0) {
        setInsightsError('No insights were generated for this place. Please retry.');
        return;
      }
      setInsights(data.facts);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (insightsRequestIdRef.current !== requestId) return;
      setInsightsError('Network error while contacting Gemini for local insights.');
    } finally {
      if (insightsRequestIdRef.current === requestId) {
        setIsLoadingInsights(false);
      }
    }
  }, []);

  // Fetch a fresh featured photo via Google Places API (New) whenever activeLocation changes
  useEffect(() => {
    if (!activeLocation || !placesLib) {
      setActivePhoto(null);
      setIsLoadingPhoto(false);
      return;
    }

    const requestId = ++photoRequestIdRef.current;
    setIsLoadingPhoto(true);
    setActivePhoto(null);

    async function loadFeaturedPhoto() {
      if (!placesLib || !activeLocation) return;

      try {
        let selectedPhoto: google.maps.places.Photo | null = null;
        let resolvedPlaceName: string | undefined;

        // 1. Try Place Details (New) if we have a placeId
        if (activeLocation.placeId) {
          try {
            const place = new placesLib.Place({ id: activeLocation.placeId });
            await place.fetchFields({ fields: ['displayName', 'photos'] });
            if (place.photos && place.photos.length > 0) {
              selectedPhoto = place.photos[0];
              resolvedPlaceName = place.displayName || activeLocation.displayName;
            }
          } catch (detailErr) {
            if (isQuotaErrorLike(detailErr)) {
              onQuotaExceeded();
            }
          }
        }

        // 2. Otherwise search via Place.searchByText (Places API New) for a landmark/city photo
        if (!selectedPhoto) {
          const textQuery = activeLocation.cityRegion
            .toLowerCase()
            .includes(activeLocation.displayName.toLowerCase())
            ? activeLocation.cityRegion
            : `${activeLocation.displayName}, ${activeLocation.cityRegion}`;

          const searchResult = await placesLib.Place.searchByText({
            textQuery,
            fields: ['displayName', 'photos'],
            locationBias: { lat: activeLocation.lat, lng: activeLocation.lng },
            maxResultCount: 5,
            language: 'en',
          });

          const placesList = Array.isArray(searchResult?.places) ? searchResult.places : [];
          const withPhoto = placesList.find(
            (p: google.maps.places.Place) => p.photos && p.photos.length > 0
          );
          if (withPhoto && withPhoto.photos && withPhoto.photos.length > 0) {
            selectedPhoto = withPhoto.photos[0];
            resolvedPlaceName = withPhoto.displayName || activeLocation.displayName;
          }
        }

        if (photoRequestIdRef.current !== requestId) return;

        if (selectedPhoto) {
          const url = selectedPhoto.getURI({ maxWidth: 800, maxHeight: 500 });
          if (url) {
            const firstAttribution = selectedPhoto.authorAttributions?.[0];
            setActivePhoto({
              url,
              attributionText: firstAttribution?.displayName || undefined,
              attributionUrl: firstAttribution?.uri || undefined,
              placeName: resolvedPlaceName,
            });
          } else {
            setActivePhoto(null);
          }
        } else {
          setActivePhoto(null);
        }
      } catch (err) {
        if (isQuotaErrorLike(err)) {
          onQuotaExceeded();
        }
        if (photoRequestIdRef.current === requestId) {
          setActivePhoto(null);
        }
      } finally {
        if (photoRequestIdRef.current === requestId) {
          setIsLoadingPhoto(false);
        }
      }
    }

    void loadFeaturedPhoto();
  }, [activeLocation, placesLib, onQuotaExceeded]);

  const activateLocation = useCallback(
    (nextLocation: GeocodedLocation) => {
      setActiveLocation(nextLocation);
      setRecentExpeditions((prev) => {
        const filtered = prev.filter((item) => {
          if (nextLocation.placeId && item.placeId) {
            return item.placeId !== nextLocation.placeId;
          }
          if (!nextLocation.placeId && !item.placeId) {
            return (
              item.displayName.toLowerCase() !== nextLocation.displayName.toLowerCase() ||
              item.cityRegion.toLowerCase() !== nextLocation.cityRegion.toLowerCase()
            );
          }
          return (
            item.displayName.toLowerCase() !== nextLocation.displayName.toLowerCase() ||
            item.cityRegion.toLowerCase() !== nextLocation.cityRegion.toLowerCase()
          );
        });
        return [nextLocation, ...filtered].slice(0, 8);
      });
      void fetchInsightsForLocation(nextLocation);
    },
    [fetchInsightsForLocation]
  );

  // Hardcoded coordinates for the 5 presets (no Geocoding API call)
  const handleSelectPreset = useCallback(
    (presetName: string) => {
      const seed = PRESET_LOCATIONS_DATA[presetName.toLowerCase()];
      if (!seed) return;

      setGeocodeError(null);
      const nextLocation: GeocodedLocation = {
        id: `preset-${seed.displayName.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        query: seed.query,
        placeId: '',
        displayName: seed.displayName,
        cityRegion: seed.cityRegion,
        formattedAddress: seed.formattedAddress,
        lat: seed.lat,
        lng: seed.lng,
        viewport: seed.viewport,
        types: seed.types,
        exploredAt: new Date().toISOString(),
      };
      activateLocation(nextLocation);
    },
    [activateLocation]
  );

  // Free-text search using the Google Maps JavaScript API's built-in Geocoder class
  const handleSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setGeocodeError('Please enter a city, neighborhood, or landmark to explore.');
        return;
      }

      if (mapsLoadError) {
        setGeocodeError(mapsLoadError);
        return;
      }

      if (!geocodingLib) {
        setGeocodeError('Google Maps Geocoder is still initializing. Please try again in a moment.');
        return;
      }

      setIsGeocoding(true);
      setGeocodeError(null);

      try {
        const geocoder = new geocodingLib.Geocoder();
        const { results } = await geocoder.geocode({ address: trimmed });

        const first = Array.isArray(results) ? results[0] : undefined;
        if (!first || !first.geometry?.location) {
          setGeocodeError(
            `No matching location found for "${trimmed}". Try adding a city or country name.`
          );
          return;
        }

        const lat = first.geometry.location.lat();
        const lng = first.geometry.location.lng();
        const bounds = first.geometry.viewport;
        const viewport = bounds
          ? {
              low: {
                latitude: bounds.getSouthWest().lat(),
                longitude: bounds.getSouthWest().lng(),
              },
              high: {
                latitude: bounds.getNorthEast().lat(),
                longitude: bounds.getNorthEast().lng(),
              },
            }
          : undefined;

        const { displayName, cityRegion } = buildPlaceLabelsFromGeocoder(trimmed, first);

        const nextLocation: GeocodedLocation = {
          id: `${first.place_id || trimmed}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          query: trimmed,
          placeId: first.place_id || '',
          displayName,
          cityRegion,
          formattedAddress: first.formatted_address || trimmed,
          lat,
          lng,
          viewport,
          types: Array.isArray(first.types) ? first.types : [],
          exploredAt: new Date().toISOString(),
        };

        activateLocation(nextLocation);
      } catch (err) {
        if (isQuotaErrorLike(err)) {
          onQuotaExceeded();
          setGeocodeError(
            'Google Maps Geocoder quota reached. Please try again later or select a featured destination.'
          );
          return;
        }
        const errCode = String(
          (err as { code?: string; status?: string })?.code ||
            (err as { status?: string })?.status ||
            (err instanceof Error ? err.message : '')
        );
        if (errCode.includes('ZERO_RESULTS')) {
          setGeocodeError(
            `No matching location found for "${trimmed}". Try adding a city or country name.`
          );
        } else if (errCode.includes('REQUEST_DENIED')) {
          setGeocodeError(
            'Google Maps Geocoder access was denied for this key. Try selecting a featured destination.'
          );
        } else {
          setGeocodeError(
            `Unable to geocode "${trimmed}" right now. Try a featured destination or check your query.`
          );
        }
      } finally {
        setIsGeocoding(false);
      }
    },
    [geocodingLib, mapsLoadError, activateLocation, onQuotaExceeded]
  );

  const handleSelectExpedition = useCallback(
    (loc: GeocodedLocation) => {
      const refreshed: GeocodedLocation = {
        ...loc,
        exploredAt: new Date().toISOString(),
      };
      setGeocodeError(null);
      setActiveLocation(refreshed);
      void fetchInsightsForLocation(refreshed);
    },
    [fetchInsightsForLocation]
  );

  const handleClearExpeditions = useCallback(() => {
    setRecentExpeditions([]);
  }, []);

  return (
    <>
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
        <ControlPanel
          activeLocation={activeLocation}
          activePhoto={activePhoto}
          isLoadingPhoto={isLoadingPhoto}
          recentExpeditions={recentExpeditions}
          isGeocoding={isGeocoding}
          geocodeError={geocodeError}
          onSearch={handleSearch}
          onSelectPreset={handleSelectPreset}
          onSelectExpedition={handleSelectExpedition}
          onClearExpeditions={handleClearExpeditions}
          onDismissError={() => setGeocodeError(null)}
        />

        <MapCanvas
          activeLocation={activeLocation}
          mapLayer={mapLayer}
          onChangeMapLayer={setMapLayer}
          insights={insights}
          isLoadingInsights={isLoadingInsights}
          insightsError={insightsError}
          onRetryInsights={() => {
            if (activeLocation) void fetchInsightsForLocation(activeLocation);
          }}
          onOpenQuiz={() => setIsQuizOpen(true)}
        />
      </div>

      <QuizModal
        isOpen={isQuizOpen}
        location={activeLocation}
        onClose={() => setIsQuizOpen(false)}
        onQuotaExceeded={onQuotaExceeded}
      />
    </>
  );
}

export default function App() {
  const [mapsApiKey, setMapsApiKey] = useState<string>('');
  const [configLoaded, setConfigLoaded] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [mapsLoadError, setMapsLoadError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const handleQuotaExceeded = useCallback(() => {
    setQuotaExceeded(true);
  }, []);

  const handleMapsError = useCallback((err: unknown) => {
    if (isQuotaErrorLike(err)) {
      setQuotaExceeded(true);
    }
    setMapsLoadError(
      'Unable to load Google Maps services right now. Check your connection or select a featured destination.'
    );
  }, []);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchConfig() {
      try {
        const res = await fetch('/api/config');
        const data = await res.json();
        const fallbackEnvKey =
          (import.meta as unknown as { env?: Record<string, string> }).env
            ?.VITE_GOOGLE_MAPS_API_KEY || '';
        const resolvedKey = (data?.mapsApiKey || fallbackEnvKey || '').trim();
        if (!cancelled) {
          if (!resolvedKey) {
            setConfigError(
              'Google Maps Platform key is not available. Enable Google Maps in the project setup to launch the map.'
            );
          } else {
            setMapsApiKey(resolvedKey);
          }
          setConfigLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setConfigError('Could not load application configuration. Please refresh the page.');
          setConfigLoaded(true);
        }
      }
    }
    fetchConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col bg-[#FBF9F5] text-zinc-900">
      {/* Mandatory Demo Key Quota Banner (Case A) */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {!configLoaded ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-blue-900 mb-3" aria-hidden="true" />
          <p className="text-sm font-medium text-zinc-700">Initializing Block Explorer…</p>
        </div>
      ) : configError ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-6 text-center shadow-sm">
            <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-3" aria-hidden="true" />
            <h2
              className="text-lg font-semibold text-zinc-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Map configuration unavailable
            </h2>
            <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{configError}</p>
          </div>
        </div>
      ) : (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={['marker', 'geocoding', 'places']}
          onError={handleMapsError}
        >
          <ExplorerWorkspace
            onQuotaExceeded={handleQuotaExceeded}
            mapsLoadError={mapsLoadError}
          />
        </APIProvider>
      )}
    </div>
  );
}
