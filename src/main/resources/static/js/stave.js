// Chords drawn as notes on a stave (treble, bass, or both for piano).
// `voiceChord` is pure (Node-tested); `staveStrip` builds an SVG for one line of the chart.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const CHORD = /^([A-G])([#b]?)([^/]*?)(?:\/([A-G])([#b]?))?$/;
const mod12 = (n) => ((n % 12) + 12) % 12;

/** Stave choices: which clefs to draw. */
export const STAVES = { TREBLE: ['treble'], BASS: ['bass'], PIANO: ['treble', 'bass'] };

// Chord tones as [semitones above the root, letter steps above the root].
const T = {
  root: [0, 0], second: [2, 1], minor3: [3, 2], major3: [4, 2], fourth: [5, 3], flat5: [6, 4], fifth: [7, 4],
  sharp5: [8, 4], sixth: [9, 5], dim7: [9, 6], flat7: [10, 6], major7: [11, 6], ninth: [14, 8],
};

/** The tones of a chord quality such as "", "m7", "sus4", "maj9", "dim7", "m7b5", "add9", "5". */
export function chordIntervals(quality) {
  const q = quality.replace(/[()]/g, '');
  const minor = /^(m(?!aj)|min|-)/.test(q);
  const tones = [T.root];
  let third = minor ? T.minor3 : T.major3;
  let fifth = T.fifth;
  if (/dim|°/.test(q)) { third = T.minor3; fifth = T.flat5; }
  if (/m7b5|ø/.test(q)) { third = T.minor3; fifth = T.flat5; }
  if (/aug|\+|#5/.test(q)) fifth = T.sharp5;
  if (/b5/.test(q) && !/m7b5/.test(q)) fifth = T.flat5;
  if (/sus2/.test(q)) third = T.second;
  else if (/sus/.test(q)) third = T.fourth;
  if (/^5$/.test(q)) third = null;
  if (third) tones.push(third);
  tones.push(fifth);
  if (/6/.test(q) && !/b6/.test(q)) tones.push(T.sixth);
  const extended = /(7|9|11|13)/.test(q) && !/add/.test(q);
  if (/dim7|°7/.test(q)) tones.push(T.dim7);
  else if (/maj|M7|Δ/.test(q) && extended) tones.push(T.major7);
  else if (extended || /ø/.test(q)) tones.push(T.flat7);
  if (/9|add2|^2$/.test(q) && !/6\/9/.test(q)) tones.push(/add2|^2$/.test(q) ? T.second : T.ninth);
  if (/6\/9/.test(q)) tones.push(T.ninth);
  return tones;
}

/** A spelled note: letter, accidental (-2..2) and octave, plus its diatonic step (C4 = 28) for placing it. */
function spell(rootLetter, rootPc, rootMidi, [semis, steps]) {
  const li = LETTERS.indexOf(rootLetter) + steps;
  const letter = LETTERS[li % 7];
  const midi = rootMidi + semis;
  let acc = mod12(rootPc + semis - NATURAL[letter]);
  if (acc > 6) acc -= 12;
  const octave = Math.floor((midi - acc) / 12) - 1;
  return { letter, acc, octave, step: octave * 7 + LETTERS.indexOf(letter), midi };
}

const pitchOf = (letter, accidental) => mod12(NATURAL[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0));

/**
 * Voices a chord symbol (already in the player's key) for the stave.
 * Treble: the chord in close position, root between C4 and B4. Bass: the bass note (slash bass or root) between F2 and E3.
 * Returns null for things that aren't chords ("N.C.", "|").
 */
export function voiceChord(symbol) {
  const inner = symbol?.replace(/^\((.*)\)$/, '$1');
  const m = inner ? CHORD.exec(inner) : null;
  if (!m) return null;
  const [, letter, accidental, quality, bassLetter, bassAccidental] = m;
  const pc = pitchOf(letter, accidental);
  const treble = chordIntervals(quality).map((t) => spell(letter, pc, 60 + pc, t));
  const bLetter = bassLetter ?? letter;
  const bPc = bassLetter ? pitchOf(bassLetter, bassAccidental) : pc;
  const bMidi = 41 + mod12(bPc - 5); // F2..E3
  const bass = [spell(bLetter, bPc, bMidi, [0, 0])];
  return { treble, bass };
}

// ---------- SVG drawing ----------

const SVG = 'http://www.w3.org/2000/svg';
const S = 8; // staff space in px
const COL = 62; // width per chord
const CLEF_W = 34;
const STAFF = {
  treble: { bottomStep: 30, clef: '\u{1D11E}', clefStep: 32 }, // bottom line E4; clef curls round G4
  bass: { bottomStep: 18, clef: '\u{1D122}', clefStep: 21 }, // bottom line G2; clef dots round F3
};
const ACC = { '-2': '\u{1D12B}', '-1': '♭', 1: '♯', 2: '\u{1D12A}' };

function node(tag, attrs, text) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}

