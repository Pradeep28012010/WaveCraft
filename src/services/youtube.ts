import type { Track } from '../types';
import { apiUrl, PROD_API_ORIGIN } from './apiConfig';

export function decodeHtmlEntities(str?: string): string {
  if (!str) return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

const JUNK_SEGMENT_REGEX =
  /^(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video\s+song|lyrical\s+video|lyrical\s+song|lyrical|audio\s+song|full\s+song|full\s+audio|official\s+video|official\s+audio|official\s+music\s+video|title\s+track\s+(?:video\s+)?song|title\s+track|teaser|trailer|promo|glimpse|making|behind\s+the\s+scenes|4k|8k|hd|1080p|uhd|telugu|tamil|hindi|kannada|malayalam|bhojpuri|punjabi|english|remastered|status|shorts)$/i;

export function isJunkSegment(segment?: string): boolean {
  if (!segment) return true;
  const s = segment.trim();
  if (s.length <= 1) return true;
  return JUNK_SEGMENT_REGEX.test(s);
}

export function cleanSongTitlePart(str: string): string {
  if (!str) return '';
  return decodeHtmlEntities(str)
    .replace(
      /\s*[\(\[](?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrical\s*(?:video\s*)?song|lyrical\s*video|video\s*song|full\s*(?:video\s*)?song|full\s*song|full\s*video|4k|8k|hd|audio\s*song|audio|visualizer|remastered|lyrics|prod\s*\..*?|dir\s*\..*?|with\s*lyrics|song)[\)\]]\s*/gi,
      ' '
    )
    .replace(
      /\s*(?:latest\s*(?:punjabi|hindi|telugu|tamil|bhojpuri|malayalam|kannada|english)?\s*songs?\s*(?:202\d)?|new\s*(?:hindi|punjabi|telugu|tamil|bhojpuri|malayalam|kannada|english)?\s*songs?\s*(?:202\d)?)\s*/gi,
      ' '
    )
    .replace(
      /^(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video\s+song|lyrical\s+video|lyrical\s+song|lyrical|full\s+song|official\s+music\s+video|official\s+video|official\s+audio|4k\s+video|8k\s+video|audio\s+song|audio)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(
      /\s*[-–—:|]?\s*(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video\s+song|lyrical\s+video|lyrical\s+song|lyrical|full\s+song|full\s+audio|8k\s+video|4k\s+video|hd\s+video|official\s+music\s+video|official\s+video|official\s+audio|audio\s+song|title\s+track\s+(?:video\s+)?song|title\s+track)\b.*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, '')
    .trim();
}

export function cleanYouTubeTitle(raw: string): string {
  const decoded = decodeHtmlEntities(raw);
  const pipeParts = decoded.split('|').map((s) => s.trim()).filter(Boolean);

  if (pipeParts.length > 0) {
    if (/new\s*songs?|latest\s*songs?/i.test(pipeParts[0]) && pipeParts[1]) {
      return cleanSongTitlePart(pipeParts[1]);
    }
    const clean0 = cleanSongTitlePart(pipeParts[0]);
    if (clean0 && !isJunkSegment(clean0)) {
      return clean0;
    }
    if (pipeParts[1]) {
      return cleanSongTitlePart(pipeParts[1]);
    }
  }

  return cleanSongTitlePart(decoded);
}

export interface RawYouTubeTrackItem {
  videoId: string;
  title: string;
  author?: string;
  lengthSeconds?: number | string;
  duration?: number | string;
  thumbnail?: string;
  thumbnailLarge?: string;
}

const KNOWN_COMPOSERS_REGEX =
  /\b(anirudh|devi\s*sri\s*prasad|dsp|thaman|rahman|a\.?r\.?\s*rahman|pritam|sachin-jigar|sachin\s*jigar|arijit|sid\s*sriram|karan\s*aujla|diljit|badshah|shreya|sunidhi|armaan\s*malik|darshan\s*raval|jubin|vishal|shekhar|amit\s*trivedi|santhosh\s*narayanan|sushin\s*shyam|hesham|harris\s*jayaraj|yuvan|g\.?v\.?\s*prakash|keeravaani|keeravani|ilaiyaraaja|chithra|spb|shankar\s*mahadevan|hariharan|udit\s*narayan|kumar\s*sanu|alka\s*yagnik|sonu\s*nigam|gv\s*prakash|honey\s*singh|mc\s*stan|raftaar|king|divine|sidhu\s*moose\s*wala|jasleen\s*royal|shilpa\s*rao|monali\s*thakur|neha\s*kakkar|tony\s*kakkar|mika\s*singh|guru\s*randhawa)\b/i;

const STUDIO_LABEL_DISCARD_REGEX =
  /\b(sun\s*pictures|lyca\s*productions|sithara\s*entertainments|mythri\s*movie\s*makers|t-series|sony\s*music|aditya\s*music|zee\s*music|lahari|saregama|think\s*music|tips|yrf|hombale|pen\s*movies|geetha\s*arts|dvo|shree\s*music|times\s*music|vevo|official|channel|records|films|movies)\b/i;

const JUNK_DISCARD_REGEX =
  /\b(karaoke|minus\s*one|backing\s*track|no\s*vocals?|without\s*vocals?|vocal\s*cut|off\s*vocal|sing\s*along|maa\s*paata\s*mee\s*nota|dance\s*performance|dance\s*cover|choreography|choreographed|duet\s*dance|college\s*dance|stage\s*performance|drama\s*company|reactions?|review|tutorial|lesson|ringtone|whatsapp\s*status|shorts|sound\s*effect|sfx|status\s*video|tiktok\s*audio)\b/i;

const INSTRUMENTAL_REGEX =
  /\b(instrumental|karaoke|backing\s*track|minus\s*one|no\s*vocals?|without\s*vocals?|off\s*vocal|vocal\s*cut|piano\s*(?:cover|version)|flute\s*(?:cover|version)|guitar\s*(?:cover|version)|violin\s*(?:cover|version)|sax\s*(?:cover|version)|bgm|theme\s*music|theme\s*song|theme\s*track|background\s*score|background\s*music|original\s*score|shehnai|sitar|veena|bansuri)\b/i;

const BGM_REGEX = /\b(bgm|background\s*score|background\s*music|theme\s*music)\b/i;

const JUNK_AUDIO_REGEX =
  /\b(ringtone|sound\s*effect|sfx|notification|alarm|asmr|status|whatsapp\s*status|short\s*audio)\b/i;

const OFFICIAL_SONG_REGEX =
  /\b(official\s*(?:video|audio)|full\s*(?:video\s*)?song|lyrical(?:\s*video)?|video\s*song)\b/i;

const TRIBUTE_REGEX = /\b(tribute|cover\s+by|covered\s+by|cover\s+version)\b/i;
const REMIX_REGEX = /\b(remix|mashup|bootleg)\b/i;
const LOFI_REGEX = /\b(lofi|lo-fi|slowed|reverb|8d\s*audio|sped\s*up|nightcore|daycore)\b/i;

function combineSignals(signalA?: AbortSignal, signalB?: AbortSignal): AbortSignal | undefined {
  if (!signalA) return signalB;
  if (!signalB) return signalA;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signalA, signalB]);
  }
  const controller = new AbortController();
  const cleanup = () => {
    signalA.removeEventListener('abort', onAbort);
    signalB.removeEventListener('abort', onAbort);
  };
  const onAbort = () => {
    cleanup();
    controller.abort();
  };
  if (signalA.aborted || signalB.aborted) {
    controller.abort();
    return controller.signal;
  }
  signalA.addEventListener('abort', onAbort, { once: true });
  signalB.addEventListener('abort', onAbort, { once: true });
  return controller.signal;
}

