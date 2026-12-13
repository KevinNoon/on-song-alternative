# syntax=docker/dockerfile:1

# ---- build ----
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Windows checkouts can add CRLF line endings and drop the executable bit; undo both.
RUN sed -i 's/\r$//' mvnw .mvn/wrapper/maven-wrapper.properties && chmod +x mvnw
RUN --mount=type=cache,target=/root/.m2 ./mvnw -q -B dependency:go-offline
COPY src src
# Tests run in CI / locally with ./mvnw test; skipping them here keeps image builds fast.
RUN --mount=type=cache,target=/root/.m2 ./mvnw -q -B -DskipTests package \
    && cp target/chordbook-*.jar /app.jar

# ---- run ----
FROM eclipse-temurin:21-jre
RUN groupadd --system chordbook && useradd --system --gid chordbook --uid 10001 chordbook
WORKDIR /app
COPY --from=build /app.jar app.jar
USER chordbook
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