/**
 * One SVG for a line of the chart: each chord of the line in order, on the chosen staves.
 * `chords` are display names (already transposed for the player); `stave` is TREBLE, BASS or PIANO.
 */
export function staveStrip(chords, stave) {
  const clefs = STAVES[stave] ?? STAVES.TREBLE;
  const voiced = chords.map((name) => ({ name, v: voiceChord(name) }));
  const top = 34; // room for chord names and high ledger notes
  const gap = 6 * S; // between the treble and bass staves
  const staffTop = (i) => top + i * (4 * S + gap);
  const height = staffTop(clefs.length - 1) + 4 * S + 3 * S;
  const width = CLEF_W + voiced.length * COL + 8;
  const svg = node('svg', { class: 'stave', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': `Chords on stave: ${chords.join(', ')}` });

  clefs.forEach((clef, i) => {
    const st = STAFF[clef];
    const yTop = staffTop(i);
    const yOf = (step) => yTop + 4 * S - (step - st.bottomStep) * (S / 2);
    for (let l = 0; l < 5; l++) svg.append(node('line', { class: 'staff-line', x1: 0, x2: width, y1: yTop + l * S, y2: yTop + l * S }));
    svg.append(node('text', { class: 'clef', x: 2, y: yOf(st.clefStep), 'font-size': 4 * S }, st.clef));

    voiced.forEach(({ name, v }, c) => {
      const x = CLEF_W + c * COL + COL / 2 + 4;
      if (i === 0) svg.append(node('text', { class: 'stave-chord', x, y: 12, 'text-anchor': 'middle' }, name));
      if (!v) return;
      const notes = [...v[clef]].sort((a, b) => a.step - b.step);
      // Ledger lines
      const steps = notes.map((n) => n.step);
      const lo = Math.min(...steps); const hi = Math.max(...steps);
      for (let s = st.bottomStep - 2; s >= lo; s -= 2) svg.append(node('line', { class: 'ledger', x1: x - 9, x2: x + 9, y1: yOf(s), y2: yOf(s) }));
      for (let s = st.bottomStep + 10; s <= hi; s += 2) svg.append(node('line', { class: 'ledger', x1: x - 9, x2: x + 9, y1: yOf(s), y2: yOf(s) }));
      // Noteheads: a note a step above the previous one sits to the right of the stem side.
      let prevStep = null; let prevShifted = false;
      let accColumn = 0; let lastAccStep = null;
      notes.forEach((n) => {
        const shifted = prevStep !== null && n.step - prevStep === 1 && !prevShifted;
        prevShifted = shifted; prevStep = n.step;
        const nx = x + (shifted ? 10 : 0);
        svg.append(node('ellipse', { class: 'notehead', cx: nx, cy: yOf(n.step), rx: 5.2, ry: 3.9, transform: `rotate(-20 ${nx} ${yOf(n.step)})` }));
        if (n.acc) {
          accColumn = lastAccStep !== null && n.step - lastAccStep < 6 ? (accColumn + 1) % 3 : 0;
          lastAccStep = n.step;
          svg.append(node('text', { class: 'accidental', x: x - 10 - accColumn * 8, y: yOf(n.step) + 4, 'text-anchor': 'end' }, ACC[n.acc]));
        }
      });
    });
  });
  return svg;
}
