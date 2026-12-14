# Debian 13 (trixie) base, built locally by basewarden from our node fork.
ARG NODE_BASE=basewarden-node-24:basewarden
FROM ${NODE_BASE} AS build

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV CI=true

RUN corepack enable && corepack prepare pnpm@11.4.0 --activate

WORKDIR /usr/src/app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

ENV PLAYWRIGHT_BROWSERS_PATH=/usr/local/share/playwright

# Install Playwright dependencies
RUN pnpm exec playwright install --with-deps --only-shell chromium

RUN pnpm run build
RUN pnpm prune --prod --ignore-scripts

# Collect Chromium's runtime: the headless shell's shared-library closure plus
# libraries it dlopens (NSS) and their own dependencies (e.g. libsoftokn3 needs
# libsqlite3; without it the browser aborts on the first TLS handshake), and
# font data, copied as whole Debian packages with
# their dpkg records so the final image inventory stays accurate. Packages the
# distroless base already provides are skipped.
FROM build AS collect
RUN set -eu; \
  HS=$(find "$PLAYWRIGHT_BROWSERS_PATH" -name headless_shell -type f | head -1); \
  nsslibs=$(dpkg -L libnss3 | grep '\.so'); \
  closure=$(ldd "$HS" $nsslibs | awk '/=>/{print $3}' | xargs -r readlink -f | xargs -r dpkg -S 2>/dev/null | cut -d: -f1); \
  fonts=$(dpkg-query -W -f '${Package}\n' | grep -E '^fonts-'); \
  skip=" libc6 libgcc-s1 libstdc++6 zlib1g libzstd1 libssl3t64 gcc-14-base libgomp1 base-files ca-certificates tzdata tzdata-legacy netbase media-types "; \
  mkdir -p /out/root /out/status.d; \
  for p in $(printf '%s\n' $closure libnss3 libnspr4 fontconfig-config $fonts | sort -u); do \
    case "$skip" in *" $p "*) continue;; esac; \
    dpkg-query -s "$p" > "/out/status.d/$p"; \
    dpkg -L "$p" | while read -r f; do \
      case "$f" in /usr/share/doc/*|/usr/share/man/*|/usr/share/lintian/*|/usr/share/bug/*) continue;; esac; \
      if [ -f "$f" ] || [ -L "$f" ]; then mkdir -p "/out/root$(dirname "$f")"; cp -a "$f" "/out/root$f"; fi; \
    done; \
  done; \
  # Chromium loads many libraries (GLib, ATK, Pango, Cairo, etc.) via dlopen
  # at runtime, so they don't appear in ldd output. Collect the entire
  # Debian multiarch library tree to cover these transitive dependencies.
  if [ -d /usr/lib/x86_64-linux-gnu ]; then \
    for f in /usr/lib/x86_64-linux-gnu/*.so*; do \
      [ -f "$f" ] || [ -L "$f" ] || continue; \
      pkg=$(dpkg -S "$f" 2>/dev/null | cut -d: -f1); \
      [ -n "$pkg" ] || continue; \
      case "$skip" in *" $pkg "*) continue;; esac; \
      dpkg-query -s "$pkg" 2>/dev/null > "/out/status.d/$pkg" 2>/dev/null || true; \
      mkdir -p "/out/root$(dirname "$f")"; \
      cp -a "$f" "/out/root$f"; \
    done; \
  fi; \
  printf '%s\n' 'PRETTY_NAME="Debian GNU/Linux 13 (trixie) (distroless)"' 'NAME="Debian GNU/Linux"' 'ID=debian' 'VERSION_ID="13"' 'VERSION="13 (trixie)"' 'VERSION_CODENAME=trixie' 'HOME_URL="https://github.com/GoogleContainerTools/distroless"' > /out/os-release; \
  ls /out/status.d | tr '\n' ' '

# Runtime: our Node 22 base (Debian trixie), the local equivalent of the
# distroless Node image upstream used. Chromium's runtime closure is copied on
# top; packages the base already provides are skipped by the collect stage.
FROM ${NODE_BASE} AS runtime

# This image runs node directly (the compose service passes the script as
# `command`), never the package manager: remove the npm/corepack CLI the base
# carries, so its vendored dependency tree (tar and friends, which upstream npm
# still pins to a version with open fixes) is not shipped in a runtime image.
# The build stage keeps npm/pnpm.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=collect /out/root/ /
COPY --from=collect /out/status.d/ /var/lib/dpkg/status.d/
COPY --from=build --chown=1000:1000 /usr/src/app /usr/src/app
COPY --from=build /usr/local/share/playwright /usr/local/share/playwright
ENV PLAYWRIGHT_BROWSERS_PATH=/usr/local/share/playwright
# No LD_LIBRARY_PATH: it used to pin the x86_64 multiarch directory, which on
# arm64 made chromium die with "libglib-2.0.so.0: cannot open shared object
# file". The runtime base is a real Debian with ld.so.cache, so the multiarch
# directory is on the default search path for whatever arch the image is.
# Chromium's runtime closure. The collect stage derives it from the distroless
# reference image, which only covers the architecture it was built for; on this
# arm64 host the result had no multiarch libraries at all, so chromium died with
# "libglib-2.0.so.0: cannot open shared object file". Install the documented
# Playwright dependency set from Debian instead.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libglib2.0-0 libnss3 libnspr4 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 \
      libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 \
      libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2 libatspi2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

ARG PORT
ENV PORT=${PORT}
EXPOSE ${PORT}

USER node
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["dist/api.js"]
