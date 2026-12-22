import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chordIntervals, voiceChord } from '../../main/resources/static/js/stave.js';

const names = (notes) => notes.map((n) => `${n.letter}${['bb', 'b', '', '#', '##'][n.acc + 2]}${n.octave}`).join(' ');

test('triads are spelled from the root in close position', () => {
  assert.equal(names(voiceChord('C').treble), 'C4 E4 G4');
  assert.equal(names(voiceChord('Am').treble), 'A4 C5 E5');
  assert.equal(names(voiceChord('F#').treble), 'F#4 A#4 C#5');
  assert.equal(names(voiceChord('Bb').treble), 'Bb4 D5 F5');
  assert.equal(names(voiceChord('Ebm').treble), 'Eb4 Gb4 Bb4');
});

test('sevenths, suspensions and other qualities', () => {
  assert.equal(names(voiceChord('G7').treble), 'G4 B4 D5 F5');
  assert.equal(names(voiceChord('Cmaj7').treble), 'C4 E4 G4 B4');
  assert.equal(names(voiceChord('Dsus4').treble), 'D4 G4 A4');
  assert.equal(names(voiceChord('Bdim').treble), 'B4 D5 F5');
  assert.equal(names(voiceChord('Cdim7').treble), 'C4 Eb4 Gb4 Bbb4');
  assert.equal(names(voiceChord('Bm7b5').treble), 'B4 D5 F5 A5');
  assert.equal(names(voiceChord('Cadd9').treble), 'C4 E4 G4 D5');
  assert.equal(chordIntervals('5').length, 2);
});

test('bass clef gets the slash bass, or the root, between F2 and E3', () => {
  assert.equal(names(voiceChord('G/B').bass), 'B2');
  assert.equal(names(voiceChord('G/B').treble), 'G4 B4 D5');
  assert.equal(names(voiceChord('E').bass), 'E3');
  assert.equal(names(voiceChord('F').bass), 'F2');
  assert.equal(names(voiceChord('Db/Ab').bass), 'Ab2');
});

test('non-chords are skipped', () => {
  assert.equal(voiceChord('N.C.'), null);
  assert.equal(voiceChord('|'), null);
  assert.equal(names(voiceChord('(D)').treble), 'D4 F#4 A4');
});
