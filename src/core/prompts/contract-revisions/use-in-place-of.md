# The first mate can move a newer model into an older version's levels when asked

The Models board offers "Use in place of" on each model whose older version of the same family holds a level; one click puts the newer model in those levels and takes the older one out.
The first mate does the same on the person's ask, through the settings act, and the board's click and the act write one feed line between them.

What the first mate is now told, in the `crew-use-in-place-of` line `app_state` serves under `intelligence`:

- `key` is the newer model and `instead` the older version it takes over from, both as provider/model keys.
- The line's current value lists each model the board offers with the older versions it could take over and their levels, so the first mate reads the offer before it acts.
- A level's saved reasoning choice moves where the new model offers it. Pins, a task's own model and the first mate's own model stay as they are; the first mate's own model keeps its own line.
- It runs only when the person asks. A pair the board no longer offers is refused and nothing is written.

The line's one home is that catalog line. The fixed context does not change: the catalog is read through `app_state`, and no served sentence is removed or altered.