function raceWithAbort<T>(promise: Promise<T>, fallbackValue: T, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.resolve(fallbackValue);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => resolve(fallbackValue);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(signal.aborted ? fallbackValue : value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) resolve(fallbackValue);
        else reject(err);
      }
    );
  });
}

function deduplicateSuggestions(items: string[], currentQuery: string): string[] {
  const seen = new Set<string>();
  const normalizedQuery = currentQuery.trim().toLowerCase();
  const results: string[] = [];

  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim();
    const lower = clean.toLowerCase();
    if (!clean || lower === normalizedQuery || seen.has(lower)) continue;
    seen.add(lower);
    results.push(clean);
    if (results.length >= 7) break;
  }
  return results;
}

export function mapYouTubeItemToTrack(v: RawYouTubeTrackItem): Track {
  const rawTitle = decodeHtmlEntities(v.title || 'Unknown Title');
  const channelAuthor = decodeHtmlEntities(v.author || 'WaveCraft Artist')
    .replace(' - Topic', '')
    .replace(/\s*-\s*Official.*$/i, '')
    .trim();

  const isLabelChannel =
    /t-series|aditya|sony\s*music|zee\s*music|saregama|think\s*music|lahari|junglee|tips|yrf|mythri|hombale|vevo|speed\s*records|white\s*hill|sithara|geetha\s*arts|lyca|sun\s*pictures|pen\s*movies|times\s*music|svf|anand\s*audio|records|films|movies|music\s*company/i.test(
      channelAuthor
    );

  const rawPipes = rawTitle.split('|').map((s) => s.trim()).filter(Boolean);
  const pipeParts = rawPipes.filter((p) => !isJunkSegment(cleanSongTitlePart(p)));

  let title = '';
  let artist = '';
  let album = '';

  if (pipeParts.length >= 2) {
    title = cleanSongTitlePart(pipeParts[0]);

    const dashInTitle = title.split(/\s+[\-–—]\s+/);
    if (dashInTitle.length === 2) {
      if (isJunkSegment(dashInTitle[1])) {
        title = cleanSongTitlePart(dashInTitle[0]);
      } else if (isJunkSegment(dashInTitle[0])) {
        title = cleanSongTitlePart(dashInTitle[1]);
      }
    }

    if (isLabelChannel) {
      album = pipeParts[1].replace(/\s*[\-–—]\s*(?:movie|film|album)\b/i, '').trim();

      if (pipeParts.length >= 3) {
        const potentialArtists = pipeParts
          .slice(2)
          .map((p) => p.replace(/\s*[\(\[].*?[\)\]]/g, '').trim())
          .filter((p) => p && !STUDIO_LABEL_DISCARD_REGEX.test(p) && !isJunkSegment(p));

        if (potentialArtists.length > 0) {
          const composerIndex = potentialArtists.findIndex((p) => KNOWN_COMPOSERS_REGEX.test(p));
          if (composerIndex !== -1) {
            const composer = potentialArtists[composerIndex];
            const others = potentialArtists.filter((_, idx) => idx !== composerIndex);
            artist = others.length > 0 ? `${composer}, ${others[0]}` : composer;
          } else {
            artist = potentialArtists[potentialArtists.length - 1];
          }
        }
      }

      if (!artist) {
        artist =
          channelAuthor.replace(/\b(Music|Records|Films|Entertainment|South|India|Company|Media)\b/gi, '').trim() ||
          channelAuthor;
      }
    } else {
      if (
        pipeParts[1].toLowerCase().includes(channelAuthor.toLowerCase()) ||
        channelAuthor.toLowerCase().includes(pipeParts[1].toLowerCase())
      ) {
        artist = pipeParts[1];
      } else {
        album = pipeParts[1];
        artist = channelAuthor;
      }
    }
  } else {
    const cleaned = cleanYouTubeTitle(rawTitle);
    const dashParts = cleaned.split(/\s+[\-–—]\s+/);

    if (dashParts.length >= 2) {
      const part0 = dashParts[0].trim();
      const part1 = dashParts.slice(1).join(' - ').trim();

      if (isJunkSegment(part1)) {
        title = cleanSongTitlePart(part0);
        artist = channelAuthor;
      } else if (isJunkSegment(part0)) {
        title = cleanSongTitlePart(part1);
        artist = channelAuthor;
      } else if (isLabelChannel) {
        album = part0;
        title = cleanSongTitlePart(part1);
        artist =
          channelAuthor.replace(/\b(Music|Records|Films|Entertainment|South|India|Company|Media)\b/gi, '').trim() ||
          channelAuthor;
      } else {
        artist = part0;
        title = cleanSongTitlePart(part1);
      }
    } else {
      title = cleaned || rawTitle;
      artist = channelAuthor;
    }
  }

  if (isJunkSegment(title) || !title) {
    title = cleanSongTitlePart(rawPipes[0] || rawTitle) || rawTitle;
  }
  if (!artist || isJunkSegment(artist)) {
    artist = channelAuthor || 'YouTube Music';
  }

  const thumb = v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
  const thumbLarge = v.thumbnailLarge || `https://i.ytimg.com/vi/${v.videoId}/maxresdefault.jpg`;

  return {
    id: `yt_${v.videoId}`,
    title,
    artist,
    album: album || '',
    duration: Number(v.lengthSeconds) || Number(v.duration) || 210,
    thumbnail: thumb,
    thumbnailLarge: thumbLarge,
    thumbnailUrl: thumb,
    youtubeId: v.videoId,
    quality: 'Studio Stream'
  };
}

