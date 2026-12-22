import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseScore, keyFifths, keyFromFileName, transposeInterval } from '../../main/resources/static/js/score.js';

test('key signatures, including minor keys and keys nobody writes', () => {
  assert.equal(keyFifths('C'), 0);
  assert.equal(keyFifths('Bb'), -2);
  assert.equal(keyFifths('Em'), 1);
  assert.equal(keyFifths('F#'), 6);
  assert.equal(keyFifths('Gb'), -6);
  assert.equal(keyFifths('G#'), -4); // written as Ab
  assert.equal(keyFifths('Cmaj7'), 0);
  assert.equal(keyFifths(null), null);
  assert.equal(keyFifths('?'), null);
});

test('intervals take the shorter way and spell the target key', () => {
  assert.equal(transposeInterval(1, 1), null);
  assert.equal(transposeInterval(1, 3), 'M2'); // G to A
  assert.equal(transposeInterval(1, -2), 'm3'); // G to Bb
  assert.equal(transposeInterval(1, 6), '-m2'); // G to F#
  assert.equal(transposeInterval(1, -6), '-A1'); // G to Gb
  assert.equal(transposeInterval(1, -5), 'd5'); // G to Db
  assert.equal(transposeInterval(1, 7), 'A4'); // G to C#
  assert.equal(transposeInterval(6, -6), 'd2'); // F# to Gb: same sound
  assert.equal(transposeInterval(-6, 6), '-d2');
});

test('every interval lands on the target and moves six semitones at most', () => {
  const size = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
  for (let from = -7; from <= 7; from++) {
    for (let to = -7; to <= 7; to++) {
      const [, sign, quality, n] = /^(-?)(P|M|m|d+|A+)(\d)$/.exec(transposeInterval(from, to) ?? 'P1');
      const perfect = ['1', '4', '5'].includes(n);
      const altered = { P: 0, M: 0, m: -1, A: quality.length, d: -quality.length - (perfect ? 0 : 1) }[quality[0]];
      const semitones = (size[n] + altered) * (sign ? -1 : 1);
      assert.ok(Math.abs(semitones) <= 6, `${from} to ${to}`);
      assert.equal((((semitones - (to - from) * 7) % 12) + 12) % 12, 0, `${from} to ${to}`);
    }
  }
});

const xml = { id: 1, kind: 'MUSICXML', fifths: 1 };
const pdf = (id, key) => ({ id, kind: 'PDF', key });

test('MusicXML follows the chart key, even when the two were imported in different keys', () => {
  assert.deepEqual(chooseScore([xml], 'A'), { score: xml, interval: 'M2', wrongKey: false });
  assert.equal(chooseScore([xml], 'G').interval, null);
  assert.equal(chooseScore([xml], 'Em').interval, null); // relative minor, same signature
  assert.equal(chooseScore([pdf(2, 'A'), xml], 'A').score, xml);
});

test('a song with no stated key still moves the score by the chosen shift', () => {
  assert.equal(chooseScore([xml], null, { shift: 0 }).interval, null);
  assert.equal(chooseScore([xml], null, { shift: 2 }).interval, 'M2');
  assert.equal(chooseScore([xml], null, { shift: -1 }).interval, '-m2');
});

test('PDFs: shows the copy in the chart key, and says so when there is none', () => {
  const scores = [pdf(1, 'A'), pdf(2, 'G'), pdf(3, 'Db')];
  assert.equal(chooseScore(scores, 'G').score.id, 2);
  assert.deepEqual(chooseScore(scores, 'C#'), { score: scores[2], interval: null, wrongKey: false });
  assert.deepEqual(chooseScore(scores, 'E', { songKey: 'G' }), { score: scores[1], interval: null, wrongKey: true });
  assert.equal(chooseScore([pdf(1, 'G')], 'Gm').wrongKey, true);
  assert.equal(chooseScore([], 'G'), null);
});

test('reads the key from a PDF name only when it is clear', () => {
  assert.equal(keyFromFileName('Amazing Grace (Bb).pdf'), 'Bb');
  assert.equal(keyFromFileName('amazing-grace-piano-G.pdf'), 'G');
  assert.equal(keyFromFileName('Amazing Grace in F#m.pdf'), 'F#m');
  assert.equal(keyFromFileName('Amazing Grace.pdf'), null);
  assert.equal(keyFromFileName('Psalm 23 A.pdf'), null);
});
