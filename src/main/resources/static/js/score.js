// Which key a piano score should be shown in. Pure functions, no DOM, so they can be unit-tested under Node.
import { transposeKey } from './transpose.js';

const NATURAL_FIFTHS = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
/** Major key names by signature, from seven flats to seven sharps. */
const FIFTHS_TO_MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const PERFECT_STEPS = new Set([0, 3, 4]);
const KEY = /^([A-G])([#b]?)(m(?!aj))?/;

const mod = (n, m) => ((n % m) + m) % m;
const parse = (key) => (key ? KEY.exec(key.trim()) : null);

/**
 * The key signature of a key name: sharps if positive, flats if negative ("Bb" is -2, "Em" is 1).
 * Keys that would need more than seven (such as G#) use their other name's signature. Null if not a key.
 */
export function keyFifths(key) {
  const m = parse(key);
  if (!m) return null;
  let f = NATURAL_FIFTHS[m[1]] + (m[2] === '#' ? 7 : m[2] === 'b' ? -7 : 0) - (m[3] ? 3 : 0);
  if (f > 7) f -= 12;
  if (f < -7) f += 12;
  return f;
}

/** Semitones above C and mode, so C# and Db compare equal. Null if not a key. */
function keyIdentity(key) {
  const f = keyFifths(key);
  return f === null ? null : `${mod(f * 7, 12)}${parse(key)[3] ? 'm' : ''}`;
}

/**
 * The interval that moves music from one key signature to another, in Verovio's notation ("M2", "-m3").
 * It takes the shorter way, up or down, and null means no change. Naming the interval rather than counting
 * semitones is what makes the notes come out spelled for the key wanted (C# or Db).
 */
export function transposeInterval(fromFifths, toFifths) {
  const change = toFifths - fromFifths;
  if (change === 0) return null;
  let steps = mod(change * 4, 7);
  let altered = mod(change * 7 - MAJOR_SCALE[steps] + 6, 12) - 6;
  const semitones = MAJOR_SCALE[steps] + altered;
  let sign = '';
  if (semitones > 6 || semitones < 0) {
    sign = '-';
    steps = semitones < 0 ? -steps : 7 - steps;
    altered = (semitones < 0 ? -semitones : 12 - semitones) - MAJOR_SCALE[steps];
  }
  let quality;
  if (altered > 0) quality = 'A'.repeat(altered);
  else if (PERFECT_STEPS.has(steps)) quality = altered === 0 ? 'P' : 'd'.repeat(-altered);
  else quality = ['M', 'm'][-altered] ?? 'd'.repeat(-altered - 1);
  return `${sign}${quality}${steps + 1}`;
}

/**
 * What to show for a song's scores when its chart is read in `readKey`.
 * MusicXML follows any key. Otherwise it is the PDF in that key, and with no such PDF the closest thing on hand,
 * flagged `wrongKey` so the player is told. `shift` (semitones from the song as written) is only used for songs
 * that don't state a key.
 */
export function chooseScore(scores, readKey, { songKey = null, shift = 0 } = {}) {
  const wanted = keyIdentity(readKey);
  const xml = scores?.find((s) => s.kind === 'MUSICXML');
  if (xml) {
    const target = keyFifths(readKey) ?? keyFifths(transposeKey(FIFTHS_TO_MAJOR[xml.fifths + 7], shift));
    return { score: xml, interval: transposeInterval(xml.fifths, target), wrongKey: false };
  }
  const pdfs = scores?.filter((s) => s.kind === 'PDF') ?? [];
  if (!pdfs.length) return null;
  const match = wanted && pdfs.find((s) => keyIdentity(s.key) === wanted);
  if (match) return { score: match, interval: null, wrongKey: false };
  const original = keyIdentity(songKey);
  const fallback = pdfs.find((s) => keyIdentity(s.key) === original) ?? pdfs[0];
  return { score: fallback, interval: null, wrongKey: wanted !== null || shift % 12 !== 0 };
}

/** The key a PDF's file name mentions, such as "Amazing Grace (Bb).pdf" or "amazing-grace-piano-G.pdf". Null if unsure. */
export function keyFromFileName(name) {
  const base = name.replace(/\.[^.]*$/, '').replace(/♭/g, 'b').replace(/♯/g, '#');
  const token = '([A-G](?:#|b)?m?)';
  const m = new RegExp(`[([]${token}[)\\]]`).exec(base)
    ?? new RegExp(`\\bin ${token}$`).exec(base)
    ?? new RegExp(`[-_]\\s*${token}$`).exec(base);
  return m ? m[1] : null;
}
