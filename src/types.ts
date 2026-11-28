export type MapLayerType = 'roadmap' | 'satellite' | 'terrain';

export type QuizCategory = 'Local cuisine' | 'Art and culture' | 'Local history';

export interface LatLngBoundsData {
  low: { latitude: number; longitude: number };
  high: { latitude: number; longitude: number };
}

export interface GeocodedLocation {
  id: string;
  query: string;
  placeId: string;
  displayName: string;
  cityRegion: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  viewport?: LatLngBoundsData;
  types: string[];
  exploredAt: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizSource {
  title: string;
  url: string;
}

export interface QuizPayload {
  questions: QuizQuestion[];
  sources: QuizSource[];
  grounded: boolean;
}

export interface PlacePhotoData {
  url: string;
  attributionText?: string;
  attributionUrl?: string;
  placeName?: string;
}

