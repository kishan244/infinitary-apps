import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { CheckLineOffer } from "../../src/renderer/src/settings/UseInPlaceOf";
import { type ModelCheckOffer, useModelChecks } from "../../src/renderer/src/settings/modelChecks";
import { fakeBridge } from "./bridge";

// Issue 1367: Use in place of on an account's check line takes its button away
// with the offer. A key press must leave the keyboard on the row's ⋯ button,
// which stays put whether or not the board has redrawn, and a pointer press
// must not draw a ring.

const OFFER: ModelCheckOffer = {
  key: "anthropic-claude/claude-opus-5-6",
  olderKey: "anthropic-claude/claude-opus-5-5",
  model: "Claude Opus 5.6",
  older: "Claude Opus 5.5",
  levels: "hard",
};

/** The row as the account list draws it: its ⋯ button, then the check line under it. */
function Row({ offers }: { offers: readonly ModelCheckOffer[] }) {
  return (
    <div>
      <div data-account-row="claude">
        <span className="fm-subs-menu">
          <button type="button" aria-haspopup="menu">
            Row actions
          </button>
        </span>
      </div>
      <div data-model-check="claude">
        {offers.map((offer) => (
          <CheckLineOffer key={offer.key} accountId="claude" offer={offer} />
        ))}
      </div>
    </div>
  );
}

async function press(how: "key" | "pointer"): Promise<{ onMenu: boolean; ringed: boolean }> {
  const bridge = fakeBridge({
    "inf:models:use-in-place-of": { usingDefaults: false, byName: [], models: [] },
  });
  Object.defineProperty(window, "infinitary", { configurable: true, value: bridge.api });
  useModelChecks.setState({
    lines: { claude: { state: "done", outcome: "checked", text: "Checked", offers: [OFFER] } },
  });
  const mount = document.createElement("div");
  document.body.append(mount);
  const root = createRoot(mount);
  // The check line draws what the store holds, as the row does.
  const draw = () =>
    root.render(<Row offers={useModelChecks.getState().lines.claude?.offers ?? []} />);
  const unsubscribe = useModelChecks.subscribe(draw);
  try {
    draw();
    const button = await expect
      .poll(() => mount.querySelector<HTMLElement>("[data-model-check] button"))
      .toBeTruthy()
      .then(() => mount.querySelector<HTMLElement>("[data-model-check] button") as HTMLElement);
    if (how === "key") {
      button.focus();
      await userEvent.keyboard("{Enter}");
    } else {
      await userEvent.click(button);
    }
    await expect.poll(() => bridge.requests("inf:models:use-in-place-of").length).toBe(1);
    await expect.poll(() => mount.querySelector("[data-model-check] button")).toBeNull();
    const menu = mount.querySelector<HTMLElement>(".fm-subs-menu button") as HTMLElement;
    if (how === "key") await expect.poll(() => document.activeElement).toBe(menu);
    else await new Promise(requestAnimationFrame);
    return { onMenu: document.activeElement === menu, ringed: menu.matches(":focus-visible") };
  } finally {
    unsubscribe();
    root.unmount();
    mount.remove();
    useModelChecks.setState({ lines: {} });
  }
}

test("a key press on the check line's Use in place of leaves focus ringed on the row's ⋯ button", async () => {
  expect(await press("key")).toEqual({ onMenu: true, ringed: true });
});

test("a pointer press on the check line's Use in place of takes focus nowhere and draws no ring", async () => {
  expect(await press("pointer")).toEqual({ onMenu: false, ringed: false });
});
