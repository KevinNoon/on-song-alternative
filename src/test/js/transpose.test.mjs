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

test('keyChoices lists 12 pitch groups from C, with both names for black keys', async () => {
  const { keyChoices } = await import('../../main/resources/static/js/transpose.js');
  const g = keyChoices('G');
  assert.deepEqual(g.map((grp) => grp.map((c) => c.key).join('/')),
    ['C', 'C#/Db', 'D', 'D#/Eb', 'E', 'F', 'F#/Gb', 'G', 'G#/Ab', 'A', 'A#/Bb', 'B']);
  const find = (choices, key) => choices.flat().find((c) => c.key === key);
  assert.equal(find(g, 'G').transpose, 0);
  assert.equal(find(g, 'A').transpose, 2);
  assert.equal(find(g, 'C').transpose, 5);
  assert.equal(find(g, 'D').transpose, -5);
  assert.deepEqual([find(g, 'Db').transpose, find(g, 'Db').spelling], [6, 'FLATS']);
  assert.equal(find(g, 'C#').spelling, 'SHARPS');
  assert.equal(find(g, 'D').spelling, null);
  // Band already moved the song up 2 (to A): picking A means no personal shift.
  assert.equal(find(keyChoices('G', 2), 'A').transpose, 0);
  assert.deepEqual(keyChoices('Em')[1].map((c) => c.key), ['C#m', 'Dbm']);
  assert.equal(keyChoices(null).length, 12);
});

test('spelling forces sharps or flats for the key and the chords', async () => {
  const { viewKeys, spellKey } = await import('../../main/resources/static/js/transpose.js');
  assert.equal(spellKey('C', 1, 'SHARPS'), 'C#');
  assert.equal(spellKey('C', 1, 'FLATS'), 'Db');
  assert.equal(spellKey('C', 1, null), 'Db');
  assert.equal(spellKey('Am', 1, 'SHARPS'), 'A#m');
  const sharp = viewKeys('C', 6, 0, 'SHARPS');
  assert.deepEqual([sharp.soundingKey, sharp.useFlats], ['F#', false]);
  const flat = viewKeys('C', 6, 0, 'FLATS');
  assert.deepEqual([flat.soundingKey, flat.useFlats], ['Gb', true]);
  // With a capo the shapes keep their usual spelling; only the sounding key name follows the choice.
  const capo = viewKeys('C', 6, 2, 'FLATS');
  assert.deepEqual([capo.soundingKey, capo.shapeKey], ['Gb', 'E']);
});

test('with a transposing instrument the key is named as the player reads it', () => {
  const bb = viewKeys('F', 0, 0, null, 2);
  assert.deepEqual([bb.readKey, bb.soundingKey, bb.shapeKey], ['G', 'F', 'G']);
  // The spelling picked in the key picker applies to the instrument's key: Eb alto reading C# or Db for a concert E.
  const sharp = viewKeys('C', 4, 0, 'SHARPS', 9);
  assert.deepEqual([sharp.readKey, sharp.soundingKey, sharp.useFlats], ['C#', 'E', false]);
  const flat = viewKeys('C', 4, 0, 'FLATS', 9);
  assert.deepEqual([flat.readKey, flat.useFlats], ['Db', true]);
  // With a capo too, shapes go down by the capo from the instrument's key.
  assert.equal(viewKeys('F', 0, 2, null, 2).shapeKey, 'F');
});
