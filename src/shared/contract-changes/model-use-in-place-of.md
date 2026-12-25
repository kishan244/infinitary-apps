# A newer model can be used in place of an older version of it

The core request `inf:models:use-in-place-of` takes a newer model's key and the key of an older version of the same family from the same provider, and answers the refreshed model board.
It puts the newer model in every level the older one sits in, takes the older one out of them, and moves each level's saved reasoning choice where the newer model offers it.
It is refused, with nothing written, unless the board offers that pair, which means the newer model is listed and the older one sits in a level.
A model row on the board (`inf:models:slots`) may carry an optional `replaces`: the older versions the model could take over, each with its levels.
A model check's answer (`inf:models:check`) may carry `list.inPlaceOf`: each of the provider's models with an offer, with its `replaces`.
An older view ignores both fields and shows no button.
A home without the change sends neither field, so a window controlling it draws no button and sends it nothing.
