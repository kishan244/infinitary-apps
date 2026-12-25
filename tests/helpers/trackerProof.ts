import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADDING_ENGINE, HARBOUR_LIBRARY } from "./cardLibraryFixture.ts";

/**
 * A throwaway proof, never merged: one card whose own code runs MediaPipe's face, hand and body models on still
 * pictures, and one that brings a library and names no binary file. The published package, models and two of its own
 * test pictures come from their publishers and must match these hashes; the face is a drawing.
 */
const PACKAGE = "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.5.0.tgz";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const PICTURES = "https://storage.googleapis.com/mediapipe-assets";
const FILES: Record<string, { from: string; sha256: string }> = {
  "vision_bundle.js": { from: "package/vision_bundle.js", sha256: "75fe3a1338859a4537546104d5eceaaab01ccbb3fe85323d9667cdcd8dd3c47f" },
  "vision_wasm_internal.js": { from: "package/wasm/vision_wasm_internal.js", sha256: "67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4" },
  "vision_wasm_internal.wasm": { from: "package/wasm/vision_wasm_internal.wasm", sha256: "19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122" },
  "face_landmarker.task": { from: `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff" },
  "hand_landmarker.task": { from: `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1" },
  "pose_landmarker_lite.task": { from: `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`, sha256: "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a" },
  "right_hands.jpg": { from: `${PICTURES}/right_hands.jpg`, sha256: "4b5134daa4cb60465535239535f9f74c2842aba3aa5fd30bf04ef5678f93d87f" },
  "pose.jpg": { from: `${PICTURES}/pose.jpg`, sha256: "c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b" },
};

async function download(address: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(address, { signal: AbortSignal.timeout(120_000) });
      if (!answer.ok) throw new Error(`${address} answered ${answer.status}`);
      return Buffer.from(await answer.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

/** Every file the tracker card names, by its file name, each checked against its hash. */
export async function trackerFiles(): Promise<Map<string, Buffer>> {
  const folder = mkdtempSync(join(tmpdir(), "tracker-files-"));
  writeFileSync(join(folder, "package.tgz"), await download(PACKAGE));
  mkdirSync(join(folder, "unpacked"));
  execFileSync("tar", ["xzf", join(folder, "package.tgz"), "-C", join(folder, "unpacked")]);
  const files = new Map<string, Buffer>();
  for (const [name, { from, sha256 }] of Object.entries(FILES)) {
    const bytes = from.startsWith("https:") ? await download(from) : readFileSync(join(folder, "unpacked", from));
    const found = createHash("sha256").update(bytes).digest("hex");
    if (found !== sha256) throw new Error(`${name} has the hash ${found}, not ${sha256}`);
    files.set(name, bytes);
  }
  files.set("drawn-face.jpg", readFileSync(join(import.meta.dirname, "../fixtures/drawn-face.jpg")));
  files.set("harbour.js", Buffer.from(HARBOUR_LIBRARY));
  return files;
}

const SCRIPT = String.raw`(async function () {
  var status = document.querySelector("[role=status]");
  var loader = self.ModuleFactory;
  var bytes = function (id) { return inf.bytes(document.getElementById(id).getAttribute("src")); };
  var tick = function () { return new Promise(function (r) { requestAnimationFrame(r); }); };
  var engine = await WebAssembly.compile(await bytes("engine"));
  var out = [];
  async function track(name, Kind, options, read) {
    status.textContent = "loading the " + name + " model";
    var began = performance.now();
    self.ModuleFactory = loader;
    self.Module = { instantiateWasm: function (imports, done) {
      WebAssembly.instantiate(engine, imports).then(function (made) { done(made, engine); });
      return {};
    } };
    var base = { modelAssetBuffer: new Uint8Array(await bytes(name + "-model")), delegate: "CPU" };
    var tracker = await Kind.createFromOptions({ wasmLoaderPath: "", wasmBinaryPath: "engine.wasm" },
      Object.assign({ baseOptions: base, runningMode: "VIDEO" }, options));
    var ready = Math.round(performance.now() - began);
    var picture = await createImageBitmap(new Blob([await bytes(name + "-picture")], { type: "image/jpeg" }));
    var canvas = document.getElementById(name + "-canvas");
    var scale = 210 / picture.height;
    canvas.width = Math.round(picture.width * scale); canvas.height = 210;
    var pen = canvas.getContext("2d");
    var times = [], found = [];
    for (var i = 0; i < 40; i++) {
      await tick();
      var start = performance.now();
      found = read(tracker.detectForVideo(picture, Math.round(start) + i));
      times.push(performance.now() - start);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      pen.fillStyle = "#19e07a";
      found.forEach(function (points) { points.forEach(function (p) {
        var size = points.length > 100 ? 1 : 2.5;
        pen.beginPath(); pen.arc(p.x * canvas.width, p.y * canvas.height, size, 0, 7); pen.fill();
      }); });
    }
    tracker.close();
    times = times.slice(5).sort(function (a, b) { return a - b; });
    var one = { name: name, found: found.length, points: found[0] ? found[0].length : 0, readyMs: ready,
      medianMs: +times[17].toFixed(1), slowestMs: +times[34].toFixed(1), first: found[0] ? { x: +found[0][0].x.toFixed(3), y: +found[0][0].y.toFixed(3) } : null };
    out.push(one);
    document.getElementById(name + "-line").textContent = one.found + " found, " + one.points + " points, " + one.medianMs + " ms a picture, ready in " + one.readyMs + " ms";
  }
  await track("face", Vision.FaceLandmarker, { numFaces: 1 }, function (r) { return r.faceLandmarks; });
  await track("hand", Vision.HandLandmarker, { numHands: 2 }, function (r) { return r.landmarks; });
  await track("body", Vision.PoseLandmarker, { numPoses: 1 }, function (r) { return r.landmarks; });
  var broken = [];
  document.addEventListener("securitypolicyviolation", function (event) { broken.push([event.blockedURI, event.effectiveDirective]); });
  async function tried(name, blocked, way) {
    var outcome;
    try { outcome = await Promise.race([way(), new Promise(function (r) { setTimeout(r, 5000, "no answer"); })]); } catch (error) { outcome = "refused"; }
    for (var wait = 0; wait < 5; wait++) await tick();
    var rule = broken.find(function (one) { return blocked && one[0].indexOf(blocked) >= 0; });
    told.push(name + " " + outcome + (rule ? " (" + rule[1] + ")" : ""));
  }
  var told = [];
  await tried("other file", "", async function () {
    await inf.bytes(document.getElementById("engine").getAttribute("src").replace(/[0-9a-f]{32}/, "0".repeat(32)));
    return "answered";
  });
  await tried("network", "example.com/refused", async function () { await fetch("https://example.com/refused"); return "reached"; });
  await tried("eval", "eval", function () { return (0, eval)("'ran'"); });
  await tried("worker", "blob", function () { return new Promise(function (resolve) {
    var made = new Worker(URL.createObjectURL(new Blob(["postMessage('ran')"], { type: "text/javascript" })));
    made.onmessage = function (event) { resolve(event.data); };
    made.onerror = function () { resolve("refused"); };
  }); });
  await tried("script by address", "example.com/app.js", function () { return new Promise(function (resolve) {
    var made = document.createElement("script");
    made.onload = function () { resolve("loaded"); };
    made.onerror = function () { resolve("refused"); };
    made.src = "https://example.com/app.js";
    document.body.appendChild(made);
  }); });
  var own = broken.filter(function (one) { return /^https:/.test(one[0]) && one[0].indexOf("example.com") < 0; });
  if (own.length) told.push("the tracker's own call to " + new URL(own[0][0]).host + " refused (" + own[0][1] + ")");
  document.getElementById("refusals").textContent = told.join("; ");
  status.setAttribute("data-out", JSON.stringify(out));
  status.textContent = "tracked a face, hands and a body";
})().catch(function (error) { document.querySelector("[role=status]").textContent = "failed: " + (error && error.message || error); });`;

const cell = (name: string, title: string) =>
  `<figure aria-label="${title}" style="margin:0"><canvas id="${name}-canvas" height="210"></canvas><figcaption><strong>${title}</strong><br><span id="${name}-line">waiting</span></figcaption></figure>`;

export const TRACKER_TITLE = "Three trackers inside one card";
export const TRACKER_DONE = "tracked a face, hands and a body";

/** The tracker card's body; `at` gives the address or path each file is named by. */
export function trackerBody(at: (name: string) => string): string {
  const file = (id: string, name: string) =>
    `<script type="application/octet-stream" id="${id}" src="${at(name)}"></script>`;
  return (
    "<p>This card's own code finds a face, two hands and a body in three pictures.</p>" +
    '<p role="status">starting</p>' +
    `<div style="display:flex;flex-wrap:wrap;gap:16px">${cell("face", "Face")}${cell("hand", "Hands")}${cell("body", "Body")}</div>` +
    '<p id="refusals">not tried yet</p>' +
    `<script src="${at("vision_wasm_internal.js")}"></script><script src="${at("vision_bundle.js")}"></script>` +
    file("engine", "vision_wasm_internal.wasm") +
    file("face-model", "face_landmarker.task") +
    file("hand-model", "hand_landmarker.task") +
    file("body-model", "pose_landmarker_lite.task") +
    file("face-picture", "drawn-face.jpg") +
    file("hand-picture", "right_hands.jpg") +
    file("body-picture", "pose.jpg") +
    `<script>${SCRIPT}</script>`
  );
}

export const LIBRARY_ONLY_TITLE = "A library and no engine";
export const LIBRARY_ONLY_DONE = "library ran, WebAssembly refused";

/** The second card: the library runs, and the engine's bytes ride its script, so only the page's policy refuses them. */
export function libraryOnlyBody(at: (name: string) => string): string {
  return (
    '<p>This card names no binary file.</p><p role="status">starting</p>' +
    `<script src="${at("harbour.js")}"></script><script>(async function () {
  var told = typeof Harbour.start === "function" ? "library ran" : "library missing";
  try { told += ", WebAssembly answered " + (await Harbour.start(new Uint8Array(${JSON.stringify([...ADDING_ENGINE])}))).add(2, 3); }
  catch (error) { told += ", WebAssembly refused"; }
  document.querySelector("[role=status]").textContent = told;
})();</script>`
  );
}