const MAX_SEARCH_CACHE_ENTRIES = 120;
const MAX_SUGGESTIONS_CACHE_ENTRIES = 150;

const searchCache = new Map<string, Track[]>();
const inFlightSearch = new Map<string, Promise<Track[]>>();
const suggestionsCache = new Map<string, string[]>();

const TRENDING_STORAGE_KEY = 'wavecraft_cached_trending_v1';

function getStoredTrending(): Track[] | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TRENDING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch {}
  return null;
}

let cachedTrending: Track[] | null = getStoredTrending();

function setBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

export function getCachedTrending(): Track[] | null {
  return cachedTrending;
}

export function getCachedSearch(query: string): Track[] | null {
  const cleanKey = query.trim().toLowerCase();
  const hit = searchCache.get(cleanKey);
  if (!hit) return null;
  searchCache.delete(cleanKey);
  searchCache.set(cleanKey, hit);
  return hit;
}

function normalizeForMatch(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\|.*$/, '')
    .replace(
      /^(?:full\s+video\s+song|full\s+video|video\s+song|lyrical|official|audio)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strict verification helper to resolve audio for on-the-fly tracks
 * (e.g. from albums or unlinked queue items) without picking the wrong song.
 */
export function findStrictTrackMatch(
  targetTitle: string,
  targetArtist: string,
  candidates: Track[],
  targetDuration = 0
): Track | null {
  if (!candidates || candidates.length === 0) return null;

  const normTargetTitle = normalizeForMatch(targetTitle);
  const normTargetArtist = normalizeForMatch(targetArtist);
  const targetTokens = normTargetTitle.split(/\s+/).filter((t) => t.length > 1);
  const artistTokens = normTargetArtist.split(/\s+/).filter((t) => t.length > 2);
  const BGM_INSTRUMENTAL_REGEX =
    /\b(instrumental|karaoke|bgm|background\s*(?:score|music)|theme\s*(?:music|song|track)?|no\s*vocals?|without\s*vocals?|piano|flute|guitar|violin|sax)\b/i;
  const JUNK_DISCARD_REGEX =
    /\b(karaoke|minus\s*one|backing\s*track|no\s*vocals?|without\s*vocals?|vocal\s*cut|off\s*vocal|sing\s*along|maa\s*paata\s*mee\s*nota|dance\s*performance|dance\s*cover|choreography|choreographed|duet\s*dance|college\s*dance|stage\s*performance|drama\s*company|reactions?|review|tutorial|lesson|ringtone|whatsapp\s*status|shorts|sound\s*effect|sfx|status\s*video|tiktok\s*audio)\b/i;
  const isTargetInstrumental =
    Boolean((targetTitle && BGM_INSTRUMENTAL_REGEX.test(targetTitle)) || (targetArtist && BGM_INSTRUMENTAL_REGEX.test(targetArtist)));
  const isTargetCover = /\b(cover|tribute|rendition)\b/i.test(targetTitle);

  let bestMatch: Track | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const candTitle = normalizeForMatch(cand.title);
    const candArtist = normalizeForMatch(cand.artist);
    const candCombined = `${candTitle} ${candArtist}`;
    const isCandInstrumental =
      Boolean(cand.isInstrumental || BGM_INSTRUMENTAL_REGEX.test(cand.title) || BGM_INSTRUMENTAL_REGEX.test(cand.artist));
    const isCandCover = /\b(cover|tribute|rendition)\b/i.test(cand.title);

    // Reject instrumental if target is vocal
    if (!isTargetInstrumental && isCandInstrumental) {
      continue;
    }

    // Reject karaoke, dance performance and junk if target is vocal
    if (!isTargetInstrumental && (JUNK_DISCARD_REGEX.test(cand.title) || JUNK_DISCARD_REGEX.test(cand.artist) || JUNK_DISCARD_REGEX.test(candCombined))) {
      continue;
    }

    // Heavy penalty for fan/amateur covers when looking for original song
    if (!isTargetCover && isCandCover) {
      continue;
    }

    let score = 0;

    // Exact title match
    if (candTitle === normTargetTitle) score += 600;
    else if (candTitle.startsWith(normTargetTitle) || normTargetTitle.startsWith(candTitle)) score += 350;
    else if (candTitle.includes(normTargetTitle) || normTargetTitle.includes(candTitle)) score += 200;

    // Token matching for title
    const matchedTokens = targetTokens.filter((tok) => candCombined.includes(tok));
    score += matchedTokens.length * 80;
    if (targetTokens.length > 0 && matchedTokens.length === targetTokens.length) score += 220;

    // Token matching for artist
    const matchedArtistTokens = artistTokens.filter((tok) => candCombined.includes(tok));
    score += matchedArtistTokens.length * 60;
    if (normTargetArtist && candCombined.includes(normTargetArtist)) score += 160;

    // Penalty if no title tokens match at all
    if (targetTokens.length > 0 && matchedTokens.length === 0) {
      score -= 600;
    }

    // Reject shorts / teasers (< 60s when original song is >= 90s)
    if (targetDuration >= 90 && cand.duration > 0 && cand.duration < 60) {
      continue;
    }
    if (cand.duration > 0 && cand.duration < 40) {
      continue;
    }

    // Duration match
    if (targetDuration > 0 && cand.duration > 0) {
      const diff = Math.abs(cand.duration - targetDuration);
      if (diff <= 5) score += 200;
      else if (diff <= 15) score += 120;
      else if (diff <= 35) score += 50;
      else if (diff > 90) score -= 600;
      else if (diff > 60) score -= 300;
    }

    if (cand.youtubeId) score += 50;

    if (score > bestScore) {
      bestScore = score;
      bestMatch = cand;
    }
  }

  return bestScore >= 200 ? bestMatch : null;
}

