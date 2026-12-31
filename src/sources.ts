import { NEIGHBORHOOD_DISTRICTS } from "./prague-districts";
import { isLargeTown, isPrague, krajOf, placeFromText, sameTown } from "./regions";
import type { Filters } from "./settings";
import { hostSite } from "./sites";
import { AREA, PRICE, addressBeforePrice, findAddress, findLayout, fold, parsePrice, slug, spacedText } from "./text";
import type { Alternative, FlatInfo, Source } from "./types";

export type SearchTarget = {
  source: Source;
  url: string;
  /** Tried in order when `url` returns 404 (e.g. an unknown neighborhood slug). */
  fallbackUrls?: string[];
};

/**
 * The flat's district(s): from the page when it says "Praha 8", otherwise from its
 * neighborhood (pages often give only "Prague - Kobylisy", e.g. when translated).
 */
export function flatDistricts(flat: FlatInfo): string[] {
  if (flat.district) return [flat.district];
  const known = flat.neighborhood ? NEIGHBORHOOD_DISTRICTS[flat.neighborhood] : undefined;
  return known ? known.map((n) => `Praha ${n}`) : [];
}

/** "praha 8" in an address, but not as part of "praha 80…" or "praha 18". */
const mentionsDistrict = (address: string, district: string) =>
  new RegExp(`(^|[^0-9a-z])${fold(district)}([^0-9]|$)`).test(fold(address));

type AreaPaths = Partial<Record<Source, string[]>>;

/**
 * The area part of each site's search URL, most specific first; the rest are tried on a 404.
 * A site that's missing here isn't searched.
 */
function pragueAreas(flat: FlatInfo): AreaPaths {
  // A district-specific search returns far more relevant listings than all of Prague.
  const districts = flatDistricts(flat);
  const district = districts.length === 1 ? slug(districts[0]) : null; // praha-2
  return {
    // Bezrealitky filters by neighborhood: /byt/praha-vinohrady
    bezrealitky: flat.neighborhood ? [`praha-${slug(flat.neighborhood)}`, "praha"] : ["praha"],
    idnes: [district ?? "praha"],
    realitymix: district ? [`praha/${district}`, "praha"] : ["praha"],
    videobydleni: ["praha"],
    remax: district ? [`praha/${district}`, "praha"] : ["praha"],
    expats: [""],
  };
}

/** Outside Prague: a large town is searched on its own, a small one with its whole okres. */
function regionalAreas({ place }: FlatInfo): AreaPaths {
  const town = slug(place.town);
  // Several villages share this name, so only sites that search by name can help.
  if (!place.okres) return { bezrealitky: [town], idnes: [town], videobydleni: [town] };

  const okres = slug(place.okres); // brno-mesto
  const kraj = slug(krajOf(place.okres)!); // jihomoravsky
  const krajPath = kraj === "vysocina" ? kraj : `${kraj}-kraj`;
  const byName = isLargeTown(place) ? [town, `okres-${okres}`] : [`okres-${okres}`, town];
  // RE/MAX misspells this one, and calls the city okresy just "brno", "plzen" and "ostrava".
  const remaxKraj = kraj === "moravskoslezsky" ? "moravskoslezky-kraj" : krajPath;
  return {
    bezrealitky: byName,
    idnes: [town, okres, krajPath],
    realitymix: [`${kraj}/${okres}`, kraj],
    videobydleni: byName,
    remax: [`${remaxKraj}/${okres.replace(/-mesto$/, "")}`, remaxKraj],
    // Expats.cz only lists Prague.
  };
}

/**
 * Search-result page URLs per competitor, with the user's filters applied server-side so a
 * single page holds as many matches as possible. Only built from validated fields.
 */
