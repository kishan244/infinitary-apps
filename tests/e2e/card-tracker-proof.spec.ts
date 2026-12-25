import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { cpus, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  LIBRARY_ONLY_DONE,
  LIBRARY_ONLY_TITLE,
  libraryOnlyBody,
  TRACKER_DONE,
  TRACKER_TITLE,
  trackerBody,
  trackerFiles,
} from "../helpers/trackerProof";
import { shellJobsRunning } from "./browserScript";
import { cardBody } from "./frames";
import { launchApp } from "./launch";
import { type Scenario, SPAWN_PROMPT_MARKER } from "./mockProvider";
import { promptInput } from "./prompt";
import { calledTool } from "./providerRequest";
import { showCard, shownCard } from "./stack";

/** A throwaway proof, never merged: MediaPipe's three trackers run inside a card on this computer, with their times. */
const MARKER = "show the three trackers";
const OUT = process.env.TRACKER_OUT ?? mkdtempSync(join(tmpdir(), "tracker-out-"));

test("a card's own trackers find a face, hands and a body", async () => {
  test.setTimeout(420_000);
  mkdirSync(OUT, { recursive: true });
  const folder = mkdtempSync(join(tmpdir(), "tracker-card-"));
  const files = await trackerFiles();
  for (const [name, bytes] of files) writeFileSync(join(folder, name), bytes);
  const at = (name: string) => `shots/${name}`;
  const trackers: Scenario =
    () =>
    ({ body, isFirstmate, wantsStream }) => {
      if (isFirstmate || !wantsStream || !body.includes(MARKER)) return undefined;
      if (!calledTool(body, "bash"))
        return { calls: [{ name: "bash", args: { command: `mkdir -p shots && cp '${folder}'/* shots/` } }] };
      if (shellJobsRunning(body)) return { text: "The files are still being copied." };
      if (!calledTool(body, "emit_card"))
        return {
          calls: [
            { name: "emit_card", args: { title: TRACKER_TITLE, body: trackerBody(at) } },
            { name: "emit_card", args: { title: LIBRARY_ONLY_TITLE, body: libraryOnlyBody(at) } },
          ],
        };
      return undefined;
    };
  const lines = [
    `computer: ${process.platform} ${process.arch}, ${cpus().length} processors (${cpus()[0]?.model.trim()}), ${Math.round(totalmem() / 2 ** 30)} GB memory`,
    `files: ${[...files].map(([name, bytes]) => `${name} ${bytes.length} bytes`).join(", ")}`,
  ];
  const app = await launchApp({ withMockProvider: true, scenarios: [trackers] });
  try {
    const { page } = app;
    const input = promptInput(page);
    await input.click();
    await input.fill(`${SPAWN_PROMPT_MARKER} ${MARKER}`);
    await input.press("Enter");
    await expect(() => showCard(page, TRACKER_TITLE)).toPass({ timeout: 90_000 });
    const body = cardBody(page, TRACKER_TITLE);
    const status = body.getByRole("status");
    await expect(status).toHaveText(/^(tracked|failed)/, { timeout: 240_000 });
    lines.push(`tracker card: ${await status.textContent()}`);
    const read = await status.getAttribute("data-out");
    const found = JSON.parse(read ?? "[]");
    for (const one of found)
      lines.push(
        `${one.name}: ${one.found} found, ${one.points} points, model loaded in ${one.readyMs} ms, ${one.medianMs} ms for a picture (slowest ${one.slowestMs} ms), first point ${JSON.stringify(one.first)}`,
      );
    const refusals = (await body.locator("#refusals").textContent()) ?? "";
    lines.push(`refused in the tracker card: ${refusals}`);
    await shownCard(page, TRACKER_TITLE).screenshot({ path: join(OUT, "tracker-card.png") });
    await page.screenshot({ path: join(OUT, "tracker-window.png") });
    await showCard(page, LIBRARY_ONLY_TITLE);
    const second = cardBody(page, LIBRARY_ONLY_TITLE).getByRole("status");
    await expect(second).not.toHaveText("starting", { timeout: 20_000 });
    lines.push(`second card, naming no binary file: ${await second.textContent()}`);
    await shownCard(page, LIBRARY_ONLY_TITLE).screenshot({ path: join(OUT, "library-only-card.png") });
    expect(lines[2]).toBe(`tracker card: ${TRACKER_DONE}`);
    expect(found).toMatchObject([
      { name: "face", found: 1, points: 478 },
      { name: "hand", found: 2, points: 21 },
      { name: "body", found: 1, points: 33 },
    ]);
    expect(refusals.split("; ").slice(0, 5)).toEqual([
      "other file refused",
      "network refused (connect-src)",
      "eval refused (script-src)",
      "worker refused (worker-src)",
      "script by address refused (script-src-elem)",
    ]);
    expect(await second.textContent()).toBe(LIBRARY_ONLY_DONE);
  } finally {
    const words = `${lines.join("\n")}\n`;
    writeFileSync(join(OUT, "tracker-transcript.txt"), words);
    console.log(`\n--- tracker proof ---\n${words}--- end of tracker proof ---`);
    await app.close();
  }
});
