import { z } from "zod";
import type { ActionLine } from "./actionLine";
import { inLanguage } from "./i18n/current";
import { formatList } from "./i18n/format";
import { SOURCE_LANGUAGE } from "./i18n/languages";
import { levelName } from "./levelWords";
import { type ModelSlotsView, offeringKey, SLOTS } from "./modelSlots";

/**
 * The catalog line for Use in place of (docs/model-lists.md, "Use in place
 * of"): the same request the Models board's and the check line's button send,
 * on the captain's ask. A new model that an older generation of its line
 * holds a level for takes those levels and the older one leaves them; it is
 * never run unasked, and the first mate's own model is another line.
 */

/** The board's offers: each new model with the older generations it could take over. */
function offersOf(view: ModelSlotsView) {
  return [...view.models, ...view.byName].flatMap((row) =>
    row.replaces
      ? [
          {
            key: offeringKey(row),
            name: row.label,
            inPlaceOf: row.replaces.map((older) => ({
              key: offeringKey({ provider: row.provider, id: older.id }),
              name: older.label,
              levels: older.slots,
            })),
          },
        ]
      : [],
  );
}

export const modelMoveLines = {
  "crew-use-in-place-of": {
    area: "intelligence",
    tier: "asked",
    change: "inf:models:use-in-place-of",
    current: "inf:models:slots",
    value: z.strictObject({
      key: z.string().regex(/^[^/]+\/.+$/),
      instead: z.string().regex(/^[^/]+\/.+$/),
    }),
    // i18n-exempt: served to the first mate, a model, never shown
    line: "Use a new model in place of an older version of the same family, when asked, as the Models board's Use in place of does: the new model takes every level the older one is in and the older one leaves them, and a level's saved reasoning choice moves where the new model offers it. key is the new model, instead the older one; this line's current value lists each new model the board offers with the older versions it could take over, each with its levels. Nothing else changes: the first mate's own model, pins and a task's own model stay as they are, and the first mate's model keeps its own line.",
    toRequest: (v) => [v.key, v.instead],
    readValue: (current) => ({ offers: offersOf(current as ModelSlotsView) }),
    changedValue: (current, value) => ({
      slots: [...(current as ModelSlotsView).models, ...(current as ModelSlotsView).byName]
        .filter((row) => offeringKey(row) === value.key)
        .map((row) => ({ model: row.label, levels: row.slots })),
    }),
    // The move happens once: after it the board offers nothing, so the trail
    // reads the offer from the view read before.
    trailOf: (args, _result, before) => {
      const [key, instead] = args as [string, string];
      const row = [...(before as ModelSlotsView).models, ...(before as ModelSlotsView).byName].find(
        (entry) => offeringKey(entry) === key,
      );
      const older = row?.replaces?.find(
        (entry) => offeringKey({ provider: row.provider, id: entry.id }) === instead,
      );
      if (!row || !older) return null;
      return {
        model: row.label,
        older: older.label,
        levels: inLanguage(SOURCE_LANGUAGE, () =>
          formatList(SLOTS.filter((slot) => older.slots.includes(slot)).map(levelName)),
        ),
      };
    },
    // i18n-exempt: an operation's saved title, written in English like every catalog line's done
    done: (v) => `${v.model} used in place of ${v.older} for ${v.levels} tasks`,
  },
} as const satisfies Record<string, ActionLine>;