export function searchUrls(flat: FlatInfo, { range, furnishedOnly }: Filters): SearchTarget[] {
  const { offerType, layout } = flat;
  const inPrague = isPrague(flat.place);

  const bezrealitkyQuery = new URLSearchParams({ disposition: `DISP_${layout.replace("+", "_").toUpperCase()}` });
  if (range.min != null) bezrealitkyQuery.set("priceFrom", String(range.min));
  if (range.max != null) bezrealitkyQuery.set("priceTo", String(range.max));
  if (furnishedOnly) bezrealitkyQuery.set("equipped", "VYBAVENY");

  const idnesQuery = new URLSearchParams();
  if (range.min != null) idnesQuery.set("s-qc[priceMin]", String(range.min));
  if (range.max != null) idnesQuery.set("s-qc[priceMax]", String(range.max));
  if (furnishedOnly) idnesQuery.set("vybaveni", "zarizeny");
  const idnesSearch = idnesQuery.size ? `?${idnesQuery}` : "";

  // An okres on RE/MAX mixes many towns, so ask for the layout too (it has no 6+ equivalent).
  const remaxLayout = !inPrague && /^[1-5]\+(kk|1)$/.test(layout) ? `${layout}/` : "";
  const expatsSubtype = expatsLayout(layout);

  const urlFor: Record<Source, (area: string) => string | null> = {
    bezrealitky: (area) => `https://www.bezrealitky.cz/vypis/nabidka-${offerType}/byt/${area}?${bezrealitkyQuery}`,
    idnes: (area) => `https://reality.idnes.cz/s/${offerType}/byty/${layout}/${area}/${idnesSearch}`,
    realitymix: (area) => `https://realitymix.cz/reality/byty/${layout}/${offerType}/${area}`,
    videobydleni: (area) => `https://www.videobydleni.cz/${offerType}/byty/${layout}/${area}`,
    // Listings are filtered by layout after parsing as well.
    remax: (area) => `https://www.remax-czech.cz/reality/byty/${remaxLayout}${offerType}/${area}/`,
    expats: () =>
      expatsSubtype &&
      `https://www.expats.cz/praguerealestate/apartments/for-${offerType === "pronajem" ? "rent" : "sale"}?re_advert_subtype=${expatsSubtype}`,
  };

  // No point suggesting listings from the site you're already on.
  const own = hostSite(flat.siteHost)?.source;
  const areas = Object.entries(inPrague ? pragueAreas(flat) : regionalAreas(flat)) as [Source, string[]][];
  return areas.flatMap(([source, paths]) => {
    const [url, ...fallbackUrls] = paths.map(urlFor[source]).filter((u): u is string => !!u);
    return url && source !== own ? [{ source, url, fallbackUrls }] : [];
  });
}

/** Expats.cz layout slugs: "2+kk" -> "2-plus-kk-1-bedroom", "1+1" -> "1-plus-1-studio". */
function expatsLayout(layout: string): string | null {
  const m = layout.match(/^(\d)\+(kk|1)$/);
  if (!m) return null;
  const rooms = Number(m[1]);
  if (rooms === 1) return `1-plus-${m[2]}-studio`;
  if (rooms > 5) return "5-bedrooms-and-more";
  const bedrooms = rooms - 1;
  return `${rooms}-plus-${m[2]}-${bedrooms}-bedroom${bedrooms === 1 ? "" : "s"}`;
}

// Bezrealitky is a Next.js app: listings live in the embedded Apollo cache.
type BezrealitkyAdvert = {
  __typename?: string;
  uri?: string;
  offerType?: string;
  disposition?: string;
  price?: number;
  charges?: number | null;
  surface?: number | null;
  [key: string]: unknown;
};

/** Read a field whose cache key carries arguments, e.g. `address({"locale":"CS"})`. */
function field(a: BezrealitkyAdvert, name: string): unknown {
  const key = Object.keys(a).find((k) => k === name || k.startsWith(`${name}(`));
  return key ? a[key] : undefined;
}

