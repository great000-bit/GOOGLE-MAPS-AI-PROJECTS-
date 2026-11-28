import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';
const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_PLATFORM_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const candidate = (err as { status?: unknown; code?: unknown }).status ??
      (err as { code?: unknown }).code;
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return 0;
}

function isQuotaError(status: number, bodyText: string): boolean {
  const lower = bodyText.toLowerCase();
  return (
    status === 429 ||
    bodyText.includes('RESOURCE_EXHAUSTED') ||
    bodyText.includes('OVER_QUERY_LIMIT') ||
    bodyText.includes('QuotaExceeded') ||
    lower.includes('rate limit') ||
    lower.includes('quota exceeded')
  );
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTagsToText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

function extractFactsFromHtmlList(rawText: string): string[] {
  const cleaned = rawText
    .replace(/^```html\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const liMatches = [...cleaned.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
  if (liMatches.length > 0) {
    return liMatches
      .map((m) => stripTagsToText(m[1]))
      .filter((item) => item.length > 0)
      .slice(0, 3);
  }

  // Fallback if the model returned markdown bullets instead of <li>
  return cleaned
    .split('\n')
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .map((line) => stripTagsToText(line))
    .filter((line) => line.length > 0)
    .slice(0, 3);
}

interface AddressComponentV4 {
  longText?: string;
  shortText?: string;
  types?: string[];
}

function pickComponent(components: AddressComponentV4[], targetTypes: string[]): string {
  for (const target of targetTypes) {
    const found = components.find((c) => Array.isArray(c.types) && c.types.includes(target));
    if (found?.longText) {
      return found.longText;
    }
  }
  return '';
}

function buildPlaceLabels(
  query: string,
  formattedAddress: string,
  components: AddressComponentV4[]
): { displayName: string; cityRegion: string } {
  const neighborhood = pickComponent(components, [
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
  ]);
  const locality = pickComponent(components, [
    'locality',
    'postal_town',
    'administrative_area_level_2',
  ]);
  const state = pickComponent(components, ['administrative_area_level_1']);
  const country = pickComponent(components, ['country']);

  const displayName =
    neighborhood ||
    locality ||
    state ||
    country ||
    formattedAddress.split(',')[0]?.trim() ||
    query;

  const cityPart = neighborhood && locality && neighborhood !== locality
    ? `${neighborhood}, ${locality}`
    : locality || neighborhood || displayName;

  const regionPart = state && state !== cityPart
    ? state
    : country && country !== cityPart
      ? country
      : '';

  const cityRegion = regionPart ? `${cityPart}, ${regionPart}` : cityPart;
  return { displayName, cityRegion };
}

interface McpPlace {
  id?: string;
  place?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  googleMapsLinks?: {
    placeUrl?: string;
    placeUri?: string;
  };
}

interface GroundingSource {
  title: string;
  url: string;
}

function parseMcpResponseBody(rawText: string): any {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // Handle standard JSON response
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  // Handle Server-Sent Events (text/event-stream) response
  const dataLines = trimmed
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter((line) => line && line !== '[DONE]');

  for (let i = dataLines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(dataLines[i]);
      if (parsed?.result || parsed?.error) {
        return parsed;
      }
    } catch {
      // keep scanning earlier frames
    }
  }
  return null;
}

async function fetchMapsGroundingLitePlaces(
  mapsKey: string,
  cityRegion: string,
  category: string,
  lat: number,
  lng: number
): Promise<{
  placesContext: string;
  sources: GroundingSource[];
  quotaExceeded: boolean;
}> {
  const categoryQueries: Record<string, string> = {
    'Local cuisine': `notable local restaurants, traditional eateries, bakeries, cafes, and food markets in ${cityRegion}`,
    'Art and culture': `notable museums, art galleries, theaters, cultural centers, and architectural landmarks in ${cityRegion}`,
    'Local history': `historic monuments, heritage sites, famous plazas, and historic buildings in ${cityRegion}`,
  };

  const textQuery = categoryQueries[category] || `notable local landmarks and places in ${cityRegion}`;

  const response = await fetch('https://mapstools.googleapis.com/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'X-Goog-Api-Key': mapsKey,
      'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'search_places',
        arguments: {
          text_query: textQuery,
          location_bias: {
            circle: {
              center: { latitude: lat, longitude: lng },
              radius_meters: 4000,
            },
          },
          language_code: 'en',
        },
      },
    }),
  });

  const rawText = await response.text();
  if (!response.ok) {
    if (isQuotaError(response.status, rawText)) {
      return { placesContext: '', sources: [], quotaExceeded: true };
    }
    throw new Error(`Maps Grounding Lite HTTP ${response.status}: ${rawText.slice(0, 200)}`);
  }

  const rpcPayload = parseMcpResponseBody(rawText);
  if (rpcPayload?.error) {
    const errMsg = JSON.stringify(rpcPayload.error);
    if (isQuotaError(400, errMsg)) {
      return { placesContext: '', sources: [], quotaExceeded: true };
    }
    throw new Error(rpcPayload.error.message || 'Maps Grounding Lite RPC error');
  }

  const result = rpcPayload?.result;
  let structured: { places?: McpPlace[]; summary?: string } = result?.structuredContent || {};

  if (!structured.places && Array.isArray(result?.content)) {
    const textPart = result.content.find((c: any) => c?.type === 'text' && typeof c.text === 'string');
    if (textPart) {
      try {
        const parsed = JSON.parse(textPart.text);
        structured = parsed.response || parsed;
      } catch {
        // Ignore non-JSON text part
      }
    }
  }

  const places = Array.isArray(structured.places) ? structured.places : [];
  const sources: GroundingSource[] = [];
  const placeLines: string[] = [];

  for (const p of places.slice(0, 10)) {
    const name = p.displayName?.text || p.id || '';
    const addr = p.formattedAddress || '';
    const url = p.googleMapsLinks?.placeUrl || p.googleMapsLinks?.placeUri || '';
    if (name) {
      placeLines.push(`- ${name}${addr ? ` (${addr})` : ''}`);
      if (url) {
        sources.push({ title: name, url });
      }
    }
  }

  const summaryBlock = structured.summary ? `Area summary:\n${structured.summary}\n\n` : '';
  const placesBlock = placeLines.length > 0 ? `Verified nearby places:\n${placeLines.join('\n')}` : '';

  return {
    placesContext: `${summaryBlock}${placesBlock}`.trim(),
    sources,
    quotaExceeded: false,
  };
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/config', (_req: Request, res: Response) => {
    const mapsApiKey = getMapsApiKey();
    res.json({
      mapsApiKeyConfigured: Boolean(mapsApiKey),
      mapsApiKey,
    });
  });

  app.get('/api/geocode', async (req: Request, res: Response) => {
    const rawAddress = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (!rawAddress) {
      res.status(400).json({ error: 'Please enter a city, neighborhood, or landmark to explore.' });
      return;
    }
    if (rawAddress.length > 200) {
      res.status(400).json({ error: 'Search query is too long. Please shorten it to under 200 characters.' });
      return;
    }

    const mapsKey = getMapsApiKey();
    if (!mapsKey) {
      res.status(503).json({
        error: 'Google Maps Platform key is not configured yet. Complete Maps setup to enable search.',
      });
      return;
    }

    try {
      const endpoint = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(rawAddress)}?languageCode=en`;
      const geoRes = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'results.placeId,results.place,results.location,results.formattedAddress,results.addressComponents,results.viewport,results.types',
        },
      });

      const bodyText = await geoRes.text();
      if (!geoRes.ok) {
        if (isQuotaError(geoRes.status, bodyText)) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached. Please try again later or update your billing plan.',
            code: 'RESOURCE_EXHAUSTED',
          });
          return;
        }
        res.status(geoRes.status >= 400 && geoRes.status < 500 ? 400 : 502).json({
          error: 'Unable to reach the Geocoding service right now. Please try another search or retry shortly.',
        });
        return;
      }

      const data = JSON.parse(bodyText);
      const first = Array.isArray(data?.results) ? data.results[0] : undefined;

      if (!first || typeof first.location?.latitude !== 'number' || typeof first.location?.longitude !== 'number') {
        res.status(404).json({
          error: `No matching location found for "${rawAddress}". Try adding a city or country name.`,
        });
        return;
      }

      const components: AddressComponentV4[] = Array.isArray(first.addressComponents)
        ? first.addressComponents
        : [];
      const formattedAddress: string = first.formattedAddress || rawAddress;
      const { displayName, cityRegion } = buildPlaceLabels(rawAddress, formattedAddress, components);

      res.json({
        placeId: first.placeId || '',
        displayName,
        cityRegion,
        formattedAddress,
        lat: first.location.latitude,
        lng: first.location.longitude,
        viewport: first.viewport || undefined,
        types: Array.isArray(first.types) ? first.types : [],
      });
    } catch (error) {
      console.error('Geocode API error:', error);
      res.status(500).json({
        error: 'Something went wrong while looking up that place. Please try again.',
      });
    }
  });

  app.post('/api/insights', async (req: Request, res: Response) => {
    const cityRegion = typeof req.body?.cityRegion === 'string' ? req.body.cityRegion.trim() : '';
    const placeName = typeof req.body?.placeName === 'string' ? req.body.placeName.trim() : '';

    const targetLabel = cityRegion || placeName;
    if (!targetLabel) {
      res.status(400).json({ error: 'A valid location is required to generate local insights.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const prompt =
        `You are a local tour guide for ${targetLabel}. Give me exactly 3 short, highly engaging, and unusual or surprising fun facts about this place. Keep each fact under 2 sentences. Format the response as a clean HTML unordered list (<ul>) so I can inject it directly.`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
      });

      const text = response.text ?? '';
      const facts = extractFactsFromHtmlList(text);

      if (facts.length === 0) {
        res.status(502).json({
          error: 'Could not extract local insights for this location. Please try refreshing.',
        });
        return;
      }

      res.json({ facts });
    } catch (error) {
      const msg = getErrorMessage(error);
      const status = extractErrorStatus(error);
      console.error('Insights API error:', error);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Gemini API key is not configured in Settings > Secrets.',
        });
        return;
      }
      if (isQuotaError(status, msg)) {
        res.status(429).json({
          error: 'Gemini API rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to load local insights right now. Please try again.',
      });
    }
  });

  app.post('/api/quiz', async (req: Request, res: Response) => {
    const cityRegion = typeof req.body?.cityRegion === 'string' ? req.body.cityRegion.trim() : '';
    const placeName = typeof req.body?.placeName === 'string' ? req.body.placeName.trim() : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const hyperlocal = Boolean(req.body?.hyperlocal);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);

    const allowedCategories = ['Local cuisine', 'Art and culture', 'Local history'];
    if (!cityRegion && !placeName) {
      res.status(400).json({ error: 'Select a location before starting the quiz.' });
      return;
    }
    if (!allowedCategories.includes(category)) {
      res.status(400).json({ error: 'Please select a valid trivia category.' });
      return;
    }
    if (hyperlocal && (Number.isNaN(lat) || Number.isNaN(lng))) {
      res.status(400).json({ error: 'Coordinates are required for Hyperlocal mode.' });
      return;
    }

    const targetPlace = cityRegion || placeName;

    try {
      const ai = getGeminiClient();
      const mapsKey = getMapsApiKey();
      let groundedContext = '';
      let sources: GroundingSource[] = [];
      let grounded = false;

      if (hyperlocal) {
        if (!mapsKey) {
          res.status(503).json({
            error: 'Google Maps Platform key is required for Hyperlocal mode.',
          });
          return;
        }

        // 1. Primary path: Google Maps Grounding Lite MCP (search_places)
        try {
          const mcpData = await fetchMapsGroundingLitePlaces(
            mapsKey,
            targetPlace,
            category,
            lat,
            lng
          );
          if (mcpData.quotaExceeded) {
            res.status(429).json({
              error: 'Google Maps Platform quota reached for Hyperlocal lookup.',
              code: 'RESOURCE_EXHAUSTED',
            });
            return;
          }
          if (mcpData.placesContext) {
            groundedContext = mcpData.placesContext;
            sources = mcpData.sources;
            grounded = true;
          }
        } catch (mcpErr) {
          console.warn('Maps Grounding Lite MCP fallback to Gemini googleMaps tool:', mcpErr);
        }

        // 2. Resilient fallback: Gemini built-in googleMaps grounding tool if MCP returned empty or is not enabled on key
        if (!groundedContext) {
          try {
            const mapsPrompt =
              `List 6 specific, authentic real-world venues, streets, or landmarks in ${targetPlace} relevant to "${category}", with brief factual details about each place's neighborhood, street/location, and specialty or historical significance.`;
            const groundingResponse = await ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: mapsPrompt,
              config: {
                tools: [{ googleMaps: {} }],
                toolConfig: {
                  retrievalConfig: {
                    latLng: { latitude: lat, longitude: lng },
                  },
                },
              },
            });

            groundedContext = groundingResponse.text ?? '';
            const chunks = groundingResponse.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(chunks)) {
              for (const chunk of chunks) {
                if (chunk?.maps?.uri && chunk?.maps?.title) {
                  sources.push({
                    title: chunk.maps.title,
                    url: chunk.maps.uri,
                  });
                }
              }
            }
            grounded = Boolean(groundedContext.trim());
          } catch (groundingErr) {
            const gMsg = getErrorMessage(groundingErr);
            const gStatus = extractErrorStatus(groundingErr);
            console.warn('Gemini googleMaps grounding fallback failed:', gMsg);
            if (isQuotaError(gStatus, gMsg)) {
              res.status(429).json({
                error: 'API quota reached for Hyperlocal live Maps lookup. Please wait a moment or switch to Standard mode.',
                code: 'GEMINI_QUOTA_EXCEEDED',
              });
              return;
            }
          }
        }

        if (!grounded || !groundedContext.trim()) {
          res.status(503).json({
            error: 'Live Google Maps data for Hyperlocal mode is temporarily unavailable for this area. Try again or switch to Standard mode.',
            code: 'HYPERLOCAL_UNAVAILABLE',
          });
          return;
        }
      }

      const quizPrompt = hyperlocal && groundedContext
        ? `You are crafting a challenging HYPERLOCAL trivia quiz for "${targetPlace}" in the category "${category}".
Use ONLY the verified live Google Maps places data below to anchor each question to real streets, neighborhoods, and specific local venues/landmarks. Make the questions genuinely harder and more specific than standard tourist trivia (for example, testing neighborhood locations, signature offerings, architectural details, or historic context of these exact places). Never include the answer inside the question text.

LIVE GOOGLE MAPS DATA:
${groundedContext}

Generate exactly 3 multiple-choice questions, each with 4 plausible options, a 0-based correctIndex (0-3), and a concise 1-2 sentence explanation.`
        : `You are crafting an engaging 3-question multiple-choice trivia quiz about "${targetPlace}" in the category "${category}".
Make the questions interesting, accurate, and varied in difficulty. Never include the answer inside the question text.
Generate exactly 3 multiple-choice questions, each with 4 plausible options, a 0-based correctIndex (0-3), and a concise 1-2 sentence explanation.`;

      const quizResponse = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: quizPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: {
                      type: Type.STRING,
                      description: 'The trivia question text.',
                    },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Exactly 4 distinct multiple-choice answer strings.',
                    },
                    correctIndex: {
                      type: Type.INTEGER,
                      description: '0-based index (0, 1, 2, or 3) of the correct option.',
                    },
                    explanation: {
                      type: Type.STRING,
                      description: 'A short 1-2 sentence explanation of the correct answer.',
                    },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const rawJson = (quizResponse.text ?? '{}')
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      let parsed: any = {};
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        const objMatch = rawJson.match(/\{[\s\S]*\}/);
        if (objMatch) {
          try {
            parsed = JSON.parse(objMatch[0]);
          } catch {
            parsed = {};
          }
        }
      }
      const questions = Array.isArray(parsed?.questions)
        ? parsed.questions
            .filter(
              (q: any) =>
                typeof q?.question === 'string' &&
                Array.isArray(q?.options) &&
                q.options.length >= 2 &&
                typeof q?.correctIndex === 'number'
            )
            .slice(0, 3)
            .map((q: any) => ({
              question: q.question,
              options: q.options.slice(0, 4).map(String),
              correctIndex: Math.min(Math.max(0, Math.round(q.correctIndex)), Math.min(q.options.length, 4) - 1),
              explanation: typeof q.explanation === 'string' ? q.explanation : '',
            }))
        : [];

      if (questions.length === 0) {
        res.status(502).json({
          error: 'Could not generate trivia questions right now. Please try again.',
        });
        return;
      }

      // Deduplicate sources by URL
      const seenUrls = new Set<string>();
      const uniqueSources = sources.filter((s) => {
        if (!s.url || seenUrls.has(s.url)) return false;
        seenUrls.add(s.url);
        return true;
      });

      res.json({
        questions,
        sources: uniqueSources.slice(0, 6),
        grounded,
      });
    } catch (error) {
      const msg = getErrorMessage(error);
      const status = extractErrorStatus(error);
      console.error('Quiz API error:', error);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Gemini API key is not configured in Settings > Secrets.',
        });
        return;
      }
      if (isQuotaError(status, msg)) {
        res.status(429).json({
          error: 'API rate limit reached while generating your quiz. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to generate your trivia quiz right now. Please try again.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Block Explorer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Block Explorer server:', err);
  process.exit(1);
});