function rankTracksByRelevance(tracks: Track[], rawQuery: string): Track[] {
  if (!tracks || tracks.length <= 1) return tracks;
  const q = rawQuery.toLowerCase().trim();
  const qTokens = q.split(/\s+/).filter(Boolean);

  const wantsInstrumental = /\b(instrumental|karaoke|backing\s*track|piano|flute|guitar|bgm|violin|sax|soundtrack|score|theme)\b/i.test(q);
  const wantsCover = /\bcover\b/i.test(q);
  const wantsRemix = /\b(remix|mashup)\b/i.test(q);
  const wantsLofi = /\b(lofi|lo-fi|slowed|reverb|8d)\b/i.test(q);

  const getScore = (track: Track): number => {
    let score = 0;
    const title = (track.title || '').toLowerCase().trim();
    const artist = (track.artist || '').toLowerCase().trim();
    const combined = `${title} ${artist}`;
    const cleanTitle = title.replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim();

    // 1. Exact match on title
    if (cleanTitle === q) score += 1200;
    else if (title === q) score += 1000;
    // 2. Starts with query
    else if (cleanTitle.startsWith(q)) score += 600;
    else if (title.startsWith(q)) score += 500;
    // 3. Whole query contained in title
    else if (cleanTitle.includes(q)) score += 350;
    else if (title.includes(q)) score += 300;

    // 4. Exact artist match or starts with
    if (artist === q) score += 800;
    else if (artist.startsWith(q)) score += 400;
    else if (artist.includes(q)) score += 250;

    // 5. Query contains artist name
    if (q.includes(artist) && artist.length > 2) score += 300;

    // 6. Token matching: every token matched in title or artist
    let matchedCount = 0;
    for (let i = 0; i < qTokens.length; i++) {
      if (cleanTitle.includes(qTokens[i]) || artist.includes(qTokens[i])) {
        matchedCount++;
      }
    }
    score += matchedCount * 80;
    if (matchedCount === qTokens.length && qTokens.length > 0) score += 250;

    // 7. Sensible track duration (between 1.5 and 7 minutes)
    if (track.duration && track.duration >= 90 && track.duration <= 450) {
      score += 40;
    }

    // 8. Instrumental / non-vocal content filter
    if (!wantsInstrumental) {
      const isInst =
        Boolean(track.isInstrumental) ||
        INSTRUMENTAL_REGEX.test(title) ||
        BGM_REGEX.test(combined);

      if (isInst) {
        score -= 1500;
      }

      if (JUNK_DISCARD_REGEX.test(title) || JUNK_DISCARD_REGEX.test(artist) || JUNK_DISCARD_REGEX.test(combined)) {
        score -= 2500;
      }

      // Boost official releases, lyrical video and full songs
      if (OFFICIAL_SONG_REGEX.test(title)) {
        score += 350;
      }
    }
    if (!wantsCover) {
      if (TRIBUTE_REGEX.test(title)) {
        score -= 500;
      }
      if (/\bcover\b/i.test(title) && !/\bcover\s*art|discover|uncover/i.test(title)) {
        score -= 300;
      }
    }
    if (!wantsRemix) {
      if (REMIX_REGEX.test(title)) {
        score -= 250;
      }
    }
    if (!wantsLofi) {
      if (LOFI_REGEX.test(title)) {
        score -= 400;
      }
    }

    // 9. Hard penalty for ringtones, sound effects, ASMR, and junk
    if (JUNK_AUDIO_REGEX.test(combined)) {
      score -= 1200;
    }
    if (track.duration && track.duration < 60) {
      score -= 400;
    }
    if (track.duration && track.duration > 900) {
      score -= 200;
    }

    return score;
  };

  // Pre-calculate score once per track: O(N) scoring instead of O(N log N) during sort
  const scored = tracks.map((track) => ({ track, score: getScore(track) }));
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}

