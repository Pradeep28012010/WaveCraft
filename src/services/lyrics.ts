import type { LyricLine } from '../types';
import { apiUrl, PROD_API_ORIGIN } from './apiConfig';

export interface LyricsCandidate {
  id: string | number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  synced: boolean;
  lyrics: string;
  lines: LyricLine[];
  scriptType: 'Devanagari' | 'Latin' | 'Native';
  languageCode: string;
  languageLabel: string;
  durationDiff: number;
  source: string;
  score: number;
}

export interface LyricsResult {
  synced: boolean;
  lyrics: string;
  lines: LyricLine[];
  source: string;
  candidates?: LyricsCandidate[];
  activeCandidateId?: string | number;
}

const cache = new Map<string, LyricsResult | null>();
const MAX_LYRICS_CACHE = 150;

function setLyricsCache(key: string, val: LyricsResult | null): void {
  if (cache.size >= MAX_LYRICS_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, val);
}

export function getLyricsOffsetKey(artist: string, title: string): string {
  const cleanTitle = extractCleanSongTitle(title).toLowerCase();
  const cleanArtist = extractCleanArtist(artist, title).toLowerCase();
  return `wavecraft_lrc_offset_${cleanArtist}__${cleanTitle}`;
}

export function getSavedLyricsOffset(artist: string, title: string): number {
  try {
    const key = getLyricsOffsetKey(artist, title);
    const val = localStorage.getItem(key);
    if (val !== null) {
      const parsed = parseFloat(val);
      if (!isNaN(parsed) && isFinite(parsed)) return parsed;
    }
  } catch {}
  return 0;
}

export function saveLyricsOffset(artist: string, title: string, offset: number): void {
  try {
    const key = getLyricsOffsetKey(artist, title);
    if (Math.abs(offset) < 0.05) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, offset.toFixed(2));
    }
  } catch {}
}

export interface LanguageMeta {
  code: string;
  label: string;
  scriptType: 'Devanagari' | 'Latin' | 'Native';
}

export function detectLanguageMeta(text: string): LanguageMeta {
  if (!text) {
    return { code: 'latn', label: '🔤 Romanized', scriptType: 'Latin' };
  }
  // Telugu
  if (/[\u0C00-\u0C7F]/.test(text)) {
    return { code: 'te', label: '🎬 తెలుగు (Telugu)', scriptType: 'Native' };
  }
  // Tamil
  if (/[\u0B80-\u0BFF]/.test(text)) {
    return { code: 'ta', label: '🎭 தமிழ் (Tamil)', scriptType: 'Native' };
  }
  // Kannada
  if (/[\u0C80-\u0CFF]/.test(text)) {
    return { code: 'kn', label: '🎵 ಕನ್ನಡ (Kannada)', scriptType: 'Native' };
  }
  // Malayalam
  if (/[\u0D00-\u0D7F]/.test(text)) {
    return { code: 'ml', label: '🌴 മലയാളം (Malayalam)', scriptType: 'Native' };
  }
  // Punjabi / Gurmukhi
  if (/[\u0A00-\u0A7F]/.test(text)) {
    return { code: 'pa', label: '🌾 ਪੰਜਾਬੀ (Punjabi)', scriptType: 'Native' };
  }
  // Bengali / Assamese
  if (/[\u0980-\u09FF]/.test(text)) {
    return { code: 'bn', label: '🌸 বাংলা (Bengali)', scriptType: 'Native' };
  }
  // Gujarati
  if (/[\u0A80-\u0AFF]/.test(text)) {
    return { code: 'gu', label: '✨ ગુજરાતી (Gujarati)', scriptType: 'Native' };
  }
  // Devanagari (Hindi, Marathi, Nepali)
  if (/[\u0900-\u097F]/.test(text)) {
    return { code: 'hi', label: '🇮🇳 हिन्दी (Hindi)', scriptType: 'Devanagari' };
  }
  // Japanese (Hiragana / Katakana)
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(text)) {
    return { code: 'ja', label: '🇯🇵 日本語 (Japanese)', scriptType: 'Native' };
  }
  // Korean (Hangul)
  if (/[\uAC00-\uD7AF]/.test(text)) {
    return { code: 'ko', label: '🇰🇷 한국어 (Korean)', scriptType: 'Native' };
  }
  // Chinese (Hanzi)
  if (/[\u4E00-\u9FFF]/.test(text)) {
    return { code: 'zh', label: '🇨🇳 中文 (Chinese)', scriptType: 'Native' };
  }
  // Cyrillic (Russian, etc.)
  if (/[\u0400-\u04FF]/.test(text)) {
    return { code: 'ru', label: '🇷🇺 Русский (Russian)', scriptType: 'Native' };
  }
  // Arabic / Urdu / Persian
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(text)) {
    return { code: 'ar', label: '🌙 اردو / Arabic', scriptType: 'Native' };
  }
  // Default Latin / Romanized
  return { code: 'latn', label: '🔤 Romanized', scriptType: 'Latin' };
}

