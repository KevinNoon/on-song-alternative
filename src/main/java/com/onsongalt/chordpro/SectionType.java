package com.onsongalt.chordpro;

import java.util.Locale;

public enum SectionType {
    INTRO, VERSE, PRE_CHORUS, CHORUS, BRIDGE, TAG, INSTRUMENTAL, INTERLUDE, OUTRO, ENDING, OTHER;

    /** Infers the section type from a free-text label such as "Verse 2" or "Pre-Chorus". */
    public static SectionType fromLabel(String label) {
        if (label == null || label.isBlank()) {
            return OTHER;
        }
        String l = label.toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
        if (l.startsWith("prechorus")) return PRE_CHORUS;
        if (l.startsWith("chorus") || l.startsWith("refrain")) return CHORUS;
        if (l.startsWith("verse")) return VERSE;
        if (l.startsWith("bridge")) return BRIDGE;
        if (l.startsWith("intro")) return INTRO;
        if (l.startsWith("outro")) return OUTRO;
        if (l.startsWith("tag")) return TAG;
        if (l.startsWith("instrumental") || l.startsWith("turnaround")) return INSTRUMENTAL;
        if (l.startsWith("interlude")) return INTERLUDE;
        if (l.startsWith("ending") || l.startsWith("end")) return ENDING;
        return OTHER;
    }
}
