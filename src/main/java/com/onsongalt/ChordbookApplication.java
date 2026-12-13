package com.onsongalt;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ChordbookApplication {

    public static void main(String[] args) {
        SpringApplication.run(ChordbookApplication.class, args);
    }
}
