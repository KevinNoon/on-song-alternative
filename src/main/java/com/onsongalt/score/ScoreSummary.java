package com.onsongalt.score;

/**
 * A score without its content.
 *
 * @param key    the key a PDF is printed in; null for MusicXML
 * @param fifths the MusicXML key signature: sharps if positive, flats if negative; null for PDF
 */
public record ScoreSummary(long id, ScoreKind kind, String key, Integer fifths, String fileName) {
}