function deduplicateTracks(tracks: Track[]): Track[] {
  const seenIds = new Set<string>();
  const result: Track[] = [];

  for (const track of tracks) {
    const key = track.youtubeId || track.id;
    if (!key || seenIds.has(key)) continue;
    seenIds.add(key);
    result.push(track);
  }

  return result;
}

export async function searchTracks(
  query: string,
  pageOrSignal: number | AbortSignal = 1,
  signal?: AbortSignal
): Promise<Track[]> {
  const callerSignal = pageOrSignal instanceof AbortSignal ? pageOrSignal : signal;
  if (callerSignal?.aborted) return [];

  const trimmedQuery = query.trim();
  const cleanKey = trimmedQuery.toLowerCase();
  if (!cleanKey) return [];

  const cachedHit = getCachedSearch(cleanKey);
  if (cachedHit) {
    return cachedHit;
  }

  let sharedPromise = inFlightSearch.get(cleanKey);
  if (!sharedPromise) {
    sharedPromise = (async () => {
      try {
        // Never bind any single caller's AbortSignal into the shared in-flight request
        const endpoint = apiUrl(`/api/music?action=search&q=${encodeURIComponent(trimmedQuery)}`);
        let res = await fetch(endpoint, {
          signal: AbortSignal.timeout(7000)
        }).catch(() => null);

        // Retry with PROD_API_ORIGIN if relative /api endpoint failed or was unavailable (e.g. native APK / local dev)
        if (!res?.ok && !endpoint.startsWith('http')) {
          res = await fetch(`${PROD_API_ORIGIN}/api/music?action=search&q=${encodeURIComponent(trimmedQuery)}`, {
            signal: AbortSignal.timeout(7000)
          }).catch(() => null);
        }

        if (res?.ok) {
          const data = await res.json();
          const rawTracks: Track[] = data.tracks || data.youtube || [];
          const deduped = deduplicateTracks(rawTracks);
          const ranked = rankTracksByRelevance(deduped, trimmedQuery);

          if (ranked.length > 0) {
            setBoundedCache(searchCache, cleanKey, ranked, MAX_SEARCH_CACHE_ENTRIES);
            return ranked;
          }
        }
      } catch (err) {
        console.warn('/api/music search error:', err);
      }

      // Client-side fallback via Piped API when backend is unreachable or disabled
      try {
        for (const filter of ['music_songs', 'videos']) {
          const pipedRes = await fetch(
            `https://api.piped.private.coffee/search?q=${encodeURIComponent(trimmedQuery)}&filter=${filter}`,
            { signal: AbortSignal.timeout(6500) }
          ).catch(() => null);
          if (!pipedRes?.ok) continue;

          const pipedData = await pipedRes.json();
          const items: any[] = Array.isArray(pipedData?.items) ? pipedData.items : [];
          const mapped: Track[] = items
            .map((item) => {
              const idMatch = typeof item?.url === 'string' ? item.url.match(/[?&]v=([^&]+)/) : null;
              const id = idMatch?.[1];
              if (!id || !item?.title) return null;
              return {
                id,
                title: String(item.title),
                artist: String(item.uploaderName || 'Unknown Artist'),
                duration: typeof item.duration === 'number' && item.duration > 0 ? item.duration : 180,
                thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
              } as Track;
            })
            .filter((t): t is Track => Boolean(t));

          const deduped = deduplicateTracks(mapped);
          const ranked = rankTracksByRelevance(deduped, trimmedQuery);
          if (ranked.length > 0) {
            setBoundedCache(searchCache, cleanKey, ranked, MAX_SEARCH_CACHE_ENTRIES);
            return ranked;
          }
        }
      } catch (fallbackErr) {
        console.warn('Piped fallback search error:', fallbackErr);
      }

      return [];
    })();

    inFlightSearch.set(cleanKey, sharedPromise);
    sharedPromise.finally(() => {
      if (inFlightSearch.get(cleanKey) === sharedPromise) {
        inFlightSearch.delete(cleanKey);
      }
    });
  }

  return raceWithAbort(sharedPromise, [], callerSignal);
}

