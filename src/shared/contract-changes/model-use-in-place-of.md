# A new model can be used in place of an older version of it

The core request `inf:models:use-in-place-of` takes a new model's key and the key of an older version of the same family from the same provider, and answers the refreshed model board.
It puts the new model in every level the older one sits in, takes the older one out of them, and moves each level's saved reasoning choice where the new model offers it.
It is refused, with nothing written, unless the board offers that pair, which means the new model carries the new mark and the older one sits in a level.
A model row on the board (`inf:models:slots`) may carry an optional `replaces`: the older versions the new model could take over, each with its levels.
Each new model in a model check's answer (`inf:models:check`, `list.newModels`) may carry the same optional `replaces`.
An older view ignores both fields and shows no button.
A window controlling a home without the change shows the button but sends the home nothing: it says that home needs an update.
