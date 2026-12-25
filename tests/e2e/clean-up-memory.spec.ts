import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  createReadStream,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { fencedAnswer } from "../../src/shared/outsideData";
import { launchApp } from "./launch";

// One clean-up of words from outside over a long history of made-up conversations, timed and
// sampled in the built app. The same seed writes the same files for every build.
const LAB = process.env.LAB_DIR as string;
const BUILD = process.env.LAB_BUILD as string;
const MODE = process.env.LAB_MODE as "hourly" | "delete";
const AT = Number(process.env.LAB_AT);
const DAY = 86_400_000;
const MB = 1_000_000;
const SESSIONS = [290, 250, 220, 200, 190, 180, 150, 120];

let seed = 17;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const WORDS =
  "the invoice for October shoot is attached please review before Friday and send the signed copy to Lena build passed on branch theme toggle settings keyboard export draft résumé 請求書 🧾 path/to/file.ts:42 {\"ok\":true}".split(
    " ",
  );
const text = (length: number) => {
  const out: string[] = [];
  for (let n = 0; n < length; ) {
    const word = WORDS[Math.floor(random() * WORDS.length)] ?? "";
    out.push(word);
    n += word.length + 1;
  }
  return out.join(" ");
};

type Written = { file: string; old: number; recent: number };

/** One saved conversation: replies and tool results, one in 400 of them an answer from Gmail. */
function writeConversation(file: string, id: string, megabytes: number, holdsOld: boolean): Written {
  const pool = Array.from({ length: 64 }, () => text(2_000 + Math.floor(random() * 30_000)));
  const out = openSync(file, "w", 0o600);
  const done: Written = { file, old: 0, recent: 0 };
  let batch: string[] = [];
  let held = 0;
  let total = 0;
  for (let n = 0; total < megabytes * MB; n += 1) {
    const old = n % 800 === 399 && holdsOld;
    const recent = n % 800 === 799;
    let content = pool[Math.floor(random() * pool.length)] ?? "";
    if (old || recent) {
      const at = old ? AT - 40 * DAY : AT - 2 * DAY;
      const value = createHash("sha256").update(`${id}${n}`).digest("hex").slice(0, 16);
      const words = `Subject: ${old ? "old" : "recent"}-invoice-${n}\n${content.slice(0, 1_500)}`;
      content = fencedAnswer(words, { label: "google-data", value, at });
      if (old) done.old += 1;
      else done.recent += 1;
    }
    const line = `${JSON.stringify({
      type: n % 2 ? "user" : "assistant",
      sessionId: id,
      uuid: `${id.slice(0, 24)}${String(n).padStart(12, "0")}`,
      timestamp: new Date(AT - 45 * DAY + n * 1000).toISOString(),
      message:
        n % 2
          ? { role: "user", content: [{ type: "tool_result", tool_use_id: `t${n}`, content }] }
          : { role: "assistant", content: [{ type: "text", text: content }] },
    })}\n`;
    batch.push(line);
    const bytes = Buffer.byteLength(line);
    held += bytes;
    total += bytes;
    if (held > 8 * MB) {
      writeSync(out, batch.join(""));
      batch = [];
      held = 0;
    }
  }
  writeSync(out, batch.join(""));
  closeSync(out);
  utimesSync(file, new Date(AT - DAY), new Date(AT - DAY));
  return done;
}

async function facts(file: string) {
  const hash = createHash("sha256");
  const seen = { old: 0, recent: 0 };
  let tail = "";
  for await (const piece of createReadStream(file, { highWaterMark: 4 << 20 })) {
    hash.update(piece as Buffer);
    const here = tail + (piece as Buffer).toString("latin1");
    // A match counts in the piece it ends in.
    seen.old += here.split("old-invoice-").length - tail.split("old-invoice-").length;
    seen.recent += here.split("recent-invoice-").length - tail.split("recent-invoice-").length;
    tail = here.slice(-16);
  }
  return { ...seen, sha256: hash.digest("hex"), mtimeMs: statSync(file).mtimeMs };
}

