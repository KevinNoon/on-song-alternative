// Run with: node --test src/test/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayChord, effectiveChordOptions, formatChord, INSTRUMENT_SHIFT } from '../../main/resources/static/js/chords.js';
import { viewKeys } from '../../main/resources/static/js/transpose.js';

test('alpha style leaves chords as they are', () => {
  assert.equal(formatChord('F#m7/C#'), 'F#m7/C#');
  assert.equal(formatChord('N.C.', { style: 'NUMERIC', key: 'G' }), 'N.C.');
});

test('split chord options', () => {
  assert.equal(formatChord('G/B', { split: 'BASS_ONLY' }), 'B');
  assert.equal(formatChord('D2/F#', { split: 'CHORD_ONLY' }), 'D2');
  assert.equal(formatChord('Am', { split: 'BASS_ONLY' }), 'Am');
});

test('Nashville numbers relative to the key', () => {
  const o = { style: 'NUMERIC', key: 'G' };
  assert.equal(formatChord('G', o), '1');
  assert.equal(formatChord('Am7', o), '2m7');
  assert.equal(formatChord('D/F#', o), '5/7');
  assert.equal(formatChord('F', o), 'b7');
  assert.equal(formatChord('(C)', o), '(4)');
});

test('Roman numerals with minor chords in lower case', () => {
  const o = { style: 'ROMAN', key: 'F' };
  assert.equal(formatChord('F', o), 'I');
  assert.equal(formatChord('Dm', o), 'vi');
  assert.equal(formatChord('Gm7', o), 'ii7');
  assert.equal(formatChord('Bbmaj7', o), 'IVmaj7');
  assert.equal(formatChord('C/E', o), 'V/7');
});

test('numbers fall back to letters when the key is unknown', () => {
  assert.equal(formatChord('Am', { style: 'NUMERIC', key: null }), 'Am');
});

test('fixed-do solfege', () => {
  assert.equal(formatChord('F#m/C#', { style: 'SOLFEGE' }), 'Fa#m/Do#');
  assert.equal(formatChord('Bb', { style: 'SOLFEGE' }), 'Sib');
});

test('song choices override system choices, which override defaults', () => {
  assert.deepEqual(effectiveChordOptions({ style: 'ROMAN', split: null }, { style: 'NUMERIC', split: 'CHORD_ONLY' }),
    { instrument: 'OFF', position: 'ABOVE', style: 'ROMAN', split: 'CHORD_ONLY' });
});

test('Bb instrument reads a tone higher; Eb a major sixth higher', () => {
  const bb = viewKeys('F', 0, 0, null, INSTRUMENT_SHIFT.B_FLAT);
  assert.equal(bb.shapeKey, 'G');
  assert.equal(displayChord('F', { shift: bb.shapeShift, useFlats: bb.useFlats }), 'G');
  const eb = viewKeys('F', 0, 0, null, INSTRUMENT_SHIFT.E_FLAT);
  assert.equal(eb.shapeKey, 'D');
  assert.equal(viewKeys('F', 0, 0).shapeKey, 'F');
});
