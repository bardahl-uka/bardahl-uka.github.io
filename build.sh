#!/bin/sh
# Builds the compressed files the site loads: styles.min.css and js/bundle.min.js.
# Edit the source files (styles.css, js/*.js), then run: sh build.sh
# Needs: npx (Node). Tools are fetched on first run.
set -e
cd "$(dirname "$0")"
JS="js/app.js js/clock.js js/backgrounds.js js/opacity-slider.js js/rounds-clip.js js/report-date-sync.js js/no-zoom.js js/offline.js js/skeleton.js js/schedule.js js/oil.js js/posts.js js/queue-sub.js js/backup.js js/admin-nav.js js/admin-self.js js/open-target.js js/tabbar.js js/pw-eye.js"
# app.js shares top-level names with the others, so it stays unwrapped; the rest are
# self-contained and wrapped so an error in one does not stop the others.
{ cat js/app.js; printf '\n;\n'
  for f in $JS; do [ "$f" = js/app.js ] && continue
    printf 'try{\n'; cat "$f"; printf '\n}catch(e){console.error("%s",e)}\n' "$f"; done
} > /tmp/bardahl-bundle.js
npx -y terser@5 /tmp/bardahl-bundle.js -c -m --ecma 2020 -o js/bundle.min.js
npx -y lightningcss-cli@1 --minify styles.css -o styles.min.css
ls -l js/bundle.min.js styles.min.css