export interface SpotifyCategory {
  key: string;
  name: string;
  genre: string;
  icon: string;
}

export const SPOTIFY_TRENDING_CATEGORIES: SpotifyCategory[] = [
  { key: 'global', name: 'Today’s Top Hits', genre: 'Global Pop', icon: '🌍' },
  { key: 'top-50-global', name: 'Top 50 Global', genre: 'Global Charts', icon: '🔥' },
  { key: 'india', name: 'Top 50 India', genre: 'All-India Charts', icon: '🇮🇳' },
  { key: 'hindi', name: 'Hot Hits Hindi', genre: 'Bollywood & Hindi', icon: '✨' },
  { key: 'hiphop', name: 'RapCaviar', genre: 'Hip-Hop & Trap', icon: '🎤' },
  { key: 'pop', name: 'Pop Rising', genre: 'Viral & Pop', icon: '⚡' },
  { key: 'kpop', name: 'K-Pop ON!', genre: 'K-Pop', icon: '🇰🇷' },
  { key: 'latin', name: 'Viva Latino', genre: 'Latin & Reggaeton', icon: '💃' },
  { key: 'dance', name: 'mint (EDM)', genre: 'Dance & EDM', icon: '🎧' },
  { key: 'rock', name: 'Rock Classics', genre: 'Rock Anthems', icon: '🎸' },
  { key: 'indie', name: 'Ultimate Indie', genre: 'Indie & Alt', icon: '🌿' },
  { key: 'country', name: 'Hot Country', genre: 'Country Hits', icon: '🤠' },
  { key: 'usa', name: 'Top 50 USA', genre: 'USA Charts', icon: '🇺🇸' },
  { key: 'uk', name: 'Top 50 UK', genre: 'UK Charts', icon: '🇬🇧' },
  { key: 'mood', name: 'Mood Booster', genre: 'Feel Good', icon: '☀️' }
];

