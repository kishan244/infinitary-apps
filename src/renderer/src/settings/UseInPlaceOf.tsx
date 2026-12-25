import * as m from "@shared/i18n/messages.generated";
import { offeringKey, type SlotModelView } from "@shared/modelSlots";
import { useState } from "react";
import { Button } from "../design";
import { levelList } from "./levelDrops";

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
  onUse?: (key: string, olderKey: string) => Promise<boolean>;
  /** A note beside the button in the model's panel, or the button alone next to a pill. */
  layout: "pill" | "panel";
}) {
  const [saving, setSaving] = useState<string | null>(null);
  if (!onUse || !model.replaces?.length) return null;
  const use = async (olderKey: string) => {
    if (saving) return;
    setSaving(olderKey);
    try {
      await onUse(offeringKey(model), olderKey);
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
            variant={layout === "panel" ? "secondary" : "ghost"}
            size="sm"
            disabled={saving !== null}
            aria-busy={saving === olderKey}
            aria-label={m.settingsLevelsUseInPlaceOfLabel({
              model: model.label,
              older: older.label,
            })}
            data-use-in-place-of={olderKey}
            onClick={() => void use(olderKey)}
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
