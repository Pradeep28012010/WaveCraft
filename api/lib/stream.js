/**
 * Audio Stream Resolution Engine.
 * Handles high-fidelity 320kbps JioSaavn CDN audio stream decryption,
 * Apple Music preview fallbacks, and YouTube adaptive audio stream extraction.
 */

import { fetchWithTimeout } from './cache.js';

// -------------------------------------------------------------
// Direct 320kbps Audio Stream Resolution via Saavn CDN (DES)
// -------------------------------------------------------------
const DES_PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
const DES_PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const DES_IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const DES_FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const DES_E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const DES_P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const DES_S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
const DES_SHIFTS = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];

function desPermute(bits, table) { return table.map((i) => bits[i - 1]); }
function desBytesToBits(bytes) {
  const bits = [];
  for (const b of bytes) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  return bits;
}
function desBitsToBytes(bits) {
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    bytes.push(b);
  }
  return bytes;
}

const desKeyBits = desPermute(desBytesToBits([...'38346591'].map((c) => c.charCodeAt(0))), DES_PC1);
let desC = desKeyBits.slice(0, 28);
let desD = desKeyBits.slice(28);
const desSubKeys = DES_SHIFTS.map((s) => {
  desC = desC.slice(s).concat(desC.slice(0, s));
  desD = desD.slice(s).concat(desD.slice(0, s));
  return desPermute(desC.concat(desD), DES_PC2);
}).reverse();

export function decryptSaavnMediaUrl(enc) {
  if (!enc) return undefined;
  try {
    const raw = Buffer.from(enc, 'base64');
    const out = [];
    for (let off = 0; off < raw.length; off += 8) {
      const block = desPermute(desBytesToBits(raw.slice(off, off + 8)), DES_IP);
      let L = block.slice(0, 32);
      let R = block.slice(32);
      for (let round = 0; round < 16; round++) {
        const exp = desPermute(R, DES_E).map((b, idx) => b ^ desSubKeys[round][idx]);
        const sOut = [];
        for (let sb = 0; sb < 8; sb++) {
          const chunk = exp.slice(sb * 6, sb * 6 + 6);
          const row = (chunk[0] << 1) | chunk[5];
          const col = (chunk[1] << 3) | (chunk[2] << 2) | (chunk[3] << 1) | chunk[4];
          const val = DES_S[sb][row * 16 + col];
          sOut.push((val >> 3) & 1, (val >> 2) & 1, (val >> 1) & 1, val & 1);
        }
        const f = desPermute(sOut, DES_P);
        const nextR = L.map((b, idx) => b ^ f[idx]);
        L = R;
        R = nextR;
      }
      out.push(...desBitsToBytes(desPermute(R.concat(L), DES_FP)));
    }
    const pad = out[out.length - 1];
    const clean = pad >= 1 && pad <= 8 ? out.slice(0, out.length - pad) : out;
    const url = String.fromCharCode(...clean)
      .replace('_96.mp4', '_320.mp4')
      .replace('_160.mp4', '_320.mp4')
      .replace('http://', 'https://')
      .replace('web.saavncdn.com', 'aac.saavncdn.com')
      .replace('preview.saavncdn.com', 'aac.saavncdn.com');
    return url.startsWith('https://') ? url : undefined;
  } catch {
    return undefined;
  }
}

const LABEL_CHANNEL_REGEX =
  /(?:t-series|aditya|sony|zee|saregama|think|lahari|junglee|tips|yrf|mythri|hombale|vevo|speed|white\s*hill|records|films|movies|music|media|studios|entertainment|international|audio|series|channel|official|ap\s*international)/i;

const LANG_TAG_REGEX =
  /\b(telugu|tamil|hindi|malayalam|kannada|punjabi|bengali|marathi|gujarati|bhojpuri|odia|assamese|english|korean|japanese|spanish)\b/i;

function extractLanguageTag(...parts) {
  for (const p of parts) {
    if (!p) continue;
    const m = String(p).match(LANG_TAG_REGEX);
    if (m && m[1]) return m[1].toLowerCase();
  }
  return null;
}

