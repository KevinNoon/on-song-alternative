package com.onsongalt.preference;

/**
 * Per-song chord display overrides. Each null field means "use the player's system setting".
 *
 * @param instrument transposing instrument the chords are written for
 * @param position   chords above the lyrics or inline within them
 * @param style      letter names, Nashville numbers, Roman numerals or solfège
 * @param split      how slash chords such as G/B are shown
 */
public record ChordOptions(Instrument instrument, Position position, Style style, Split split) {

    public static final ChordOptions INHERIT = new ChordOptions(null, null, null, null);

    /** Concert pitch (OFF) or the transposing instrument the chords are written for. */
    public enum Instrument { OFF, B_FLAT, E_FLAT, F, G }

    public enum Position { ABOVE, INLINE }

    public enum Style { ALPHA, NUMERIC, ROMAN, SOLFEGE }

    public enum Split { BOTH, BASS_ONLY, CHORD_ONLY }
}
