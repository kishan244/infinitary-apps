import { ANTIGRAVITY_PROVIDER_ID } from "@shared/antigravity";
import { setComputerLocale } from "@shared/i18n/current";
import * as m from "@shared/i18n/messages.generated";
import type { ModelCheck } from "@shared/modelCheck";
import {
  BEDROCK_PROVIDER_ID,
  CLAUDE_PROVIDER_ID,
  CODEX_PROVIDER_ID,
  GROK_PROVIDER_ID,
} from "@shared/providers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_LINE_SHOWN_MS,
  checkModels,
  computerModelCheck,
  moveFromCheck,
  offersModelCheck,
  useModelChecks,
} from "./modelChecks";

/**
 * INF-8664's approved plan, part 3: "Check for new models in each account
 * row's menu ... It starts that account's read now and says 'Checked just
 * now' or why it failed ... It skips Bedrock, custom connections and rows of
 * computers that run work."
 */

const CLAUDE = { id: "acct_claude", providerId: CLAUDE_PROVIDER_ID };
const CUSTOM_PROVIDER_ID = "fm-custom-0123456789abcdef";

describe("which rows offer Check for new models", () => {
  it("offers it on a switched-on subscription, Antigravity included", () => {
    expect(offersModelCheck({ providerId: CLAUDE_PROVIDER_ID, enabled: true })).toBe(true);
    expect(offersModelCheck({ providerId: ANTIGRAVITY_PROVIDER_ID, enabled: true })).toBe(true);
    expect(offersModelCheck({ providerId: "openrouter", enabled: true })).toBe(true);
  });

  it("leaves it off Bedrock, custom connections and a paused account", () => {
    expect(offersModelCheck({ providerId: BEDROCK_PROVIDER_ID, enabled: true })).toBe(false);
    expect(offersModelCheck({ providerId: CUSTOM_PROVIDER_ID, enabled: true })).toBe(false);
    expect(offersModelCheck({ providerId: CLAUDE_PROVIDER_ID, enabled: false })).toBe(false);
  });

  // The approved plan's check on other computers: an older computer says to
  // update Infinitary there, and one that is not connected answers failed,
  // so its row still offers the check though the home knows no version of it.
  it("offers it on a computer that takes it or is away, and dims it on one in reach that predates it", () => {
    const account = { providerId: CLAUDE_PROVIDER_ID, enabled: true };
    const mbp = { who: "MacBook Pro" };
    expect(computerModelCheck({ ...mbp, reach: "in-reach", modelCheck: true }, account)).toEqual({
      on: true,
    });
    expect(computerModelCheck({ ...mbp, reach: "in-reach" }, account)).toEqual({
      off: m.viewModelCheckUpdateThere({ mac: "MacBook Pro" }),
    });
    expect(computerModelCheck({ ...mbp, reach: "out-of-reach" }, account)).toEqual({ on: true });
    expect(
      computerModelCheck({ ...mbp, reach: "out-of-reach" }, { ...account, enabled: false }),
    ).toBeNull();
  });
});