test("one clean-up over a long history", async () => {
  test.setTimeout(900_000);
  const ud = join(LAB, "ud");
  const home = join(LAB, "home");
  const own = join(ud, "firstmate", "claude");
  const client = join(home, ".claude", "projects", "-work-home");
  for (const dir of [ud, home]) rmSync(dir, { recursive: true, force: true });
  for (const dir of [own, client]) mkdirSync(dir, { recursive: true });
  const written: Written[] = [];
  for (const [index, megabytes] of SESSIONS.entries()) {
    const id = `5a1d2c3e-0f00-4bcd-8e11-2a6f0c9d7b1${index}`;
    // The app keeps its own copy of each conversation the client saves.
    const from = seed;
    for (const dir of [own, client]) {
      seed = from;
      written.push(writeConversation(join(dir, `${id}.jsonl`), id, megabytes, index % 4 === 1));
    }
  }
  const before = await Promise.all(written.map(({ file }) => facts(file)));
  for (const [index, file] of written.entries())
    expect({ old: before[index]?.old, recent: before[index]?.recent }).toEqual({
      old: file.old,
      recent: file.recent,
    });
  mkdirSync(join(ud, "integrations"), { recursive: true, mode: 0o700 });
  const ledger = join(ud, "integrations", "outside-reads.json");
  writeFileSync(
    ledger,
    JSON.stringify({
      deleteBefore: MODE === "delete" ? AT : null,
      deleteBeforeOf: {},
      hours: { firstmate: [0] },
      files: {},
    }),
    { mode: 0o600 },
  );
  const launched = await launchApp({
    userDataDir: ud,
    homeDir: home,
    withMockProvider: true,
    env: {
      INFINITARY_TICK_PERIOD_MS: "20000",
      INFINITARY_GOOGLE_CLIENT_ID: "stand-in",
      INFINITARY_GOOGLE_CLIENT_SECRET: "stand-in",
      INFINITARY_GOOGLE_URL: "http://127.0.0.1:1",
    },
  });
  const pid = launched.app.process().pid as number;
  const track = join(LAB, "out", `${BUILD}-${MODE}.csv`);
  const sampler = spawn("python3", ["sample-memory.py", String(pid), track], { stdio: "inherit" });
  const started = Date.now();
  const left = () => "firstmate" in JSON.parse(readFileSync(ledger, "utf8")).hours;
  while (left() && Date.now() - started < 400_000) await new Promise((r) => setTimeout(r, 100));
  const done = Date.now();
  const finished = !left();
  await new Promise((r) => setTimeout(r, 8_000));
  await launched.close();
  sampler.kill();
  const after = await Promise.all(written.map(({ file }) => facts(file)));
  const track_ = readFileSync(track, "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split(",").map(Number));
  const peak = Math.max(...track_.map(([, mb = 0]) => mb));
  // Before the pass: the first ticker's 20 s, once the app has settled.
  const settled = track_.filter(([at = 0]) => at * 1000 > started + 6_000 && at * 1000 < started + 14_000);
  const idle = settled.map(([, mb = 0]) => mb).sort((a, b) => a - b)[settled.length >> 1];
  const result = {
    build: BUILD,
    mode: MODE,
    finished,
    seconds: (done - started) / 1000,
    megabytes: written.reduce((sum, { file }) => sum + statSync(file).size, 0) / MB,
    idle,
    peak,
    changed: after.filter((file, index) => file.sha256 !== before[index]?.sha256).length,
    files: after.map((file, index) => ({ ...file, held: written[index] && { old: written[index].old, recent: written[index].recent } })),
  };
  writeFileSync(join(LAB, "out", `${BUILD}-${MODE}.json`), JSON.stringify(result, null, 1));
  for (const dir of [ud, home]) rmSync(dir, { recursive: true, force: true });
  execFileSync("df", ["-h", LAB], { stdio: "inherit" });
  expect(finished).toBe(true);
});
