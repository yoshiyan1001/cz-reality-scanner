import { MUNICIPALITIES } from "./municipalities";
import { fold, slug } from "./text";

/** A municipality; `okres` is null for Prague and when several places share the name. */
export type Place = { town: string; okres: string | null };

type Municipality = { town: string; okres: string | null; population: number };

export const PRAGUE: Place = { town: "Praha", okres: null };

/** Kraj (as in "Jihomoravský kraj") -> its okresy. */
const KRAJE: Record<string, string[]> = {
  "Jihočeský": ["České Budějovice", "Český Krumlov", "Jindřichův Hradec", "Písek", "Prachatice", "Strakonice", "Tábor"],
  "Jihomoravský": ["Blansko", "Břeclav", "Brno-město", "Brno-venkov", "Hodonín", "Vyškov", "Znojmo"],
  "Karlovarský": ["Cheb", "Karlovy Vary", "Sokolov"],
  "Královéhradecký": ["Hradec Králové", "Jičín", "Náchod", "Rychnov nad Kněžnou", "Trutnov"],
  "Liberecký": ["Česká Lípa", "Jablonec nad Nisou", "Liberec", "Semily"],
  "Moravskoslezský": ["Bruntál", "Frýdek-Místek", "Karviná", "Nový Jičín", "Opava", "Ostrava-město"],
  "Olomoucký": ["Jeseník", "Olomouc", "Přerov", "Prostějov", "Šumperk"],
  "Pardubický": ["Chrudim", "Pardubice", "Svitavy", "Ústí nad Orlicí"],
  "Plzeňský": ["Domažlice", "Klatovy", "Plzeň-jih", "Plzeň-město", "Plzeň-sever", "Rokycany", "Tachov"],
  "Středočeský": [
    "Benešov", "Beroun", "Kladno", "Kolín", "Kutná Hora", "Mělník", "Mladá Boleslav", "Nymburk",
    "Praha-východ", "Praha-západ", "Příbram", "Rakovník",
  ],
  "Ústecký": ["Děčín", "Chomutov", "Litoměřice", "Louny", "Most", "Teplice", "Ústí nad Labem"],
  "Vysočina": ["Havlíčkův Brod", "Jihlava", "Pelhřimov", "Třebíč", "Žďár nad Sázavou"],
  "Zlínský": ["Kroměříž", "Uherské Hradiště", "Vsetín", "Zlín"],
};

/** "Vyškov" -> "Jihomoravský" */
export function krajOf(okres: string): string | null {
  return Object.keys(KRAJE).find((kraj) => KRAJE[kraj].includes(okres)) ?? null;
}

const PRAGUE_MUNICIPALITY: Municipality = { ...PRAGUE, population: 1_400_000 };

const BY_NAME = new Map<string, Municipality[]>([
  ["praha", [PRAGUE_MUNICIPALITY]],
  ["prague", [PRAGUE_MUNICIPALITY]],
]);
const BY_SLUG = new Map<string, string>([["praha", "praha"]]);
for (const [okres, list] of Object.entries(MUNICIPALITIES)) {
  for (const entry of list.split("|")) {
    const [town, population] = entry.split(":");
    const key = town.toLowerCase();
    BY_NAME.set(key, [...(BY_NAME.get(key) ?? []), { town, okres, population: parseInt(population, 36) }]);
    BY_SLUG.set(slug(town), key);
  }
}
BY_NAME.set("pilsen", BY_NAME.get("plzeň")!);

/** Below this, a town alone has too few listings, so its whole okres is searched. */
const LARGE_TOWN_POPULATION = 20_000;

const lookup = ({ town, okres }: Place) =>
  (BY_NAME.get(town.toLowerCase()) ?? []).filter((m) => okres === null || m.okres === okres);

export const isPrague = (place: Place) => place.town === PRAGUE.town;
export const isKnownPlace = (place: Place) => lookup(place).some((m) => m.town === place.town);
export const isLargeTown = (place: Place) => lookup(place).some((m) => m.population >= LARGE_TOWN_POPULATION);

/** The okresy that "okres Vyškov", "okr. Vyškov", "Praha-západ" or "Jihomoravský kraj" in the text allow, or null. */
function okresHint(folded: string): string[] | null {
  const okresy = Object.keys(MUNICIPALITIES).filter((okres) => {
    const name = fold(okres);
    // "Brno-venkov" is always an okres; "Vyškov" only after the word "okres".
    const prefix = /-(venkov|jih|sever|vychod|zapad)$/.test(name) ? "" : "(?:okres|okr\\.)\\s+";
    return new RegExp(`(^|[^a-z])${prefix}${name}([^a-z]|$)`).test(folded);
  });
  if (okresy.length) return okresy;
  const kraj = Object.keys(KRAJE).find((k) => folded.includes(k === "Vysočina" ? "vysocina" : `${fold(k)} kraj`));
  return kraj ? KRAJE[kraj] : null;
}

/** Several places can share a name: take the clearly largest one, else leave the okres open. */
function pick(candidates: Municipality[], hint: string[] | null): Place | null {
  const hinted = hint ? candidates.filter((m) => m.okres && hint.includes(m.okres)) : [];
  const [best, ...rest] = [...new Set(hinted.length ? hinted : candidates)].sort((a, b) => b.population - a.population);
  if (!best) return null;
  const rival = rest.find((m) => m.town === best.town);
  const certain = !rival || best.population >= rival.population * 5;
  return { town: best.town, okres: certain ? best.okres : null };
}

/**
 * The municipality named in address-like text: "Luční, Brno - Žabovřesky, Jihomoravský kraj".
 * Streets and city quarters are often named like some village ("Brno, Lesná"), so the most
 * populous match wins.
 */
export function placeFromText(text: string): Place | null {
  const hint = okresHint(fold(text));
  const segments = text
    .replace(/\b(Praha-(východ|západ)|Brno-venkov|okr(es|\.)\s+[\p{L} -]+)/giu, ",")
    .split(/[,;•|()"\n–—]|\s-\s|m\s*²|m\s2\b/);
  const candidates = segments.flatMap((segment) => {
    const name = segment
      .trim()
      .replace(/^(in|obec|město)\s+/i, "")
      .replace(/\s+\d.*$/, "") // "Praha 8", "Rousínov 12 780 Kč"
      .toLowerCase();
    // "Brno-Židenice" is Brno, but "Frýdek-Místek" is a town of its own.
    return BY_NAME.get(name) ?? BY_NAME.get(name.split("-")[0].trim()) ?? [];
  });
  return pick(candidates, hint);
}

/** The municipality a slug starts with: "brno-zabovresky-lucni" -> Brno. `context` may name the okres. */
export function placeFromSlug(text: string, context = ""): Place | null {
  const words = slug(text).split("-");
  for (let n = words.length; n > 0; n--) {
    const key = BY_SLUG.get(words.slice(0, n).join("-"));
    if (key) return pick(BY_NAME.get(key)!, okresHint(fold(context)));
  }
  return null;
}

/** Same municipality; an unknown okres on either side doesn't rule it out. */
export const sameTown = (a: Place, b: Place) =>
  a.town === b.town && (a.okres === null || b.okres === null || a.okres === b.okres);