export function detectScriptType(text: string): 'Devanagari' | 'Latin' | 'Native' {
  return detectLanguageMeta(text).scriptType;
}

export function parseLyrics(rawLyrics: string, totalDuration = 210): LyricLine[] {
  if (!rawLyrics) return [];

  const rawLines = rawLyrics.split('\n');
  const result: LyricLine[] = [];
  let hasTimestamps = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^\[[a-zA-Z_]{1,16}:.*\]$/.test(trimmed)) continue;

    const timestampMatches = [...trimmed.matchAll(/\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]/g)];
    if (timestampMatches.length > 0) {
      hasTimestamps = true;
      const text = trimmed.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
      if (text) {
        for (const m of timestampMatches) {
          const minutes = parseInt(m[1], 10);
          const seconds = parseFloat(m[2]);
          result.push({
            time: minutes * 60 + seconds,
            text
          });
        }
      }
    } else {
      result.push({
        time: -1,
        text: trimmed
      });
    }
  }

  // Sort timestamps in strictly chronological order so playback sequence never jumps or loops
  if (hasTimestamps) {
    result.sort((a, b) => a.time - b.time);
    return result;
  }

  // If plain lyrics without timestamps, distribute estimated times across song duration
  if (!hasTimestamps && result.length > 0) {
    const step = Math.max(3, (totalDuration * 0.88) / result.length);
    return result.map((item, idx) => ({
      time: idx * step,
      text: item.text
    }));
  }

  return result;
}

export interface WordTiming {
  word: string;
  startRatio: number;
  endRatio: number;
  startTime: number;
  endTime: number;
}

/**
 * Computes word boundaries and timing segments for a line
 */
