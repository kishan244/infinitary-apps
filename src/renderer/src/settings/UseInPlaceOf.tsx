import * as m from "@shared/i18n/messages.generated";
import { offeringKey, type SlotModelView } from "@shared/modelSlots";
import { useState } from "react";
import { Button } from "../design";
import { focusWithRing } from "../design/focus";
import { levelList } from "./levelDrops";
import { type ModelCheckOffer, moveFromCheck } from "./modelChecks";

/**
 * "Use in place of": a new model's one click that puts it in every level an
 * older version of its family sits in and takes the older one out. One
 * button per older version the model replaces (docs/model-lists.md, "Use in
 * place of"). The board's write path shows a refusal, so a refused click
 * only re-enables the button.
 */
export function UseInPlaceOf({
  model,
  onUse,
  layout,
}: {
  model: SlotModelView;
  /** `byKey`: a key press made it, so focus lands ringed when the button goes. */
  onUse?: (key: string, olderKey: string, byKey: boolean) => Promise<boolean>;
  /** A note beside the button in the model's panel, or the button alone next to a pill. */
  layout: "pill" | "panel";
}) {
  const [saving, setSaving] = useState<string | null>(null);
  if (!onUse || !model.replaces?.length) return null;
  const use = async (olderKey: string, byKey: boolean) => {
    if (saving) return;
    setSaving(olderKey);
    try {
      await onUse(offeringKey(model), olderKey, byKey);
    } finally {
      setSaving(null);
    }
  };
  return (
    <>
      {model.replaces.map((older) => {
        const olderKey = `${model.provider}/${older.id}`;
        const button = (
          <Button
            key={olderKey}
            variant={layout === "panel" ? "secondary" : "ghost"}
            size="sm"
            disabled={saving !== null}
            aria-busy={saving === olderKey}
            aria-label={m.settingsLevelsUseInPlaceOfLabel({
              model: model.label,
              older: older.label,
            })}
            data-use-in-place-of={olderKey}
            // A click made by Enter or Space has no pointer press, so its detail is 0.
            onClick={(event) => void use(olderKey, event.detail === 0)}
          >
            {m.settingsLevelsUseInPlaceOf({ older: older.label })}
          </Button>
        );
        return layout === "pill" ? (
          <span key={olderKey}>{button}</span>
        ) : (
          <div key={olderKey} className="fm-models-panel-row">
            <div>
              <span>{m.settingsLevelsUseInPlaceOf({ older: older.label })}</span>
              <span>
                {m.settingsLevelsUseInPlaceOfNote({
                  model: model.label,
                  older: older.label,
                  levels: levelList(older.slots),
                })}
              </span>
            </div>
            {button}
          </div>
        );
      })}
    </>
  );
}

/** A model's pill name on the Models board, where focus goes once Use in place of has moved it. */
export function modelPillName(key: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[data-models-board] [data-model-row="${CSS.escape(key)}"] > .fm-models-chip-name`,
  );
}

/** Gives the model's pill the focus a pressed button left behind, ringed when a key pressed it. */
export function focusModelPill(key: string, ring: boolean): void {
  const name = modelPillName(key);
  if (!name) return;
  if (ring) focusWithRing(name);
  else name.focus();
}

/**
 * One offer on an account's check line. The press takes the button away with
 * the offer, so a key press hands focus on to the model's pill on the board,
 * where the model now sits; the button waits while its request is out.
 */
export function CheckLineOffer({
  accountId,
  offer,
}: {
  accountId: string;
  offer: ModelCheckOffer;
}) {
  const [moving, setMoving] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={moving}
      aria-busy={moving}
      aria-label={m.settingsLevelsUseInPlaceOfLabel({ model: offer.model, older: offer.older })}
      onClick={async (event) => {
        const byKey = event.detail === 0;
        setMoving(true);
        await moveFromCheck(accountId, offer);
        setMoving(false);
        if (!byKey) return;
        // The board redraws once the line has, so the pill is looked up after both.
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (!active || active === document.body || !active.isConnected) {
            focusModelPill(offer.key, true);
          }
        });
      }}
    >
      {m.settingsLevelsUseInPlaceOf({ older: offer.older })}
    </Button>
  );
}
