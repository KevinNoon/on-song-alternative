// Renders a parsed ChordSheet (from the API) into DOM nodes. Uses textContent only: no HTML injection.
import { transposeChord } from './transpose.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function renderSheet(sheet, { shift = 0, useFlats } = {}) {
  const root = el('div', 'sheet');
  for (const section of sheet.sections) {
    const block = el('section', `section section-${section.type.toLowerCase().replace('_', '-')}`);
    if (section.label) block.append(el('h3', 'section-label', section.label));
    for (const line of section.lines) block.append(renderLine(line, shift, useFlats));
    root.append(block);
  }
  return root;
}

function renderLine(line, shift, useFlats) {
  if (line.kind === 'COMMENT') return el('div', 'line comment', line.segments[0]?.text ?? '');
  if (line.kind === 'TAB') return el('pre', 'line tab', line.segments[0]?.text ?? '');
  if (line.segments.length === 0) return el('div', 'line spacer');

  const hasChords = line.segments.some((s) => s.chord);
  const hasLyrics = line.segments.some((s) => s.text.trim());
  const row = el('div', `line${hasChords ? ' has-chords' : ''}${hasLyrics ? '' : ' chords-only'}`);
  for (const seg of line.segments) {
    const span = el('span', 'seg');
    if (hasChords) {
      span.append(el('span', 'chord', seg.chord ? transposeChord(seg.chord, shift, useFlats) : ' '));
    }
    // Keep spaces visible so words stay separated where a segment boundary falls between them.
    span.append(el('span', 'lyric', seg.text.replace(/ /g, ' ') || ' '));
    row.append(span);
  }
  return row;
}
