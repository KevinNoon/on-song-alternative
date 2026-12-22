package com.onsongalt.score;

import org.springframework.stereotype.Component;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Reads plain (.musicxml, .xml) and compressed (.mxl) MusicXML, checks it and finds its opening key signature. */
@Component
public class MusicXmlReader {

    private static final int MAX_XML_BYTES = 30 * 1024 * 1024;
    private static final int MAX_ZIP_ENTRIES = 100;
    private static final String CONTAINER = "META-INF/container.xml";

    private final XMLInputFactory xml;

    public MusicXmlReader() {
        xml = XMLInputFactory.newFactory();
        // MusicXML files name a DTD on the web; never fetch it or expand entities from it.
        xml.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        xml.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
    }

    /**
     * @param xml    the score as UTF-8 MusicXML
     * @param fifths the opening key signature: sharps if positive, flats if negative
     */
    public record MusicXml(byte[] xml, int fifths) {
    }

    public MusicXml read(byte[] file) {
        String text = decode(isZip(file) ? unzip(file) : file);
        return new MusicXml(text.getBytes(StandardCharsets.UTF_8), openingFifths(text));
    }

    private int openingFifths(String text) {
        try {
            XMLStreamReader reader = xml.createXMLStreamReader(new StringReader(text));
            boolean rootSeen = false;
            Integer fifths = null;
            // Read to the end so a truncated file is refused now rather than failing on stage.
            while (reader.hasNext()) {
                if (reader.next() != XMLStreamConstants.START_ELEMENT) {
                    continue;
                }
                String name = reader.getLocalName();
                if (!rootSeen) {
                    rootSeen = true;
                    if (name.equals("score-timewise")) {
                        throw new InvalidScoreException("This MusicXML is in the old timewise layout. Export it again as partwise.");
                    }
                    if (!name.equals("score-partwise")) {
                        throw new InvalidScoreException("That XML file isn't a MusicXML score.");
                    }
                } else if (fifths == null && name.equals("fifths")) {
                    fifths = Integer.valueOf(reader.getElementText().strip());
                }
            }
            if (fifths != null && Math.abs(fifths) > 7) {
                throw new InvalidScoreException("That score has a key signature the app can't read.");
            }
            return fifths == null ? 0 : fifths;
        } catch (XMLStreamException | NumberFormatException e) {
            throw new InvalidScoreException("That MusicXML file is damaged or incomplete.");
        }
    }

    private static boolean isZip(byte[] b) {
        return b.length > 4 && b[0] == 'P' && b[1] == 'K' && b[2] == 3 && b[3] == 4;
    }

    private byte[] unzip(byte[] file) {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        int total = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(file))) {
            int count = 0;
            for (ZipEntry e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) {
                byte[] data = zip.readNBytes(MAX_XML_BYTES - total + 1);
                total += data.length;
                if (total > MAX_XML_BYTES || ++count > MAX_ZIP_ENTRIES) {
                    throw new InvalidScoreException("That compressed score is too large.");
                }
                entries.put(e.getName(), data);
            }
        } catch (IOException | IllegalArgumentException e) {
            throw new InvalidScoreException("That compressed MusicXML file is damaged.");
        }
        String root = entries.containsKey(CONTAINER) ? rootFile(decode(entries.get(CONTAINER))) : null;
        if (root != null && entries.containsKey(root)) {
            return entries.get(root);
        }
        return entries.entrySet().stream()
                .filter(e -> !e.getKey().startsWith("META-INF/") && e.getKey().matches("(?i).*\\.(musicxml|xml)"))
                .map(Map.Entry::getValue)
                .findFirst()
                .orElseThrow(() -> new InvalidScoreException("No MusicXML score found inside that file."));
    }

    /** The first rootfile in the container is the score; later ones are other renditions such as a PDF. */
    private String rootFile(String container) {
        try {
            XMLStreamReader reader = xml.createXMLStreamReader(new StringReader(container));
            while (reader.hasNext()) {
                if (reader.next() == XMLStreamConstants.START_ELEMENT && reader.getLocalName().equals("rootfile")) {
                    return reader.getAttributeValue(null, "full-path");
                }
            }
            return null;
        } catch (XMLStreamException e) {
            return null;
        }
    }

    /** Some notation programs write UTF-16, always with a byte order mark. */
    private static String decode(byte[] b) {
        Charset charset = StandardCharsets.UTF_8;
        if (b.length > 1 && ((b[0] & 0xFF) == 0xFE && (b[1] & 0xFF) == 0xFF || (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xFE)) {
            charset = StandardCharsets.UTF_16;
        }
        String text = new String(b, charset);
        return text.startsWith("\uFEFF") ? text.substring(1) : text;
    }
}
