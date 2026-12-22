// Renders a parsed ChordSheet (from the API) into DOM nodes. Uses textContent only: no HTML injection.
import { displayChord } from './chords.js';
import { staveStrip } from './stave.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * `chords` controls how each chord is shown: { shift, useFlats, style, split, key } (see chords.js).
 * `position` is 'ABOVE' (chords over the lyrics) or 'INLINE' (chords within the line).
 * `header` (optional) is a node placed before the first section, such as the title block.
 * `stave` (optional: TREBLE, BASS or PIANO) also draws each line's chords as notes on a stave above it.
 */
export function renderSheet(sheet, { position = 'ABOVE', header = null, stave = null, ...chords } = {}) {
  const root = el('div', `sheet${position === 'INLINE' ? ' chords-inline' : ''}`);
  if (header) root.append(header);
  const body = el('div', 'sheet-body');
  root.append(body);
  const show = (chord) => displayChord(chord, chords);
  for (const section of sheet.sections) {
    const block = el('section', `section section-${section.type.toLowerCase().replace('_', '-')}`);
    if (section.label) block.append(el('h3', 'section-label', section.label));
    for (const line of section.lines) {
      const chordNames = line.kind === 'LYRICS' ? line.segments.filter((x) => x.chord).map((x) => show(x.chord)) : [];
      if (stave && chordNames.length) {
        const row = el('div', 'stave-row');
        row.append(staveStrip(chordNames, stave));
        block.append(row);
      }
      block.append(renderLine(line, show));
    }
    body.append(block);
  }
  return root;
}

function renderLine(line, show) {
  if (line.kind === 'COMMENT') return el('div', 'line comment', line.segments[0]?.text ?? '');
  if (line.kind === 'TAB') return el('pre', 'line tab', line.segments[0]?.text ?? '');
  if (line.segments.length === 0) return el('div', 'line spacer');

  const hasChords = line.segments.some((s) => s.chord);
  const hasLyrics = line.segments.some((s) => s.text.trim());
  const row = el('div', `line${hasChords ? ' has-chords' : ''}${hasLyrics ? '' : ' chords-only'}`);
  // Segments that split one word ("ci[C]ty") are grouped so a line never wraps in the middle of a word.
  let word = null;
  line.segments.forEach((seg, i) => {
    const span = el('span', 'seg');
    if (hasChords) {
      span.append(el('span', seg.chord ? 'chord' : 'chord empty', seg.chord ? show(seg.chord) : '\u00a0'));
    }
    // Spaces stay visible (white-space: pre) so words remain separated where a segment boundary falls between them.
    span.append(el('span', 'lyric', seg.text || '\u00a0'));
    const startsWord = i === 0 || /\s$/.test(line.segments[i - 1].text) || /^\s/.test(seg.text);
    if (startsWord) {
      word = el('span', 'word');
      row.append(word);
    }
    word.append(span);
  });
  return row;
}
