#!/usr/bin/env bash
# Builds the app without and with the change, and runs the same clean-up over the same made-up history in each.
set -euo pipefail
BASE=d7c5ba86eb86f84e92a245bee535856db27f66b6
I=src/core/integrations
SOURCES="$I/outsideDataFiles.ts $I/savedOutsideData.ts $I/outsideReads.ts src/core/storage/outsideDataScrub.ts"
export LAB_DIR="$RUNNER_TEMP/lab" LAB_AT; LAB_AT=$(node -p 'Date.now()'); mkdir -p "$LAB_DIR/out"; df -h "$LAB_DIR"
screen=(); if [ "$RUNNER_OS" = Linux ]; then screen=(env SCREEN=2560x1600x24 scripts/on-screen.sh); fi
for LAB_BUILD in before after; do
  if [ $LAB_BUILD = before ]; then git checkout -q $BASE -- $SOURCES; else git checkout -q HEAD -- $SOURCES; fi
  git diff --stat HEAD -- src | tail -1
  pnpm build > "$LAB_DIR/out/build-$LAB_BUILD.log" 2>&1 || { tail -30 "$LAB_DIR/out/build-$LAB_BUILD.log"; exit 1; }
  for LAB_MODE in hourly delete; do
    export LAB_BUILD LAB_MODE
    ${screen[@]+"${screen[@]}"} pnpm exec playwright test --config lab.config.ts || touch "$LAB_DIR/out/failed"
  done
done
node -e '
const { readFileSync, existsSync } = require("node:fs");
const read = (n) => existsSync(n) ? JSON.parse(readFileSync(n, "utf8")) : undefined;
for (const mode of ["hourly", "delete"]) {
  const [a, b] = ["before", "after"].map((n) => read(`${process.env.LAB_DIR}/out/${n}-${mode}.json`));
  for (const r of [a, b]) if (r) console.log("RESULT", JSON.stringify({ ...r, files: r.files.length, oldLeft: r.files.reduce((s, f) => s + f.old, 0), recentLeft: r.files.reduce((s, f) => s + f.recent, 0), oldHeld: r.files.reduce((s, f) => s + f.held.old, 0), recentHeld: r.files.reduce((s, f) => s + f.held.recent, 0) }));
  if (a && b) console.log("RESULT", mode, "every file the same, byte for byte and with the same time:", a.files.every((f, i) => f.sha256 === b.files[i].sha256 && f.mtimeMs === b.files[i].mtimeMs));
}'
[ ! -e "$LAB_DIR/out/failed" ]