export function isStrictSaavnMatch(
  targetTitle,
  targetArtist,
  candTitle,
  candSubtitle,
  rawTargetTitle
) {
  if (!candTitle || (!targetTitle && !rawTargetTitle)) return false;

  const BGM_REGEX =
    /\b(instrumental|karaoke|minus\s*one|backing\s*track|bgm)\b/i;

  const decodeHtml = (s) =>
    (s || '')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

  const normTarget = decodeHtml(targetTitle).toLowerCase().trim();
  const rawTarget = decodeHtml(rawTargetTitle || targetTitle).toLowerCase().trim();
  const normCand = decodeHtml(candTitle).toLowerCase().trim();
  const candSub = decodeHtml(candSubtitle || '').toLowerCase().trim();
  const candFull = `${normCand} ${candSub}`.trim();

  // If user searched for a vocal track, reject candidate if candidate title/subtitle is instrumental / BGM / karaoke
  const isTargetInst = BGM_REGEX.test(normTarget) || BGM_REGEX.test(rawTarget);
  const isCandInst = BGM_REGEX.test(candFull);
  if (!isTargetInst && isCandInst) {
    return false;
  }

  // Reject explicit language mismatch (e.g. target is Telugu, candidate is Hindi/Tamil)
  const targetLang = extractLanguageTag(rawTarget, normTarget, targetArtist);
  const candLang = extractLanguageTag(candFull);
  if (targetLang && candLang && targetLang !== candLang) {
    return false;
  }

  const normArtistRaw = decodeHtml(targetArtist || '').toLowerCase().trim();
  const isGenericArtist =
    !normArtistRaw ||
    /^(wavecraft|youtube\s*music|youtube|various\s*artists|unknown\s*artist|official\s*audio|top\s*hits|music|artist)$/i.test(
      normArtistRaw
    ) ||
    LABEL_CHANNEL_REGEX.test(normArtistRaw);

  if (!isGenericArtist && normArtistRaw.length > 1) {
    const cleanTargetArtist = normArtistRaw
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanCandMeta = `${candSub} ${normCand}`
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const artistTokens = cleanTargetArtist.split(/\s+/).filter((t) => t.length > 2);
    const fallbackArtistTokens =
      artistTokens.length > 0 ? artistTokens : cleanTargetArtist.split(/\s+/).filter((t) => t.length > 1);
    if (fallbackArtistTokens.length > 0) {
      const candMetaWords = cleanCandMeta.split(/\s+/).filter(Boolean);
      const hasArtistMatch = fallbackArtistTokens.some(
        (tok) =>
          cleanCandMeta.includes(tok) ||
          candMetaWords.some((cw) => cw.length > 2 && cw === tok)
      );
      if (!hasArtistMatch) {
        return false;
      }
    }
  }

  const cleanTarget = normTarget
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanCand = normCand
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const normVowels = (s) =>
    (s || '').replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u').replace(/ii+/g, 'i');

  // Swapped Artist/Title check (e.g. YouTube "Song - Artist" parsed as title=Artist, artist=Song)
  const cleanTargetArtistNoTags = normArtistRaw
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s*[\(\[][^\)\]]*$/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    cleanTargetArtistNoTags &&
    cleanTarget &&
    cleanCand &&
    (cleanTargetArtistNoTags === cleanCand ||
      normVowels(cleanTargetArtistNoTags) === normVowels(cleanCand) ||
      ((cleanCand.startsWith(cleanTargetArtistNoTags) || cleanTargetArtistNoTags.startsWith(cleanCand)) &&
        Math.abs(cleanCand.length - cleanTargetArtistNoTags.length) <= 10))
  ) {
    const cleanCandSubOnly = candSub.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const titleTokens = cleanTarget.split(/\s+/).filter((t) => t.length > 2);
    if (titleTokens.some((tok) => cleanCandSubOnly.includes(tok))) {
      return true;
    }
  }

  const cleanRawTarget = rawTarget
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Dash/Pipe parts from raw title & target
  const dashParts = (rawTargetTitle || targetTitle)
    .split(/\s*[-–—|]\s*/)
    .map((s) => decodeHtml(s).trim())
    .filter(Boolean)
    .map((s) =>
      s
        .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.length > 1);

  // 1. Exact or vowel-normalized title match against target, rawTarget, or any dash/pipe part
  const targetCandidates = [cleanTarget, cleanRawTarget, ...dashParts];
  for (const t of targetCandidates) {
    if (!t) continue;
    if (t === cleanCand || normVowels(t) === normVowels(cleanCand)) {
      return true;
    }
    if ((cleanCand.startsWith(t) || t.startsWith(cleanCand)) && Math.abs(cleanCand.length - t.length) <= 12) {
      return true;
    }
  }

  // 2. Bidirectional Dash Check (e.g. "Artist - Song" vs candTitle "Song" and candSub "Artist")
  for (const part of dashParts) {
    if (part === cleanCand || normVowels(part) === normVowels(cleanCand)) {
      return true;
    }
    if (cleanCand.startsWith(part) && Math.abs(cleanCand.length - part.length) <= 8) {
      return true;
    }
  }

  // 3. Candidate token coverage in raw target (prevents penalizing clean short titles against 15-word YouTube titles)
  const candTokens = cleanCand.split(/\s+/).filter((t) => t.length > 1);
  const rawTargetTokens = cleanRawTarget.split(/\s+/).filter((t) => t.length > 1);
  if (candTokens.length > 0 && rawTargetTokens.length > 0) {
    const candMatchedInTarget = candTokens.filter(
      (ct) => rawTargetTokens.includes(ct) || rawTargetTokens.some((rt) => normVowels(rt) === normVowels(ct))
    );
    const candCoverage = candMatchedInTarget.length / candTokens.length;
    if (candCoverage >= 0.7) {
      return true;
    }
    if (candTokens.length === 1 && candCoverage === 1) {
      if (candSub) {
        const subTokens = candSub.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length > 2);
        const subMatches = subTokens.some((st) => cleanRawTarget.includes(st));
        if (subMatches || (rawTargetTokens.length <= 2 && candTokens[0].length >= 5)) {
          return true;
        }
      } else if (rawTargetTokens.length <= 2) {
        return true;
      }
    }
  }

  // 4. Token ratio fallback across cleaned query
  const targetTokens = cleanTarget.split(/\s+/).filter((t) => t.length > 1);
  if (targetTokens.length > 0) {
    const matchedCandTokens = targetTokens.filter((t) => candTokens.includes(t));
    const ratioCand = matchedCandTokens.length / targetTokens.length;
    if (ratioCand >= 0.5) return true;
  }

  return false;
}

