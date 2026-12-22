// Chord transposition. Pure functions, no DOM, so they can be unit-tested under Node.

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const INDEX = {
  'B#': 0, C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};
// Keys conventionally written with flats. Everything else uses sharps.
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);
const CHORD = /^([A-G][#b]?)([^/]*?)(?:\/([A-G][#b]?))?$/;
const KEY = /^([A-G][#b]?)(m(?!aj))?/;

const mod12 = (n) => ((n % 12) + 12) % 12;

export function transposeNote(note, semitones, useFlats) {
  const i = INDEX[note];
  if (i === undefined) return note;
  return (useFlats ? FLATS : SHARPS)[mod12(i + semitones)];
}

/** Transposes a chord symbol such as "F#m7/C#" or "(Bb)". Non-chords ("N.C.", "|") are returned unchanged. */
export function transposeChord(chord, semitones, useFlats) {
  if (!chord || semitones % 12 === 0 && useFlats === undefined) return chord;
  const wrapped = chord.startsWith('(') && chord.endsWith(')');
  const inner = wrapped ? chord.slice(1, -1) : chord;
  const m = CHORD.exec(inner);
  if (!m) return chord;
  const flats = useFlats ?? m[1].endsWith('b');
  let out = transposeNote(m[1], semitones, flats) + m[2];
  if (m[3]) out += '/' + transposeNote(m[3], semitones, flats);
  return wrapped ? `(${out})` : out;
}

/** Transposes a key name ("G", "Ebm") and spells the result the way musicians expect. */
export function transposeKey(key, semitones) {
  const m = key ? KEY.exec(key.trim()) : null;
  if (!m || INDEX[m[1]] === undefined) return key || null;
  const minor = m[2] ? 'm' : '';
  const i = mod12(INDEX[m[1]] + semitones);
  const flat = FLATS[i] + minor;
  return FLAT_KEYS.has(flat) ? flat : SHARPS[i] + minor;
}

/** Whether chords in the given key should be spelled with flats. Null key means "keep each chord's own spelling". */
export function prefersFlats(key) {
  if (!key) return undefined;
  const m = KEY.exec(key.trim());
  if (!m) return undefined;
  return FLAT_KEYS.has(m[1] + (m[2] ? 'm' : ''));
}

/** Like transposeKey, but `spelling` ('SHARPS' / 'FLATS') forces how a two-name key is written. */
export function spellKey(key, semitones, spelling) {
  if (!spelling) return transposeKey(key, semitones);
  const m = key ? KEY.exec(key.trim()) : null;
  if (!m || INDEX[m[1]] === undefined) return key || null;
  return (spelling === 'FLATS' ? FLATS : SHARPS)[mod12(INDEX[m[1]] + semitones)] + (m[2] ? 'm' : '');
}

/**
 * What to show for a song given personal settings.
 * Sounding key is transposed by `transpose`; chord shapes are additionally shifted down by the capo and up by
 * `instrumentShift` (semitones a transposing instrument reads above concert pitch, e.g. 2 for Bb).
 * `readKey` is the key the player reads in: the sounding key written for their instrument (before any capo).
 * `spelling` ('SHARPS' / 'FLATS', or null for automatic) chooses between names such as C# and Db for the key
 * the player picked, which is `readKey`; with an instrument the concert `soundingKey` uses the usual name.
 */
export function viewKeys(writtenKey, transpose, capo, spelling = null, instrumentShift = 0) {
  const readKey = spellKey(writtenKey, transpose + instrumentShift, spelling);
  const soundingKey = instrumentShift ? transposeKey(writtenKey, transpose) : readKey;
  const shapeShift = transpose - capo + instrumentShift;
  const shapeKey = capo ? transposeKey(writtenKey, shapeShift) : readKey;
  const useFlats = !capo && spelling ? spelling === 'FLATS' : prefersFlats(shapeKey);
  return { soundingKey, readKey, shapeKey, shapeShift, useFlats };
}

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

/**
 * The keys a player can pick for a song: 12 groups in pitch order from C. Groups for black keys hold both
 * names (C# and Db). Each choice has the personal `transpose` (−5…+6) that makes the song sound in that key
 * given the band's shift, and the `spelling` to save (null where the key has one name).
 * Without a written key the choices are plain semitone shifts.
 */
export function keyChoices(writtenKey, bandTranspose = 0) {
  const shifts = Array.from({ length: 12 }, (_, i) => i - 5);
  const m = writtenKey ? KEY.exec(writtenKey.trim()) : null;
  if (!m || INDEX[m[1]] === undefined) {
    return shifts.map((t) => [{ key: t > 0 ? `+${t}` : `${t}`, transpose: t, spelling: null }]);
  }
  const root = INDEX[m[1]];
  const minor = m[2] ? 'm' : '';
  return shifts
    .map((t) => {
      const pitch = mod12(root + bandTranspose + t);
      return BLACK_KEYS.has(pitch)
        ? [{ key: SHARPS[pitch] + minor, transpose: t, spelling: 'SHARPS', pitch },
          { key: FLATS[pitch] + minor, transpose: t, spelling: 'FLATS', pitch }]
        : [{ key: SHARPS[pitch] + minor, transpose: t, spelling: null, pitch }];
    })
    .sort((a, b) => a[0].pitch - b[0].pitch);
}
