import type { AccountView } from "@shared/accounts";
import * as m from "@shared/i18n/messages.generated";
import type { ProviderView } from "@shared/providers";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { type AccountActions, AccountGroup } from "../../src/renderer/src/settings/AccountGroup";
import { HOME_GROUP } from "../../src/renderer/src/settings/accountArrival";
import { type ModelCheckOffer, useModelChecks } from "../../src/renderer/src/settings/modelChecks";
import { fakeBridge } from "./bridge";

// Issue 1367: Use in place of on an account's check line takes its button away
// with the offer. A key press must leave the keyboard on the account row's own
// menu button, which stays put whether or not the board has redrawn, and a
// pointer press must not draw a ring. The row is the real one, so a change to
// its menu or check line shows here.

const CLAUDE: AccountView = {
  id: "claude",
  providerId: "anthropic-claude",
  kind: "subscription_oauth",
  label: "dev@example.com",
  identity: "dev@example.com",
  enabled: true,
  connected: true,
  pinned: false,
  createdAt: 1,
  claudeLogin: "terminal",
};
const PROVIDERS: ProviderView[] = [
  {
    id: "anthropic-claude",
    name: "Claude",
    tier: "subscription",
    authTypes: ["oauth"],
    connected: true,
    billedPerToken: false,
  },
];
const OFFER: ModelCheckOffer = {
  key: "anthropic-claude/claude-opus-5-6",
  olderKey: "anthropic-claude/claude-opus-5-5",
  model: "Claude Opus 5.6",
  older: "Claude Opus 5.5",
  levels: "hard",
};

const done = () => Promise.resolve();
const ACTIONS: AccountActions = {
  signIn: done,
  add: done,
  answer: () => {},
  cancel: () => {},
  close: () => {},
  newCode: done,
  rename: done,
  setEnabled: done,
  pin: done,
  keepGoing: done,
  remove: done,
  savedReset: () => {},
  savedResets: () => {},
  offerUseOn: () => ({ projects: [], onSave: done }),
  checkReader: () => Promise.reject(new Error("no allowance reader in this test")),
  saveReader: done,
};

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
  // The row draws the check line the store holds, as Settings does.
  const draw = () => {
    const line = useModelChecks.getState().lines.claude;
    root.render(
      <AccountGroup
        group={HOME_GROUP}
        accounts={[CLAUDE]}
        providers={PROVIDERS}
        quotaRow={() => undefined}
        flows={[]}
        busyProviderId={null}
        actions={ACTIONS}
        extras={() => ({ ...(line ? { modelCheck: line } : {}) })}
        foot={{ providers: PROVIDERS }}
      />,
    );
  };
  const unsubscribe = useModelChecks.subscribe(draw);
  const offerButton = () => mount.querySelector<HTMLElement>("[data-model-check] button");
  try {
    draw();
    await expect.poll(offerButton).not.toBeNull();
    const button = offerButton() as HTMLElement;
    if (how === "key") {
      button.focus();
      await userEvent.keyboard("{Enter}");
    } else {
      await userEvent.click(button);
    }
    await expect.poll(() => bridge.requests("inf:models:use-in-place-of").length).toBe(1);
    await expect.poll(offerButton).toBeNull();
    const menu = mount.querySelector<HTMLElement>(
      `[aria-label="${m.settingsSubscriptionsRowActions({ account: CLAUDE.label })}"]`,
    );
    if (!menu) throw new Error("The account row has no actions menu button");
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

test("a key press on the check line's Use in place of leaves focus ringed on the row's actions button", async () => {
  expect(await press("key")).toEqual({ onMenu: true, ringed: true });
});

test("a pointer press on the check line's Use in place of takes focus nowhere and draws no ring", async () => {
  expect(await press("pointer")).toEqual({ onMenu: false, ringed: false });
});