const trendingCategoryCache = new Map<string, Track[]>();
const inFlightTrending = new Map<string, Promise<Track[]>>();

export async function getTrending(category = 'global'): Promise<Track[]> {
  const cached = trendingCategoryCache.get(category);
  if (cached && cached.length > 0) {
    return cached;
  }

  const existingInFlight = inFlightTrending.get(category);
  if (existingInFlight) {
    return existingInFlight;
  }

  const requestPromise = (async () => {
    try {
      const endpoint = apiUrl(`/api/music?action=trending&category=${encodeURIComponent(category)}`);
      let res = await fetch(endpoint, { signal: AbortSignal.timeout(6500) }).catch(() => null);
      if (!res?.ok && !endpoint.startsWith('http')) {
        res = await fetch(`${PROD_API_ORIGIN}/api/music?action=trending&category=${encodeURIComponent(category)}`, {
          signal: AbortSignal.timeout(5500)
        }).catch(() => null);
      }
      if (res?.ok) {
        const data = await res.json();
        const rawTracks: Track[] = data.tracks || data.youtube || [];
        const isPreviewUrl = (url?: string) =>
          Boolean(
            url &&
              (url.includes('p.scdn.co') ||
                url.includes('preview') ||
                url.includes('itunes') ||
                url.includes('audio-ssl') ||
                url.includes('apple.com'))
          );
        const tracks: Track[] = rawTracks.map((t) => {
          const hasPreviewInAudioUrl = isPreviewUrl(t.audioUrl);
          const isShortDuration = Boolean(t.duration && t.duration < 60);
          return {
            ...t,
            audioUrl: hasPreviewInAudioUrl ? undefined : t.audioUrl,
            audioPreviewUrl: t.audioPreviewUrl || (hasPreviewInAudioUrl ? t.audioUrl : undefined),
            youtubeId: isShortDuration ? undefined : t.youtubeId,
            id: isShortDuration && t.id.startsWith('yt_') ? `sp_${t.id.replace('yt_', '')}` : t.id
          };
        });
        if (tracks.length > 0) {
          trendingCategoryCache.set(category, tracks);
          if (category === 'global') {
            cachedTrending = tracks;
            try {
              if (typeof localStorage !== 'undefined') {
                localStorage.setItem(TRENDING_STORAGE_KEY, JSON.stringify(tracks.slice(0, 30)));
              }
            } catch {}
          }
          return tracks;
        }
      }
    } catch (err) {
      console.warn('Trending fetch error, falling back to search:', err);
    }

    const categoryQueryMap: Record<string, string> = {
      global: 'top global hits 2025 songs',
      india: 'top 50 trending songs india bollywood punjabi',
      usa: 'top 50 songs usa billboard hot 100',
      hiphop: 'rapcaviar hip hop drill songs',
      dance: 'top edm dance club festival hits',
      kpop: 'top kpop songs bts blackpink newjeans',
      pop: 'todays top hits viral pop songs',
      rock: 'top rock alternative songs',
      latin: 'top latin reggaeton songs',
      chill: 'chill lofi acoustic instrumental beats',
      indie: 'ultimate indie alternative rock hits'
    };
    const fallbackQuery = categoryQueryMap[category] || `top trending ${category} songs`;
    const fallback = await searchTracks(fallbackQuery);
    if (fallback.length > 0) {
      trendingCategoryCache.set(category, fallback);
      if (category === 'global') {
        cachedTrending = fallback;
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(TRENDING_STORAGE_KEY, JSON.stringify(fallback.slice(0, 30)));
          }
        } catch {}
      }
    }
    return fallback;
  })();

  inFlightTrending.set(category, requestPromise);
  try {
    return await requestPromise;
  } finally {
    inFlightTrending.delete(category);
  }
}

