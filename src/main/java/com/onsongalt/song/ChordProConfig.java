package com.onsongalt.song;

import com.onsongalt.chordpro.ChordProParser;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class ChordProConfig {

    @Bean
    ChordProParser chordProParser() {
        return new ChordProParser();
    }
}
