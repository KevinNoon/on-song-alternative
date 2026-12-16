// Chord display options (instrument, style, split chords). Pure functions, no DOM, so they run under Node tests.
import { transposeChord } from './transpose.js';

const INDEX = {
  'B#': 0, C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};
const CHORD = /^([A-G][#b]?)([^/]*?)(?:\/([A-G][#b]?))?$/;
const KEY = /^([A-G][#b]?)/;
const mod12 = (n) => ((n % 12) + 12) % 12;

const NUMBERS = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
const ROMAN = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const SOLFEGE = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

/** Semitones a player of each transposing instrument reads above concert pitch. */
export const INSTRUMENT_SHIFT = { OFF: 0, B_FLAT: 2, E_FLAT: 9, F: 7, G: 5 };

export const CHORD_DEFAULTS = Object.freeze({ instrument: 'OFF', position: 'ABOVE', style: 'ALPHA', split: 'BOTH' });

/** Per-song choices win over the player's system choices, which win over the defaults. */
export function effectiveChordOptions(songChords, systemChords) {
  const out = {};
  for (const k of Object.keys(CHORD_DEFAULTS)) out[k] = songChords?.[k] ?? systemChords?.[k] ?? CHORD_DEFAULTS[k];
  return out;
}

const isMinor = (quality) => /^m(?!aj)/.test(quality) || /^min/.test(quality);

function degree(note, keyRoot, table) {
  return table[mod12(INDEX[note] - keyRoot)];
}

/**
 * Turns an already transposed chord into the chosen style relative to `key` (the key the chords are shown in).
 * Styles: ALPHA (unchanged), NUMERIC (Nashville numbers), ROMAN (numerals, minor in lower case), SOLFEGE (fixed do).
 * Split: BOTH, BASS_ONLY (just the bass of a slash chord), CHORD_ONLY (drop the bass).
 */
export function formatChord(chord, { style = 'ALPHA', split = 'BOTH', key = null } = {}) {
  if (!chord) return chord;
  const wrapped = chord.startsWith('(') && chord.endsWith(')');
  const inner = wrapped ? chord.slice(1, -1) : chord;
  const m = CHORD.exec(inner);
  if (!m) return chord;
  let [, root, quality, bass] = m;
  if (bass && split === 'BASS_ONLY') { root = bass; quality = ''; bass = undefined; }
  if (split === 'CHORD_ONLY') bass = undefined;

  const keyMatch = key ? KEY.exec(key) : null;
  const keyRoot = keyMatch ? INDEX[keyMatch[1]] : undefined;
  let out;
  if (style === 'SOLFEGE') {
    const name = (n) => SOLFEGE[n[0]] + n.slice(1);
    out = name(root) + quality + (bass ? `/${name(bass)}` : '');
  } else if ((style === 'NUMERIC' || style === 'ROMAN') && keyRoot !== undefined) {
    const bassPart = bass ? `/${degree(bass, keyRoot, NUMBERS)}` : '';
    if (style === 'NUMERIC') {
      out = degree(root, keyRoot, NUMBERS) + quality + bassPart;
    } else {
      const numeral = degree(root, keyRoot, ROMAN);
      out = isMinor(quality)
        ? numeral.toLowerCase() + quality.replace(/^(min|m)/, '')
        : numeral + quality;
      out += bassPart;
    }
  } else {
    out = root + quality + (bass ? `/${bass}` : '');
  }
  return wrapped ? `(${out})` : out;
}

/** Transposes then formats: the single function the renderer calls for each chord. */
export function displayChord(chord, { shift = 0, useFlats, style, split, key } = {}) {
  return formatChord(transposeChord(chord, shift, useFlats), { style, split, key });
}