describe("the line a check leaves under its row", () => {
  let answer: (value: ModelCheck) => void;
  const check = vi.fn<(accountId: string) => Promise<ModelCheck>>();

  beforeEach(() => {
    vi.useFakeTimers();
    useModelChecks.setState({ lines: {} });
    check.mockReset();
    check.mockImplementation(
      () =>
        new Promise<ModelCheck>((resolve) => {
          answer = resolve;
        }),
    );
    vi.stubGlobal("window", { infinitary: { models: { check } } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says it is checking, then Checked just now, and is gone after a minute", async () => {
    const pressed = checkModels(CLAUDE);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toEqual({ state: "running" });
    answer({ outcome: "checked" });
    await pressed;
    expect(useModelChecks.getState().lines[CLAUDE.id]).toEqual({
      state: "done",
      outcome: "checked",
      text: "Checked just now",
    });
    vi.advanceTimersByTime(CHECK_LINE_SHOWN_MS - 1);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toBeUndefined();
  });

  it("starts one check for a second press while the first runs", async () => {
    const first = checkModels(CLAUDE);
    await checkModels(CLAUDE);
    answer({ outcome: "checked" });
    await first;
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("names the provider whose program is missing", async () => {
    const pressed = checkModels(CLAUDE);
    answer({ outcome: "missing" });
    await pressed;
    expect(useModelChecks.getState().lines[CLAUDE.id]).toMatchObject({
      outcome: "missing",
      text: "Not checked: Claude isn't installed on this computer.",
    });
  });

  // Intent: INF-12506's finding 1, which the captain chose to build: the
  // check "answers the version asked as, the catalog's date and any offered
  // model this version cannot run", shown in Settings → Intelligence; and
  // the captain's answer on its review, "Name models Pi leaves out on
  // purpose separately".
  it("names the Codex version asked as, the catalog's date, each offered model it cannot run and each that never runs with ChatGPT", async () => {
    setComputerLocale("en-US");
    const codex = { id: "acct_codex", providerId: CODEX_PROVIDER_ID };
    const pressed = checkModels(codex);
    answer({
      outcome: "checked",
      list: {
        clientVersion: "0.178.0",
        catalogAt: Date.parse("2026-12-11T12:00:00Z"),
        cannotRun: [{ id: "gpt-6.3-astra", name: "GPT-6.3-Astra" }, { id: "gpt-7-preview" }],
        failsWithChatGpt: [{ id: "gpt-5.5", name: "GPT-5.5" }],
      },
    });
    await pressed;
    expect(useModelChecks.getState().lines[codex.id]).toEqual({
      state: "done",
      outcome: "checked",
      text: "Checked just now as Codex 0.178.0",
      details: [
        "Infinitary's list of models it can run dates from Dec 11, 2026.",
        "This account also offers models Infinitary can't run yet: GPT-6.3-Astra and gpt-7-preview.",
        "This account also offers models that never run with a ChatGPT account: GPT-5.5.",
      ],
    });
    setComputerLocale(null);
  });

  // INF-16348's approved plan, part 2: "every check names the program
  // version that decides its list where one does (Codex today, Claude Code
  // added), names models carrying the board's new mark and where they sit,
  // or says no new models".
  it("names the Claude Code version asked as, and each new model with where it sits", async () => {
    setComputerLocale("en-US");
    const pressed = checkModels(CLAUDE);
    answer({
      outcome: "checked",
      list: {
        client: "claude-code",
        clientVersion: "2.1.330",
        newModels: [
          { id: "claude-opus-5-6", name: "Claude Opus 5.6", slots: [] },
          { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", slots: ["low", "medium"] },
        ],
      },
    });
    await pressed;
    expect(useModelChecks.getState().lines[CLAUDE.id]).toEqual({
      state: "done",
      outcome: "checked",
      text: "Checked just now as Claude Code 2.1.330",
      details: [
        "New: Claude Opus 5.6 - not in use until you give it a level.",
        "New: Claude Sonnet 5.6 - it takes normal and simple tasks.",
      ],
    });
    setComputerLocale(null);
  });

  it("says a Codex check found no new models before the catalog's date", async () => {
    setComputerLocale("en-US");
    const codex = { id: "acct_codex", providerId: CODEX_PROVIDER_ID };
    const pressed = checkModels(codex);
    answer({
      outcome: "checked",
      list: {
        client: "codex",
        clientVersion: "0.178.0",
        newModels: [],
        catalogAt: Date.parse("2026-12-11T12:00:00Z"),
        cannotRun: [],
      },
    });
    await pressed;
    expect(useModelChecks.getState().lines[codex.id]).toEqual({
      state: "done",
      outcome: "checked",
      text: "Checked just now as Codex 0.178.0",
      details: [
        "No new models.",
        "Infinitary's list of models it can run dates from Dec 11, 2026.",
      ],
    });
    setComputerLocale(null);
  });

  it("names no program for a provider whose list no program version decides", async () => {
    setComputerLocale("en-US");
    const grok = { id: "acct_grok", providerId: GROK_PROVIDER_ID };
    const pressed = checkModels(grok);
    answer({
      outcome: "checked",
      list: {
        newModels: [{ id: "grok-4.7", name: "Grok 4.7", slots: ["high"] }],
        catalogAt: Date.parse("2026-12-11T12:00:00Z"),
      },
    });
    await pressed;
    expect(useModelChecks.getState().lines[grok.id]).toEqual({
      state: "done",
      outcome: "checked",
      text: "Checked just now",
      details: [
        "New: Grok 4.7 - it takes hard tasks.",
        "Infinitary's list of models it can run dates from Dec 11, 2026.",
      ],
    });
    setComputerLocale(null);
  });

  it("tells a refused request in its own words, and in the failure's words when it has none", async () => {
    check.mockRejectedValueOnce(new Error("Update Infinitary on the MacBook before checking."));
    await checkModels(CLAUDE);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toMatchObject({
      outcome: "refused",
      text: "Update Infinitary on the MacBook before checking.",
    });

    useModelChecks.setState({ lines: {} });
    check.mockRejectedValueOnce(new Error(""));
    await checkModels(CLAUDE);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toMatchObject({
      outcome: "refused",
      text: "The check failed. It tries again on its own later.",
    });
  });
});

// Intent: issue 1367 ("Option to automatically follow the latest model version per
// tier"): the account's check line carries the same one-click move the Models board has,
// and says which levels moved or why nothing did.
describe("Use in place of on the check line", () => {
  const check = vi.fn<(accountId: string) => Promise<ModelCheck>>();
  const takeOverFrom = vi.fn<(key: string, olderKey: string) => Promise<unknown>>();
  const claudeCheck: ModelCheck = {
    outcome: "checked",
    list: {
      client: "claude-code",
      clientVersion: "2.1.358",
      newModels: [
        {
          id: "claude-opus-5-6",
          name: "Claude Opus 5.6",
          slots: [],
        },
        { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", slots: ["low"] },
      ],
      // Sonnet 5.6 carries no new mark, and is offered all the same.
      inPlaceOf: [
        {
          id: "claude-opus-5-6",
          name: "Claude Opus 5.6",
          replaces: [{ id: "claude-opus-5-5", name: "Claude Opus 5.5", slots: ["high", "medium"] }],
        },
        {
          id: "claude-sonnet-5-6",
          name: "Claude Sonnet 5.6",
          replaces: [{ id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", slots: ["medium"] }],
        },
      ],
    },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    useModelChecks.setState({ lines: {} });
    check.mockReset().mockResolvedValue(claudeCheck);
    takeOverFrom.mockReset().mockResolvedValue({});
    vi.stubGlobal("window", { infinitary: { models: { check, takeOverFrom } } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const line = (key = CLAUDE.id) => {
    const found = useModelChecks.getState().lines[key];
    if (found?.state !== "done") throw new Error("the check line is not done");
    return found;
  };

  it("offers each older version a new model could take the levels of, and nothing for a model with none", async () => {
    await checkModels(CLAUDE);
    expect(line().offers).toEqual([
      {
        key: "anthropic-claude/claude-opus-5-6",
        olderKey: "anthropic-claude/claude-opus-5-5",
        model: "Claude Opus 5.6",
        older: "Claude Opus 5.5",
        levels: "hard and normal tasks",
      },
      {
        key: "anthropic-claude/claude-sonnet-5-6",
        olderKey: "anthropic-claude/claude-sonnet-5-5",
        model: "Claude Sonnet 5.6",
        older: "Claude Sonnet 5.5",
        levels: "normal tasks",
      },
    ]);
  });

  // The approved plan: the move works "for models served on another computer".
  it("moves from the line of a row on a computer that runs work", async () => {
    await checkModels(CLAUDE, "studio");
    const key = `${CLAUDE.id}@studio`;
    const offer = line(key).offers?.[0];
    if (!offer) throw new Error("no offer");
    await moveFromCheck(offer);
    expect(takeOverFrom).toHaveBeenCalledWith(
      "anthropic-claude/claude-opus-5-6",
      "anthropic-claude/claude-opus-5-5",
    );
    expect(line(key).details).toContain(
      "Claude Opus 5.6 now takes hard and normal tasks from Claude Opus 5.5.",
    );
  });

  it("sends the pair, then says which levels moved and takes the offer off the line", async () => {
    await checkModels(CLAUDE);
    const offer = line().offers?.[0];
    if (!offer) throw new Error("no offer");
    // The check's own timer has a second left when the person presses.
    vi.advanceTimersByTime(CHECK_LINE_SHOWN_MS - 1000);
    await moveFromCheck(offer);
    expect(takeOverFrom).toHaveBeenCalledWith(
      "anthropic-claude/claude-opus-5-6",
      "anthropic-claude/claude-opus-5-5",
    );
    expect(line().offers?.map((left) => left.model)).toEqual(["Claude Sonnet 5.6"]);
    expect(line().details).toContain(
      "Claude Opus 5.6 now takes hard and normal tasks from Claude Opus 5.5.",
    );
    // The line goes a minute after the move, not a minute after the check.
    vi.advanceTimersByTime(1000);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toBeDefined();
    vi.advanceTimersByTime(CHECK_LINE_SHOWN_MS - 1000);
    expect(useModelChecks.getState().lines[CLAUDE.id]).toBeUndefined();
  });

  it("sends the pair once when the button is pressed twice before the board answers", async () => {
    await checkModels(CLAUDE);
    const offer = line().offers?.[0];
    if (!offer) throw new Error("no offer");
    await Promise.all([moveFromCheck(offer), moveFromCheck(offer)]);
    expect(takeOverFrom).toHaveBeenCalledTimes(1);
    expect(line().details?.filter((detail) => detail.includes("now takes"))).toHaveLength(1);
  });

  it("says why when the board refused the pair, in the refusal's own words", async () => {
    await checkModels(CLAUDE);
    const offer = line().offers?.[0];
    if (!offer) throw new Error("no offer");
    takeOverFrom.mockRejectedValueOnce(new Error("Reopen Settings to try again."));
    await moveFromCheck(offer);
    expect(line().details).toContain("Reopen Settings to try again.");
    expect(line().offers?.map((left) => left.model)).toEqual(["Claude Sonnet 5.6"]);
  });
});