/** Only absolute https photo URLs, resolved against the source site. */
function photoUrl(value: string | null | undefined, base: string): string | null {
  if (!value || /^data:|preload|placeholder|\.svg(\?|$)/i.test(value)) return null;
  try {
    const url = new URL(value.trim().split(/\s+/)[0], base);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The first real photo in a result card (lazy-loaded images keep it in data-src). */
function firstPhoto(card: Element, base: string): string | null {
  for (const img of Array.from(card.querySelectorAll("img"))) {
    const url =
      photoUrl(img.getAttribute("data-src"), base) ??
      photoUrl(img.getAttribute("src"), base) ??
      photoUrl(img.getAttribute("data-srcset"), base);
    if (url) return url;
  }
  return null;
}

function bezrealitkyFurnished(tags: unknown): boolean | null {
  if (!Array.isArray(tags)) return null;
  if (tags.includes("Vybaveno")) return true;
  if (tags.includes("Částečně vybaveno") || tags.includes("Nevybaveno")) return false;
  return null;
}

export function parseBezrealitky(doc: Document, flat: FlatInfo): Alternative[] {
  const raw = doc.getElementById("__NEXT_DATA__")?.textContent;
  if (!raw) return [];

  let cache: Record<string, BezrealitkyAdvert>;
  try {
    cache = JSON.parse(raw)?.props?.pageProps?.apolloCache ?? {};
  } catch {
    return [];
  }

  const wanted = `DISP_${flat.layout.replace("+", "_").toUpperCase()}`;

  return Object.values(cache)
    .filter(
      (a) =>
        a.__typename === "Advert" &&
        a.disposition === wanted &&
        a.offerType === flat.offerType.toUpperCase() &&
        typeof a.price === "number" &&
        typeof a.uri === "string" &&
        /^[\w-]+$/.test(a.uri),
    )
    .map((a) => {
      const address = field(a, "address");
      const imageRef = (a.mainImage as { __ref?: string } | null | undefined)?.__ref;
      const image = imageRef ? (cache[imageRef] as BezrealitkyAdvert | undefined) : undefined;
      const imageUrl = image ? field(image, "url") : null;
      return {
        source: "bezrealitky" as const,
        url: `https://www.bezrealitky.cz/nemovitosti-byty-domy/${a.uri}`,
        title: `${flat.layout}${a.surface ? `, ${a.surface} m²` : ""}`,
        priceCzk: a.price!,
        chargesCzk: typeof a.charges === "number" && a.charges > 0 ? a.charges : null,
        areaM2: a.surface ?? null,
        address: typeof address === "string" ? address : flat.place.town,
        place: typeof address === "string" ? placeFromText(address) : null,
        noCommission: true, // Bezrealitky only lists direct-from-owner offers.
        furnished: bezrealitkyFurnished(field(a, "tags")),
        imageUrl: typeof imageUrl === "string" ? photoUrl(imageUrl, "https://www.bezrealitky.cz") : null,
      };
    });
}

const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

/**
 * iDNES result cards don't show furnishing, so when the search URL asked for furnished
 * flats only, trust the site's filter.
 */
export function parseIdnes(doc: Document, furnishedFilterApplied: boolean): Alternative[] {
  const links = doc.querySelectorAll<HTMLAnchorElement>('a.c-products__link[href^="https://reality.idnes.cz/detail/"]');

  return Array.from(links).flatMap((a) => {
    const price = Number(text(a.querySelector(".c-products__price")).replace(/Kč.*$/, "").replace(/\D/g, ""));
    // Some agencies post placeholder prices (e.g. "28 Kč"); skip anything implausible.
    if (!Number.isFinite(price) || price < 1000) return [];
    const title = text(a.querySelector(".c-products__title"));
    const area = title.match(/(\d{2,4})\s*m²/);
    const address = text(a.querySelector(".c-products__info"));
    return [
      {
        source: "idnes" as const,
        url: a.href,
        title: title.replace(/^(pronájem|prodej)\s+(bytu\s+)?/i, ""),
        priceCzk: price,
        chargesCzk: null,
        areaM2: area ? Number(area[1]) : null,
        address,
        place: placeFromText(address),
        noCommission: false,
        furnished: furnishedFilterApplied ? true : null,
        imageUrl: firstPhoto(a, "https://reality.idnes.cz"),
      },
    ];
  });
}

// --- Generic result-card parser --------------------------------------------------------
// RealityMIX, Videobydleni, RE/MAX and Expats.cz render plain HTML cards whose text follows
// the same Czech conventions ("Pronájem bytu 2+kk, 54 m², Korunní, Praha 2 - Vinohrady",
// "25 000 Kč"), so one parser reads them all.

type CardSite = { source: Source; base: string; href: RegExp };

const CARD_SITES: CardSite[] = [
  { source: "realitymix", base: "https://realitymix.cz", href: /^https:\/\/realitymix\.cz\/detail\// },
  { source: "videobydleni", base: "https://www.videobydleni.cz", href: /^\/detail\/\d+\// },
  { source: "remax", base: "https://www.remax-czech.cz", href: /^\/reality\/detail\/\d+\// },
  { source: "expats", base: "https://www.expats.cz", href: /^\/praguerealestate\/for-(rent|sale)\/apartments\/\d+/ },
];

const NO_COMMISSION = /bez provize|nehradíte provizi|private offer|přímo od majitele|bez RK\b/i;

function cardFurnished(text: string): boolean | null {
  if (/nevybaven|nezařízen|unfurnished/i.test(text)) return false;
  if (/(?<!částečně )(vybaven|zařízen)|\bfurnished/i.test(text)) return true;
  return null;
}

function parseCards(doc: Document, site: CardSite, flat: FlatInfo): Alternative[] {
  const listingUrl = (a: Element) => {
    const href = a.getAttribute("href");
    return href && site.href.test(href) ? new URL(href, site.base).href.split(/[?#]/)[0] : null;
  };

  // One anchor per listing (cards repeat the link on the photo, title and button).
  const anchors = new Map<string, Element>();
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const url = listingUrl(a);
    if (url && !anchors.has(url)) anchors.set(url, a);
  }

  /** Smallest ancestor that has a price and contains this listing only. */
  const cardOf = (a: Element): Element | null => {
    let el: Element | null = a;
    for (let depth = 0; el && depth < 8; depth++, el = el.parentElement) {
      const urls = new Set(Array.from(el.querySelectorAll("a[href]"), listingUrl).filter(Boolean));
      if (urls.size > 1) return null;
      if (PRICE.test(spacedText(el))) return el;
    }
    return null;
  };

  return [...anchors].flatMap(([url, a]) => {
    const card = cardOf(a);
    if (!card) return [];
    const text = spacedText(card);
    const heading = card.querySelector("h1, h2, h3, h4, h5, [class*='title' i]");
    const title = (heading ? spacedText(heading) : a.getAttribute("title") ?? "").trim();

    const layout = findLayout(title) ?? findLayout(url);
    const price = parsePrice(text);
    // Skip other layouts (RE/MAX can't filter by layout) and placeholder prices.
    if (layout !== flat.layout || price == null || price < 1000) return [];
    const area = text.match(AREA);
    const address = isPrague(flat.place)
      ? (findAddress(text) ?? findAddress(title) ?? "Praha")
      : (addressBeforePrice(text) ?? flat.place.town);

    return [
      {
        source: site.source,
        url,
        title: area ? `${layout}, ${area[1]} m²` : layout,
        priceCzk: price,
        chargesCzk: null,
        areaM2: area ? Number(area[1]) : null,
        address,
        // The address may name just the quarter ("Štýřice"); the title then names the town.
        place: placeFromText(`${title} \n ${address}`),
        noCommission: NO_COMMISSION.test(text),
        furnished: cardFurnished(text),
        imageUrl: firstPhoto(card, site.base),
      },
    ];
  });
}

/** Parse one fetched search page into listings. */
export function parsePage(source: Source, doc: Document, flat: FlatInfo, filters: Filters): Alternative[] {
  if (source === "bezrealitky") return parseBezrealitky(doc, flat);
  if (source === "idnes") return parseIdnes(doc, filters.furnishedOnly);
  const site = CARD_SITES.find((s) => s.source === source);
  return site ? parseCards(doc, site, flat) : [];
}

/** "Korunní, Praha 2 - Vinohrady" -> "korunni"; null when the address has no street. */
const streetOf = ({ address, place }: Alternative) => {
  const first = address.split(",")[0].trim();
  // RE/MAX writes "ulice V Holešovičkách" where others write "V Holešovičkách".
  const startsWithTown = !!place && fold(first.split(/\s[-–]\s/)[0]) === fold(place.town);
  return startsWithTown || /^(praha|prague)\b/i.test(first) ? null : fold(first).replace(/^(ulice|ul\.)\s*/, "");
};

/** Same street and size within 1 m²; when a listing omits its street, demand the exact size. */
function sameSizeAndStreet(a: Alternative, b: Alternative): boolean {
  if (a.place && b.place && !sameTown(a.place, b.place)) return false;
  const streetA = streetOf(a);
  const streetB = streetOf(b);
  if (streetA && streetB) {
    return streetA === streetB && (a.areaM2 == null || b.areaM2 == null || Math.abs(a.areaM2 - b.areaM2) <= 1);
  }
  return a.areaM2 != null && a.areaM2 === b.areaM2;
}

/**
 * Agencies post the same flat on several portals. Merge listings with the same price, size
 * and street into one result that links to every site — preferring a no-commission
 * listing as the main one.
 */
function groupSameFlat(listings: Alternative[]): Alternative[] {
  const groups: Alternative[] = [];
  for (const listing of listings) {
    const match = groups.find(
      (g) =>
        g.priceCzk === listing.priceCzk &&
        g.source !== listing.source &&
        !g.alsoOn?.some((o) => o.source === listing.source) &&
        sameSizeAndStreet(g, listing),
    );
    if (!match) {
      groups.push({ ...listing, alsoOn: [] });
      continue;
    }
    const entry = { source: listing.source, url: listing.url };
    const photo = match.imageUrl ?? listing.imageUrl;
    if (listing.noCommission && !match.noCommission) {
      // Promote the no-commission listing to be the main link.
      const previous = { source: match.source, url: match.url };
      Object.assign(match, { ...listing, alsoOn: [...(match.alsoOn ?? []), previous] });
    } else {
      match.alsoOn!.push(entry);
    }
    // Same flat: any site's photo will do when the main one has none.
    match.imageUrl = match.imageUrl ?? photo;
  }
  return groups;
}

/**
 * Pages often give only "Prague - Kobylisy" (no district number, especially when translated).
 * Other sites' addresses say "Kyselova, Praha 8 - Kobylisy", so learn the district from them.
 */
function districtFromListings(listings: Alternative[], neighborhood: string | null): string | null {
  if (!neighborhood) return null;
  const counts = new Map<string, number>();
  for (const { address } of listings) {
    const m = address.match(/Praha\s*(\d{1,2})\s*[-–,]\s*(.+)$/);
    if (m && fold(m[2]).startsWith(fold(neighborhood))) {
      const d = `Praha ${m[1]}`;
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** In the viewed flat's own town, rather than elsewhere in its okres. */
export const inSameTown = (a: Alternative, flat: FlatInfo) => !!a.place && sameTown(a.place, flat.place);

/** How far price and size may differ from the viewed flat to still count as similar. */
/** Rentals: within ±5 000 Kč a month. */
const RENT_PRICE_WINDOW_CZK = 5_000;
/** Sales: a fixed amount means nothing across 3–15 M Kč, so stay relative. */
const SALE_PRICE_TOLERANCE = 0.3;
const AREA_TOLERANCE = 0.25;
/** …but at least this many m² either way, so small flats (20–30 m²) aren't too strict. */
const MIN_AREA_WINDOW_M2 = 8;

const relativeDiff = (a: number, b: number) => Math.abs(a - b) / b;

/**
 * Up to `limit` flats similar to the viewed one — same layout, same area (in Prague the
 * neighborhood or district, elsewhere the town, or the okres for a small town),
 * similar size, and a price within ±5 000 Kč for rentals or ±30% for sales (or within the
 * user's own range, when set) — most
 * similar first, with the same flat on several sites merged into one result.
 */
export function findSimilar(all: Alternative[], flat: FlatInfo, filters: Filters, limit = 20): Alternative[] {
  const { range, furnishedOnly } = filters;
  const sameNeighborhood = (a: Alternative) => !!flat.neighborhood && fold(a.address).includes(fold(flat.neighborhood));
  const known = flatDistricts(flat);
  const learned = known.length ? null : districtFromListings(all, flat.neighborhood);
  const districts = learned ? [learned] : known;
  const sameDistrict = (a: Alternative) => districts.some((d) => mentionsDistrict(a.address, d));

  const inPrague = isPrague(flat.place);
  const { okres } = flat.place;
  const wholeOkres = !inPrague && !!okres && !isLargeTown(flat.place);
  const areaMatches = (a: Alternative) =>
    inPrague
      ? sameNeighborhood(a) || sameDistrict(a)
      : inSameTown(a, flat) || (wholeOkres && a.place?.okres === okres);
  // Outside Prague the area is wider, so the same town and part of town come before price.
  const distance = (a: Alternative) => (inPrague ? 0 : inSameTown(a, flat) ? (sameNeighborhood(a) ? 0 : 1) : 2);

  const priceOk = (a: Alternative) => {
    if (range.min != null || range.max != null) {
      return (range.min == null || a.priceCzk >= range.min) && (range.max == null || a.priceCzk <= range.max);
    }
    if (flat.priceCzk == null) return true;
    return flat.offerType === "pronajem"
      ? Math.abs(a.priceCzk - flat.priceCzk) <= RENT_PRICE_WINDOW_CZK
      : relativeDiff(a.priceCzk, flat.priceCzk) <= SALE_PRICE_TOLERANCE;
  };
  const areaOk = (a: Alternative) =>
    a.areaM2 == null ||
    flat.areaM2 == null ||
    Math.abs(a.areaM2 - flat.areaM2) <= Math.max(flat.areaM2 * AREA_TOLERANCE, MIN_AREA_WINDOW_M2);

  // Most similar first (after `distance`): smallest price difference, then closest size, then same neighborhood.
  const priceGap = (a: Alternative) => (flat.priceCzk == null ? 0 : Math.abs(a.priceCzk - flat.priceCzk));
  const sizeGap = (a: Alternative) => (a.areaM2 != null && flat.areaM2 ? relativeDiff(a.areaM2, flat.areaM2) : 0);
  const bySimilarity = (a: Alternative, b: Alternative) =>
    distance(a) - distance(b) ||
    priceGap(a) - priceGap(b) ||
    sizeGap(a) - sizeGap(b) ||
    Number(!sameNeighborhood(a)) - Number(!sameNeighborhood(b));

  const candidates = [...new Map(all.map((a) => [a.url, a])).values()]
    .filter(
      (a) =>
        a.url !== flat.url &&
        areaMatches(a) &&
        priceOk(a) &&
        areaOk(a) &&
        (!furnishedOnly || a.furnished === true),
    )
    .sort(bySimilarity);

  return groupSameFlat(candidates).slice(0, limit);
}