export function cleanTrackQuery(title, artist) {
  const raw = (title || '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();

  const pipeParts = raw.split('|').map((s) => s.trim()).filter(Boolean);
  const movieContext = pipeParts.length >= 2 ? pipeParts[1].replace(/[-–—].*$/, '').trim() : undefined;

  let cleanTitle = raw
    .replace(/\s*[\(\[][^)\]]*?(?:4k|8k|hd|ultra\s*hd|video|audio|visualizer|remaster|lyrics|soundtrack|teaser|promo|trailer|edition|feat|ft\.|with|prod|bonus|anniversary|from)[^)\]]*?[\)\]]/gi, ' ')
    .replace(/\s+(?:full\s+video\s+song|full\s+video|video\s+song|lyrical\s+video|lyrical\s+song|lyrical|full\s+song|full\s+audio|8k\s+video|4k\s+video|hd\s+video|official\s+video|official\s+audio|second\s+single|first\s+single|promo\s+song|video)\b.*$/i, '')
    .replace(/\|\s*.*$/g, '')
    .replace(/[-–—]\s*(?:video|lyric|audio|full|song|original\s*(?:motion\s*picture\s*)?soundtrack|expanded\s*edition|deluxe\s*edition).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  let cleanArtist = (artist || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(?:vevo|records|entertainment|music|official|channel|series|films)\b.*$/i, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const dashParts = cleanTitle.split(/\s*[-–—]\s*/).map((s) => s.trim()).filter(Boolean);
  let songName = cleanTitle;
  let detectedArtist = cleanArtist;
  if (dashParts.length >= 2) {
    const part0 = dashParts[0];
    const part1 = dashParts[1];
    const cleanArtLow = (cleanArtist || '').toLowerCase();
    if (cleanArtLow && (part1.toLowerCase().includes(cleanArtLow) || cleanArtLow.includes(part1.toLowerCase()))) {
      songName = part0;
      detectedArtist = part1;
    } else if (cleanArtLow && (part0.toLowerCase().includes(cleanArtLow) || cleanArtLow.includes(part0.toLowerCase()))) {
      songName = part1;
      detectedArtist = part0;
    } else if (LABEL_CHANNEL_REGEX.test(part0)) {
      songName = part1;
      detectedArtist = part0;
    } else {
      songName = part0;
      detectedArtist = part1;
    }
  }

  // Strip artist name if repeated inside title (e.g. "Top Lugai (Official) Pardeep Boora" -> "Top Lugai")
  if (cleanArtist && cleanArtist.length > 2) {
    const escapedArtist = cleanArtist.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const artistRegexEnd = new RegExp(`\\s*[-–—:]?\\s*${escapedArtist}\\s*$`, 'i');
    const artistRegexStart = new RegExp(`^\\s*${escapedArtist}\\s*[-–—:]?\\s*`, 'i');
    if (artistRegexEnd.test(songName)) {
      songName = songName.replace(artistRegexEnd, '').trim();
    } else if (artistRegexStart.test(songName)) {
      songName = songName.replace(artistRegexStart, '').trim();
    }
  }

  // Strip parenthetical featured artists / edit tags (including unclosed trailing brackets)
  const cleanSongCore = songName
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s*[\(\[][^\)\]]*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanArtistCore = (detectedArtist || cleanArtist || '')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s*[\(\[][^\)\]]*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const targetLang = extractLanguageTag(title, artist);
  const querySet = new Set();
  if (targetLang && cleanSongCore) {
    querySet.add(`${cleanSongCore} ${targetLang} ${cleanArtistCore}`.trim());
  }
  if (cleanArtistCore && cleanSongCore && !LABEL_CHANNEL_REGEX.test(cleanArtistCore)) {
    querySet.add(`${cleanSongCore} ${cleanArtistCore}`.trim());
    querySet.add(`${cleanArtistCore} ${cleanSongCore}`.trim());
  }
  if (detectedArtist && songName && !LABEL_CHANNEL_REGEX.test(detectedArtist)) {
    querySet.add(`${songName} ${detectedArtist}`.trim());
    if (cleanSongCore && cleanSongCore !== songName) {
      querySet.add(`${cleanSongCore} ${detectedArtist}`.trim());
    }
  }
  if (dashParts.length >= 2) {
    querySet.add(`${dashParts[0]} ${dashParts[1]}`.trim());
    querySet.add(`${dashParts[1]} ${dashParts[0]}`.trim());
    querySet.add(dashParts[0]);
    querySet.add(dashParts[1]);
    if (cleanArtist) {
      querySet.add(`${dashParts[0]} ${cleanArtist}`.trim());
      querySet.add(`${dashParts[1]} ${cleanArtist}`.trim());
    }
  }
  if (movieContext && songName) {
    querySet.add(`${songName} ${movieContext}`.trim());
  }
  if (cleanArtist && songName && cleanArtist !== detectedArtist && !LABEL_CHANNEL_REGEX.test(cleanArtist)) {
    querySet.add(`${songName} ${cleanArtist}`.trim());
    if (cleanSongCore && cleanSongCore !== songName) {
      querySet.add(`${cleanSongCore} ${cleanArtist}`.trim());
    }
  }
  if (cleanSongCore) querySet.add(cleanSongCore);
  if (songName) querySet.add(songName);
  if (cleanTitle) querySet.add(cleanTitle);
  if (cleanArtist && cleanTitle && !LABEL_CHANNEL_REGEX.test(cleanArtist)) {
    querySet.add(`${cleanTitle} ${cleanArtist}`.trim());
  }

  // Phonetic transliteration expansion (e.g. "Chalray" <-> "Chalre", "Aa" <-> "A")
  const phoneticQueries = [];
  for (const q of querySet) {
    if (/\bay\b/i.test(q) || /ray\b/i.test(q) || /nay\b/i.test(q)) {
      phoneticQueries.push(q.replace(/ray\b/gi, 're').replace(/nay\b/gi, 'ne').replace(/\bay\b/gi, 'e'));
    }
  }
  phoneticQueries.forEach((pq) => querySet.add(pq));

  const candidateQueries = Array.from(querySet).filter((q) => q.length > 1);

  return {
    cleanTitle: songName || cleanTitle,
    cleanArtist: detectedArtist || cleanArtist,
    songName,
    detectedArtist,
    movieContext,
    candidateQueries
  };
}

export async function resolveDirectAudioStream(title, artist, clientIp = '103.212.156.1') {
  if (!title) return null;
  const { songName, detectedArtist, cleanArtist, candidateQueries } = cleanTrackQuery(title, artist);
  const topQueries = candidateQueries.slice(0, 6);

  const ipHeader =
    clientIp && clientIp !== 'unknown' && !clientIp.startsWith('127.') && !clientIp.startsWith('192.168.') && !clientIp.startsWith('::1')
      ? clientIp
      : '103.212.156.1';

  const targetLang = extractLanguageTag(title, artist);
  const relaxedCandidates = [];
  const queryPromises = topQueries.map(async (q) => {
    try {
      const saavnUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&p=1&n=5&q=${encodeURIComponent(q)}`;
      const res = await fetchWithTimeout(
        saavnUrl,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            'X-Forwarded-For': ipHeader,
            'Client-IP': ipHeader,
            'X-Real-IP': ipHeader
          }
        },
        5500
      );
      if (res.ok) {
        const data = await res.json();
        const results = data?.results || [];
        if (Array.isArray(results) && results.length > 0) {
          const strictMatches = [];
          for (const item of results) {
            const enc = item?.more_info?.encrypted_media_url;
            if (!enc) continue;
            const directUrl = decryptSaavnMediaUrl(enc);
            if (!directUrl || !directUrl.startsWith('https://')) continue;
            if (isStrictSaavnMatch(songName, detectedArtist || cleanArtist, item.title, item.subtitle, title)) {
              const itemLang = (item.language || '').toLowerCase();
              const itemMetaLang = extractLanguageTag(item.title, item.subtitle, item.more_info?.album);
              let score = 0;
              if (targetLang) {
                if (itemLang === targetLang || itemMetaLang === targetLang) score += 200;
                else if ((itemLang && itemLang !== targetLang) || (itemMetaLang && itemMetaLang !== targetLang)) score -= 200;
              }
              const plays = parseInt(item.play_count || '0', 10) || 0;
              score += Math.min(50, Math.log10(Math.max(1, plays)) * 5);
              strictMatches.push({
                score,
                match: {
                  audioUrl: directUrl,
                  quality: '320kbps Studio AAC',
                  title: item.title,
                  artist: item.subtitle
                }
              });
            } else {
              relaxedCandidates.push({ item, directUrl });
            }
          }
          if (strictMatches.length > 0) {
            strictMatches.sort((a, b) => b.score - a.score);
            if (strictMatches[0].score > -100) {
              return strictMatches[0].match;
            }
          }
        }
      }
    } catch {}
    return null;
  });

  const queryResults = await Promise.all(queryPromises);
  for (const match of queryResults) {
    if (match) return match;
  }

  // Relaxed second-pass: if strict match missed due to formatting/featuring differences, accept a safe token match
  const BGM_RE = /\b(instrumental|karaoke|minus\s*one|backing\s*track|bgm)\b/i;
  const targetIsBgm = BGM_RE.test(title || '');
  const targetWords = `${songName} ${detectedArtist || cleanArtist || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
  for (const { item, directUrl } of relaxedCandidates) {
    const candText = `${item.title || ''} ${item.subtitle || ''}`.toLowerCase();
    if (!targetIsBgm && BGM_RE.test(candText)) continue;
    const itemLang = (item.language || '').toLowerCase();
    const itemMetaLang = extractLanguageTag(item.title, item.subtitle, item.more_info?.album);
    if (targetLang && ((itemLang && itemLang !== targetLang) || (itemMetaLang && itemMetaLang !== targetLang))) {
      continue;
    }
    const candTitleClean = (item.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
    const matchedWords = targetWords.filter((w) => candTitleClean.includes(w));
    if (matchedWords.length >= 1 && (targetWords.length <= 2 || matchedWords.length >= 2 || candText.includes((detectedArtist || '').toLowerCase().split(' ')[0] || '___'))) {
      return {
        audioUrl: directUrl,
        quality: '320kbps Studio AAC',
        title: item.title,
        artist: item.subtitle
      };
    }
  }

  return null;
}

export async function resolveYouTubeAudioStream(videoId) {
  if (!videoId) return null;

  const extractAdaptiveAudio = (formats, title, author, qualitySuffix) => {
    const audioFormats = (formats || []).filter(
      (f) => ((f.mimeType && f.mimeType.startsWith('audio/')) || (f.type && f.type.startsWith('audio'))) && f.url
    );
    if (audioFormats.length === 0) return null;
    audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const rawUrl = audioFormats[0].url;
    const audioUrl = rawUrl.includes('googlevideo.com')
      ? `/api/music?action=proxy-stream&url=${encodeURIComponent(rawUrl)}`
      : rawUrl;
    return {
      audioUrl,
      quality: `${Math.round((audioFormats[0].bitrate || 128000) / 1000)}kbps ${qualitySuffix}`,
      title: title || '',
      artist: author || ''
    };
  };

  // 1. Direct High-Speed InnerTube Resolution (ANDROID_VR + ANDROID in parallel)
  const innerTubeClients = [
    {
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.56.21',
        hl: 'en',
        gl: 'US'
      },
      ua: 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip'
    },
    {
      client: {
        clientName: 'ANDROID',
        clientVersion: '19.29.37',
        hl: 'en',
        gl: 'US'
      },
      ua: 'com.google.android.youtube/19.29.37 (Linux; U; Android 14; en_US) gzip'
    }
  ];

  const innerTubeResults = await Promise.all(
    innerTubeClients.map(async (cfg) => {
      try {
        const res = await fetchWithTimeout(
          'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': cfg.ua
            },
            body: JSON.stringify({
              context: { client: cfg.client },
              videoId
            })
          },
          3200
        );
        if (res.ok) {
          const data = await res.json();
          return extractAdaptiveAudio(
            data?.streamingData?.adaptiveFormats,
            data?.videoDetails?.title,
            data?.videoDetails?.author,
            'Audio'
          );
        }
      } catch {}
      return null;
    })
  );

  for (const r of innerTubeResults) {
    if (r) return r;
  }

  // 2. Parallel Invidious Mirrors Fallback
  const mirrors = [
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://yt.artemislena.eu',
    'https://invidious.jing.rocks'
  ];

  const mirrorPromises = mirrors.map(async (mirror) => {
    try {
      const res = await fetchWithTimeout(`${mirror}/api/v1/videos/${encodeURIComponent(videoId)}`, {}, 2500);
      if (res.ok) {
        const data = await res.json();
        return extractAdaptiveAudio(
          data?.adaptiveFormats,
          data?.title,
          data?.author,
          'YouTube Studio'
        );
      }
    } catch {}
    return null;
  });

  const results = await Promise.all(mirrorPromises);
  for (const r of results) {
    if (r) return r;
  }

  return null;
}