export async function getVideoDetails(videoId: string): Promise<Track | null> {
  const results = await searchTracks(videoId);
  return results[0] || null;
}

export async function getRelatedVideos(videoId: string): Promise<Track[]> {
  return searchTracks(videoId);
}

export async function searchSuggestions(query: string, signal?: AbortSignal): Promise<string[]> {
  if (signal?.aborted) return [];
  const key = query.trim().toLowerCase();
  if (!key) return [];
  if (suggestionsCache.has(key)) {
    const hit = suggestionsCache.get(key)!;
    suggestionsCache.delete(key);
    suggestionsCache.set(key, hit);
    return hit;
  }

  const timeoutSignal = AbortSignal.timeout(3500);
  const combined = combineSignals(signal, timeoutSignal);

  try {
    const endpoint = apiUrl(`/api/music?action=suggestions&q=${encodeURIComponent(query.trim())}`);
    let res = await fetch(endpoint, { signal: combined }).catch(() => null);
    if (!res?.ok && !endpoint.startsWith('http') && !signal?.aborted) {
      const retryTimeout = AbortSignal.timeout(3000);
      res = await fetch(`${PROD_API_ORIGIN}/api/music?action=suggestions&q=${encodeURIComponent(query.trim())}`, {
        signal: combineSignals(signal, retryTimeout)
      }).catch(() => null);
    }
    if (signal?.aborted) return [];
    if (res?.ok) {
      const data = await res.json();
      if (signal?.aborted) return [];
      const sugs: string[] = data.suggestions || [];
      if (sugs.length > 0) {
        const unique = deduplicateSuggestions(sugs, key);
        if (unique.length > 0) {
          setBoundedCache(suggestionsCache, key, unique, MAX_SUGGESTIONS_CACHE_ENTRIES);
          return unique;
        }
      }
    }
  } catch {}

  if (signal?.aborted) return [];

  // Client-side direct suggest fallback when backend returned !res.ok, empty, or threw
  try {
    const fallbackSignal = combineSignals(signal, AbortSignal.timeout(2500));
    const fallbackRes = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(query.trim())}`,
      { signal: fallbackSignal }
    );
    if (fallbackRes.ok && !signal?.aborted) {
      const d = await fallbackRes.json();
      const sugs = Array.isArray(d?.[1]) ? (d[1] as string[]) : [];
      const unique = deduplicateSuggestions(sugs, key);
      if (unique.length > 0) {
        setBoundedCache(suggestionsCache, key, unique, MAX_SUGGESTIONS_CACHE_ENTRIES);
        return unique;
      }
    }
  } catch {}

  if (signal?.aborted) return [];

  try {
    const pipedSugSignal = combineSignals(signal, AbortSignal.timeout(2500));
    const pipedSugRes = await fetch(
      `https://api.piped.private.coffee/suggestions?query=${encodeURIComponent(query.trim())}`,
      { signal: pipedSugSignal }
    );
    if (pipedSugRes.ok && !signal?.aborted) {
      const d = await pipedSugRes.json();
      const sugs = Array.isArray(d) ? (d as string[]) : [];
      const unique = deduplicateSuggestions(sugs, key);
      if (unique.length > 0) {
        setBoundedCache(suggestionsCache, key, unique, MAX_SUGGESTIONS_CACHE_ENTRIES);
      }
      return unique;
    }
  } catch {}
  return [];
}
