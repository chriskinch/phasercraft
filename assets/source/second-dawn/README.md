# Second Dawn overlay art

`effects.png` is the transparent production source, generated from the approved
Second Dawn concept animation. It contains five cast poses on the first row and
five trigger poses on the second row, in equal square cells. It contains no hero,
map, status bars or healing text; these are supplied by the live game.

Repack with:

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-second-dawn.ts
```

The packer uses nearest-neighbour sampling and a fixed anchor, separates the
foreground below the boots from the rear sun/dome/rim, and clears the final trigger
frame. Both output sheets use the shared frame size in
`src/config/secondDawnVfx.ts`. Transparent fringe pixels at the contact-sheet edges
are discarded. The source is retained so the generated sheets can be reproduced.

The five-frame sequences play once in the existing 300ms cast/800ms trigger
windows. The armed pose holds until protection is consumed or expires. GIF review
holds are not additional gameplay delays. The current artwork is an approximation
of the approved GIF's effects, not a pixel-identical extraction of that flattened
animation. Reference captures and comparisons remain outside the repository.
