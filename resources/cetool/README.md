# Official CETool map assets

The images in `public/cetool/` are derived from `map.png` in the corresponding
`CETool/ChernarusPlus`, `CETool/Enoch` and `CETool/Sakhal` directories of
[Bohemia Interactive's DayZ Central Economy repository](https://github.com/BohemiaInteractive/DayZ-Central-Economy/tree/master/CETool).

`catalog.json` records the pinned upstream revision, source URLs, original SHA-256
checksums, rendered-image checksums, pixel dimensions and world size. World size
comes from the official project's `<global><world size="…"/>`; the accompanying
`*-global.xml` files retain that part of the original project. Only PNG to JPEG
conversion is applied to the images; dimensions and orientation are retained.

These assets are copyright Bohemia Interactive a.s. and are distributed under
[ADPL-SA](https://www.bohemia.net/community/licenses/arma-and-dayz-public-license-share-alike-adpl-sa).
The attribution distributed with the application is `public/cetool/ATTRIBUTION.txt`.
This asset license is separate from application code. Bohemia Interactive does not
endorse CE Atlas.

To reproduce the images, run `electron scripts/prepare-cetool-maps.cjs` from the
repository root. Unset `ELECTRON_RUN_AS_NODE` in that process if needed. The script
downloads the pinned inputs, validates their checksums and writes the bundled
assets and catalog. Normal builds use these local assets and work offline.

The images are a reference background. CETool's reference layers are not imported
as this mission's CE configuration and do not replace its `areaflags.map` data.