export function computeWordTimings(
  text: string,
  lineStartTime: number,
  lineEndTime: number
): WordTiming[] {
  if (!text) return [];
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];

  const duration = Math.max(1.2, lineEndTime - lineStartTime);

  // Compute proportional weights based on word length
  const weights = rawWords.map((w) => Math.max(2, w.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let accumulated = 0;
  return rawWords.map((word, idx) => {
    const w = weights[idx];
    const startRatio = accumulated / totalWeight;
    accumulated += w;
    const endRatio = accumulated / totalWeight;

    return {
      word,
      startRatio,
      endRatio,
      startTime: lineStartTime + startRatio * duration,
      endTime: lineStartTime + endRatio * duration
    };
  });
}

/**
 * Robust title cleaner that handles YouTube / iTunes titles, removes video junk,
 * and extracts the true song title without clobbering "Artist - Title" formats.
 */
export function extractCleanSongTitle(rawTitle: string): string {
  let t = (rawTitle || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&amp;/g, ' ')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ');

  const pipeParts = t
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  if (pipeParts.length > 0) {
    t =
      /^(full\s+video|lyrical|video\s+song|official|4k|8k|audio)/i.test(pipeParts[0]) &&
      pipeParts[0].length < 18 &&
      pipeParts[1]
        ? pipeParts[1]
        : pipeParts[0];
  }

  t = t
    .replace(
      /^(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video|lyrical\s+song|lyrical|full\s+song|official\s+music\s+video|official\s+video|official\s+audio|4k\s+video|8k\s+video|audio\s+song|audio)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(
      /\s+(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video|lyrical\s+song|lyrical|full\s+song|full\s+audio|8k\s+video|4k\s+video|hd\s+video|official\s+video|official\s+audio|video)\b.*$/i,
      ''
    )
    .replace(/\s*[-–—]\s*(?:from|feat|ft|telugu|hindi|tamil|malayalam|kannada)\b.*$/i, '')
    .replace(/feat\..*/gi, '')
    .replace(/ft\..*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Handle "Artist - Song Title" or "Song Title - Video Format"
  if (t.includes(' - ') || t.includes(' – ') || t.includes(' — ')) {
    const dashParts = t.split(/\s*[-–—]\s*/).map((s) => s.trim()).filter(Boolean);
    if (dashParts.length >= 2) {
      if (/(?:full\s+video|video\s+song|official|lyrical|audio|4k|8k|hd|movie|film)/i.test(dashParts[1])) {
        t = dashParts[0];
      } else if (/(?:full\s+video|video\s+song|official|lyrical|audio|4k|8k|hd)/i.test(dashParts[0])) {
        t = dashParts[1];
      } else {
        // Standard "Artist - Title" format: The right side is the song title!
        t = dashParts.slice(1).join(' - ');
      }
    }
  }

  return t || rawTitle.trim();
}

/**
 * Clean artist name, discarding record company channel labels (T-Series, Sony, Aditya, etc.)
 * and extracting the real artist from rawTitle if necessary.
 */
export function extractCleanArtist(rawArtist: string, rawTitle = ''): string {
  let first = (rawArtist || '')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .split(',')[0]
    .split('&')[0]
    .split(/feat\.|ft\./i)[0]
    .replace(/ - Topic$/i, '')
    .trim();

  const isLabel = /t-series|aditya|sony\s*music|zee\s*music|saregama|think\s*music|lahari|junglee|tips|yrf|mythri|hombale|vevo|wavecraft|unknown|official|channel|records|films|movies/i.test(
    first
  );

  // If the artist string is empty or a generic record label channel, try extracting artist from "Artist - Song" in rawTitle
  if ((!first || isLabel) && rawTitle) {
    const dashParts = rawTitle
      .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
      .split(/\s*[-–—]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      dashParts.length >= 2 &&
      !/(?:full\s+video|video\s+song|official|lyrical|audio|4k|8k|hd)/i.test(dashParts[0])
    ) {
      return dashParts[0];
    }
  }

  if (isLabel) {
    return '';
  }
  return first;
}

function normalizeForMatch(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/\s*[\(\[](?:feat\.?|ft\.?|from\s+.*?|official.*?|lyrics?|audio|video)[\)\]]\s*/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeTitleScore(queryTitle: string, candidateTitle: string): number {
  const normQ = normalizeForMatch(queryTitle);
  const normC = normalizeForMatch(candidateTitle);
  if (!normQ || !normC) return 0;
  if (normQ === normC) return 1.0;
  if (normC.startsWith(normQ) || normQ.startsWith(normC)) return 0.88;

  const qTokens = normQ.split(' ').filter((t) => t.length > 1);
  const cTokens = new Set(normC.split(' ').filter((t) => t.length > 1));
  if (qTokens.length === 0) {
    return normC.includes(normQ) || normQ.includes(normC) ? 0.8 : 0;
  }
  const matched = qTokens.filter((t) => cTokens.has(t));
  if (matched.length === qTokens.length) return 0.82;
  if (matched.length / qTokens.length >= 0.7) return 0.65;
  return 0;
}

function computeArtistScore(queryArtist: string, candidateArtist: string): number {
  const normQ = normalizeForMatch(queryArtist);
  const normC = normalizeForMatch(candidateArtist);
  if (!normQ) return 0.5;
  if (!normC) return 0;
  if (normC === normQ) return 1.0;

  const qArtists = queryArtist
    .split(/[,&/]|feat\.?|ft\.?/i)
    .map((a) => normalizeForMatch(a))
    .filter(Boolean);

  for (const qa of qArtists) {
    if (normC === qa || normC.includes(qa) || qa.includes(normC)) {
      return 0.92;
    }
  }

  const qTokens = normQ.split(' ').filter((t) => t.length > 2);
  const cTokens = new Set(normC.split(' ').filter((t) => t.length > 2));
  const matched = qTokens.filter((t) => cTokens.has(t));
  if (qTokens.length > 0 && matched.length >= Math.min(2, qTokens.length)) {
    return 0.8;
  }
  return 0;
}

export async function getLyricsData(
  artist: string,
  title: string,
  duration = 210
): Promise<LyricsResult | null> {
  const cleanTitle = extractCleanSongTitle(title);
  const cleanArtist = extractCleanArtist(artist, title);
  const durationBucket = Math.round((duration || 210) / 15) * 15;
  const cacheKey = `v5__${cleanArtist.toLowerCase()}__${cleanTitle.toLowerCase()}__${durationBucket}`;

  if (cache.has(cacheKey)) {
    const cached = cache.get(cacheKey);
    if (cached) return cached;
  }

  // 1. Primary: Query WaveCraft multi-tier server-side resolver
  // (Runs with verified User-Agent, zero browser CORS/rate-limits, LRCLIB + lyrics.ovh)
  const endpointSet = new Set<string>();
  const addEndpoint = (ep: string) => {
    if (ep && !endpointSet.has(ep)) {
      endpointSet.add(ep);
    }
  };

  addEndpoint(apiUrl(`/api/music?action=lyrics&title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&duration=${Math.round(duration)}`));
  addEndpoint(`${PROD_API_ORIGIN}/api/music?action=lyrics&title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&duration=${Math.round(duration)}`);

  if (!cleanArtist) {
    addEndpoint(apiUrl(`/api/music?action=lyrics&title=${encodeURIComponent(cleanTitle)}&duration=${Math.round(duration)}`));
    addEndpoint(`${PROD_API_ORIGIN}/api/music?action=lyrics&title=${encodeURIComponent(cleanTitle)}&duration=${Math.round(duration)}`);
  }

  const queryEndpoints = Array.from(endpointSet);

  for (const endpoint of queryEndpoints) {
    try {
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        if (data?.lyrics && typeof data.lyrics === 'string' && data.lyrics.trim().length > 20) {
          const parsedLines = parseLyrics(data.lyrics, duration);
          if (parsedLines.length > 0) {
            const langMeta = detectLanguageMeta(data.lyrics);
            const candidate: LyricsCandidate = {
              id: 'server-lyrics',
              trackName: cleanTitle,
              artistName: cleanArtist || artist,
              duration,
              synced: Boolean(data.synced),
              lyrics: data.lyrics,
              lines: parsedLines,
              scriptType: langMeta.scriptType,
              languageCode: langMeta.code,
              languageLabel: langMeta.label,
              durationDiff: 0,
              source: data.source || (data.synced ? 'WaveSync • Time-Synced' : 'Studio Lyrics'),
              score: data.synced ? 1000 : 500
            };

            const result: LyricsResult = {
              synced: Boolean(data.synced),
              lyrics: data.lyrics,
              lines: parsedLines,
              source: data.source || (data.synced ? 'WaveSync • Time-Synced' : 'Studio Lyrics'),
              candidates: [candidate],
              activeCandidateId: candidate.id
            };
            setLyricsCache(cacheKey, result);
            return result;
          }
        }
      }
    } catch {}
  }

  // 2. Direct browser query to LRCLIB (/api/get exact match + /api/search with strict scoring)
  const allCandidates: LyricsCandidate[] = [];
  const targetLower = cleanTitle.toLowerCase();

  const pushScoredCandidate = (item: any, isExactGet = false) => {
    const raw = item?.syncedLyrics || item?.plainLyrics;
    if (!raw || typeof raw !== 'string') return;
    if (allCandidates.some((c) => String(c.id) === String(item.id))) return;

    const titleScore = computeTitleScore(cleanTitle, item.trackName || '');
    if (titleScore === 0) return;

    const itemDur = item.duration ? Number(item.duration) : 0;
    const durDiff = itemDur > 0 && duration > 0 ? Math.abs(itemDur - duration) : 0;
    if (itemDur > 0 && duration > 30 && durDiff > 45) return;

    const artistScore = computeArtistScore(cleanArtist || artist, item.artistName || '');
    const hasKnownArtist = Boolean(normalizeForMatch(cleanArtist));
    if (hasKnownArtist && artistScore === 0) {
      // Allow only when title is exact and duration matches within 3s (e.g. YouTube channel != singer)
      if (!(titleScore === 1.0 && itemDur > 0 && duration > 30 && durDiff <= 3)) {
        return;
      }
    }

    const isSynced = Boolean(item.syncedLyrics);
    const tName = (item.trackName || '').toLowerCase();
    let durationBonus = 0;
    if (itemDur > 0 && duration > 30) {
      if (durDiff <= 5) durationBonus = 200;
      else if (durDiff <= 15) durationBonus = 100;
    }

    const remixPenalty =
      /remix|mashup|sped up|slowed|lofi|acoustic|live|cover/i.test(tName) &&
      !/remix|mashup|sped|slowed|lofi|acoustic|live|cover/i.test(targetLower)
        ? 260
        : 0;

    const score = Math.round(
      titleScore * 600 +
        artistScore * 400 +
        durationBonus +
        (isSynced ? 140 : 0) +
        (isExactGet ? 220 : 0) -
        remixPenalty
    );

    const parsedLines = parseLyrics(raw, duration);
    const langMeta = detectLanguageMeta(raw);

    allCandidates.push({
      id: item.id ?? `lrclib-${allCandidates.length}`,
      trackName: item.trackName || cleanTitle,
      artistName: item.artistName || cleanArtist,
      albumName: item.albumName,
      duration: itemDur,
      synced: isSynced,
      lyrics: raw,
      lines: parsedLines,
      scriptType: langMeta.scriptType,
      languageCode: langMeta.code,
      languageLabel: langMeta.label,
      durationDiff: durDiff,
      source: isSynced ? 'WaveSync • Time-Synced' : 'WaveSync Lyrics',
      score
    });
  };

  // 2a. Try LRCLIB exact match (/api/get) first when artist + title are known
  if (cleanTitle && cleanArtist) {
    try {
      const getParams = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist
      });
      if (duration && duration > 30) {
        getParams.set('duration', Math.round(duration).toString());
      }
      const rGet = await fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
        signal: AbortSignal.timeout(3000)
      });
      if (rGet.ok) {
        const item = await rGet.json();
        pushScoredCandidate(item, true);
      }
    } catch {}
  }

  // 2b. Query LRCLIB targeted search + fuzzy search in parallel
  const searchUrls: string[] = [];
  if (cleanTitle && cleanArtist) {
    searchUrls.push(
      `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`,
      `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`
    );
  }
  if (cleanTitle) {
    searchUrls.push(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`);
  }

  const searchResults = await Promise.allSettled(
    searchUrls.map(async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (!r.ok) return [];
      const list = await r.json();
      return Array.isArray(list) ? list : [];
    })
  );

  for (const res of searchResults) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        pushScoredCandidate(item, false);
      }
    }
  }

  if (allCandidates.length > 0) {
    allCandidates.sort((a, b) => b.score - a.score);

    const languageMap = new Map<string, LyricsCandidate>();
    for (const cand of allCandidates) {
      const existing = languageMap.get(cand.languageCode);
      if (!existing || cand.score > existing.score) {
        languageMap.set(cand.languageCode, cand);
      }
    }

    const deduplicated = Array.from(languageMap.values()).sort((a, b) => b.score - a.score);
    const best = deduplicated[0] || allCandidates[0];

    const parsed: LyricsResult = {
      synced: best.synced,
      lyrics: best.lyrics,
      lines: best.lines,
      source: best.source,
      candidates: deduplicated,
      activeCandidateId: best.id
    };
    setLyricsCache(cacheKey, parsed);
    return parsed;
  }

  // 3. Final fallback: plain lyrics from lyrics.ovh
  if (cleanArtist && cleanTitle) {
    try {
      const ovhRes = await fetch(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (ovhRes.ok) {
        const ovhData = await ovhRes.json();
        if (ovhData?.lyrics && typeof ovhData.lyrics === 'string' && ovhData.lyrics.trim().length > 40) {
          const raw = ovhData.lyrics.trim();
          const parsedLines = parseLyrics(raw, duration);
          const langMeta = detectLanguageMeta(raw);
          const candidate: LyricsCandidate = {
            id: `ovh-${cleanTitle}`,
            trackName: cleanTitle,
            artistName: cleanArtist,
            duration,
            synced: false,
            lyrics: raw,
            lines: parsedLines,
            scriptType: langMeta.scriptType,
            languageCode: langMeta.code,
            languageLabel: langMeta.label,
            durationDiff: 0,
            source: 'Studio Lyrics',
            score: 500
          };
          const parsed: LyricsResult = {
            synced: false,
            lyrics: raw,
            lines: parsedLines,
            source: 'Studio Lyrics',
            candidates: [candidate],
            activeCandidateId: candidate.id
          };
          setLyricsCache(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {}
  }

  return null;
}

export async function getLyrics(artist: string, title: string): Promise<string | null> {
  const res = await getLyricsData(artist, title);
  return res?.lyrics || null;
}
