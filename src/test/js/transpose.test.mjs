// Run with: node --test src/test/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transposeChord, transposeKey, viewKeys } from '../../main/resources/static/js/transpose.js';

test('transposes chord roots, qualities and bass notes', () => {
  assert.equal(transposeChord('G', 2, false), 'A');
  assert.equal(transposeChord('F#m7/C#', 1, false), 'Gm7/D');
  assert.equal(transposeChord('Bb', 2, true), 'C');
  assert.equal(transposeChord('Cmaj7', -1, false), 'Bmaj7');
  assert.equal(transposeChord('(E)', 1, true), '(F)');
});

test('leaves non-chords alone', () => {
  for (const s of ['N.C.', '|', 'x2', '']) assert.equal(transposeChord(s, 3, false), s);
});

test('keeps original accidental style when key is unknown', () => {
  assert.equal(transposeChord('Eb', 1, undefined), 'E');
  assert.equal(transposeChord('Eb', 2, undefined), 'F');
  assert.equal(transposeChord('Ab', 1, undefined), 'A');
  assert.equal(transposeChord('G', 1, undefined), 'G#');
});

test('spells keys conventionally', () => {
  assert.equal(transposeKey('G', 3), 'Bb');
  assert.equal(transposeKey('D', 4), 'F#');
  assert.equal(transposeKey('A', 1), 'Bb');
  assert.equal(transposeKey('Em', 1), 'Fm');
  assert.equal(transposeKey('Am', 1), 'Bbm');
  assert.equal(transposeKey('C', -1), 'B');
  assert.equal(transposeKey(null, 2), null);
});

test('capo shows playable shapes while key shows what sounds', () => {
  const v = viewKeys('A', 0, 2);
  assert.equal(v.soundingKey, 'A');
  assert.equal(v.shapeKey, 'G');
  assert.equal(v.shapeShift, -2);
  assert.equal(viewKeys('G', 1, 0).useFlats, true); // Ab
});
