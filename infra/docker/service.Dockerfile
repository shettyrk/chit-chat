# syntax=docker/dockerfile:1.7
#
# One build definition for every Spring Boot service. The service is selected
# with `--build-arg SERVICE=<artifactId>`, replacing the six near-identical
# Dockerfiles this repo used to carry.
#
# Build context is the repository root.

# The jar is platform-independent, so compile natively on the build host even
# when producing an arm64 image; only the runtime stage is per-architecture.
FROM --platform=$BUILDPLATFORM maven:3.10.2-eclipse-temurin-27 AS build
ARG SERVICE
WORKDIR /workspace

# --- dependency layer -------------------------------------------------------
# Copy only the POMs first. Dependency resolution then caches independently of
# source changes, so editing a Java file does not re-download the world.
COPY pom.xml ./
COPY services/platform-common/pom.xml      services/platform-common/
COPY services/api-gateway/pom.xml          services/api-gateway/
COPY services/user-service/pom.xml         services/user-service/
COPY services/chat-service/pom.xml         services/chat-service/
COPY services/message-service/pom.xml      services/message-service/
COPY services/call-service/pom.xml         services/call-service/
COPY services/presence-service/pom.xml     services/presence-service/
COPY services/notification-service/pom.xml services/notification-service/

RUN --mount=type=cache,target=/root/.m2,sharing=locked \
    mvn -B -pl ":${SERVICE}" -am -DskipTests dependency:go-offline

# --- build layer ------------------------------------------------------------
COPY services/ services/

RUN --mount=type=cache,target=/root/.m2,sharing=locked \
    mvn -B -pl ":${SERVICE}" -am -DskipTests package \
    && cp "services/${SERVICE}/target/${SERVICE}-"*.jar /workspace/app.jar

# --- runtime layer ----------------------------------------------------------
FROM eclipse-temurin:25-jre-jammy AS runtime

# Kept above ARG SERVICE so this layer is identical for every service.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system app \
    && useradd --system --gid app --home-dir /app --shell /usr/sbin/nologin app

ARG SERVICE
ENV SERVICE=${SERVICE}
WORKDIR /app
COPY --from=build /workspace/app.jar app.jar

# message-service writes uploads here; harmless for the others.
RUN mkdir -p /app/uploads && chown -R app:app /app
USER app

ENV JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -XX:+UseSerialGC"
ENTRYPOINT ["sh","-c","exec java $JAVA_OPTS -jar app.jar"]
