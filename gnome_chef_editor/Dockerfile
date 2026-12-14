# Fixed source commit; no GitHub credentials at build or runtime.
FROM node:24-bookworm-slim
ARG BUILD_VERSION=0.1.11
ARG SOURCE_COMMIT=9ba84dd8a88aaf319ce331821eb6825f5836755d
ARG BUILD_ARCH=amd64
LABEL io.hass.version="${BUILD_VERSION}" io.hass.type="app" io.hass.arch="${BUILD_ARCH}"
RUN apt-get update && apt-get install -y --no-install-recommends git python3 python3-pil ca-certificates util-linux && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /opt/red01/source && git -C /opt/red01/source init && git -C /opt/red01/source fetch --no-tags https://github.com/MarilenkusHA/GNOME-Recipes.git "$SOURCE_COMMIT" && git -C /opt/red01/source checkout --detach FETCH_HEAD && test "$(git -C /opt/red01/source rev-parse HEAD)" = "$SOURCE_COMMIT" && chown -R node:node /opt/red01/source && chmod -R a-w /opt/red01/source
COPY bootstrap.mjs /opt/red01/bootstrap.mjs
RUN chmod 0444 /opt/red01/bootstrap.mjs
ENV NODE_ENV=production
WORKDIR /opt/red01
EXPOSE 8099
CMD ["node","/opt/red01/bootstrap.mjs"]
