---
name: reality-scanner
description: How the Reality Scanner CZ Chrome extension works and how to change it safely. Use when working in this repo - adding or fixing a real estate site (Sreality, Bezrealitky, iDNES, RealityMIX, Videobydleni, RE/MAX, Expats.cz…), changing how similar flats are matched, town/okres/kraj handling, search URLs, parsers, the widget or settings, or when the box doesn't appear or shows wrong flats. 不動産サイトの追加、パーサー修正、対応地域、類似物件の判定を変更するときに使う。
---

# Reality Scanner CZ

Manifest V3 Chrome extension (React 19, TypeScript, Tailwind 4, Vite, `@crxjs/vite-plugin`). On a Czech flat listing it shows similar flats from other sites. There is no server: everything runs in the user's browser.

## Flow

1. `src/content.tsx` runs on every host in the manifest, detects listing pages (also after SPA navigation) and waits up to 10 s for a price.
2. `src/extract.ts` turns the page into a `FlatInfo`: offer type, layout, price, size, `place`, neighborhood.
3. `src/background.ts` validates that `FlatInfo`, builds the URLs with `searchUrls()`, and fetches them without cookies. Pages are cached for 10 minutes.
4. `src/AlternativeWidget.tsx` parses the HTML with `parsePage()`, ranks it with `findSimilar()` and renders in a Shadow DOM. Parsing happens here because service workers have no `DOMParser`.

`src/sources.ts` holds the URLs, parsers, ranking and duplicate merging. `src/sites.ts` lists the host sites. `src/settings.ts` and `src/popup.tsx` are the settings.

## Locations

A `Place` is `{ town, okres }` (`src/regions.ts`). `okres` is null for Prague, and when several villages share a name and the page doesn't say which.

| Where | Searched and matched |
|---|---|
| Prague | Neighborhood or district (Praha 1–10), from `prague-neighborhoods.ts` and `prague-districts.ts` |
| Town of 20,000+ | The whole town; same part of town ranks first |
| Smaller town or village | Its whole okres; same town ranks first |
| Ambiguous name, no okres | Only sites that search by town name |

- `placeFromText()` picks the **most populous** municipality among the address segments, because streets and quarters share names with villages ("Dusíkova, Brno, Lesná" is Brno). "okres X", "okr. X" and "X kraj" narrow it down.
- Extraction reads the text **before the price**. Descriptions mention other cities.
- `src/municipalities.ts` is generated: `node scripts/build-municipalities.mjs`. Never edit it by hand.

### Area in each site's search URL

| Site | Prague | Elsewhere |
|---|---|---|
| Bezrealitky | `praha-vinohrady` | `brno`, `okres-vyskov` |
| Videobydleni | `praha` | `brno`, `okres-vyskov` |
| RealityMIX | `praha/praha-8` | `jihomoravsky/brno-mesto` (always kraj/okres) |
| RE/MAX | `praha/praha-8` | `jihomoravsky-kraj/brno`: city okresy drop `-mesto`, and the site itself spells `moravskoslezky-kraj` |
| iDNES | `praha-8` | `brno`, then okres, then `jihomoravsky-kraj` |
| Expats.cz | no area | not searched, Prague only |

The Vysočina region is plain `vysocina`, without `-kraj`. A 404 moves on to the next entry in `fallbackUrls`.

iDNES answers 403 outside some countries. Its URLs outside Prague were not checked against the live site when written; check them from a Czech connection before changing them.

## Rules

- **Only fetch what `robots.txt` allows.** Check it before adding a source. Sreality is a host only, never a source.
- **Nothing from the page goes into a URL unvalidated.** `isValidFlat()` checks every field, and towns must exist in our own list. Extend it whenever `FlatInfo` gains a field used in a URL.
- **No tracking, no server, no stored photos.** The README promises this.
- Fetch with `credentials: "omit"`.
- Keep the content script working on Chrome-translated pages: accept "Prague", "CZK" and English wording.
- Keep code comments in English. All UI text goes in `src/i18n.ts` in English, Czech and Ukrainian, using `plural()` for counts and leaving place names undeclined. The store name and description are translated in `public/_locales/{en,cs,uk}`.

## Common changes

**Add a site where the box appears:** add it to `HOST_SITES` in `src/sites.ts`, and add both the bare and `www.` domain to `content_scripts.matches` in `manifest.json`.

**Also fetch flats from it:**
1. Add it to `Source` in `src/types.ts` and to `SOURCE_LABELS`.
2. Add its areas to `pragueAreas()` and `regionalAreas()`, and its URL to `urlFor` in `searchUrls()`.
3. Add a parser. For plain HTML cards, an entry in `CARD_SITES` is usually enough. Set `place` on every result, since results without one are dropped outside Prague.
4. Add the domain to `host_permissions`.
5. Update the tables in `README.md`, and `hostSites` / `sourceSites` in `src/lib/site-config.ts` of the separate promo site repo (`cz-reality-scanner-cz-web`).

**A site stopped working:** save its search page, count what `parsePage()` returns, then fix the selector or `href` pattern. Bezrealitky data comes from `__NEXT_DATA__`, not from the markup.

**Change what counts as similar:** the constants sit above `findSimilar()`. The defaults are ±5,000 Kč rent, ±30 % sale price, ±25 % size (at least 8 m²).

**Uninstall survey:** `src/background.ts` sets the uninstall URL to `/uninstall`, `/cs/uninstall` or `/uk/uninstall` on the promo site. Those pages must be live before a release that points to them.

## Verify

```bash
npm run typecheck
npm run build      # then load dist/ in chrome://extensions
```

There is no test suite. After changing extraction, URLs or parsers, bundle `src/sources.ts` and `src/extract.ts` with esbuild in a temp folder, run them under jsdom on real pages, and check at least:

- Prague, e.g. Kobylisy: results must not change
- a large town (Brno), a city okres (Ostrava) and a small town (Rousínov, okres Vyškov)
- a name shared by several villages (Březina)

Then open a real listing in Chrome. The page console logs `[Reality Scanner]` with the parsed flat or the reason it was skipped.
