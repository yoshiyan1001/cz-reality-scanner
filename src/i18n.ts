/** Text of the box and the settings popup, in the languages the store listing has. */

export type Locale = "en" | "cs" | "uk";

/** The browser's own language. Read once: a reloaded extension loses `chrome.i18n` in open tabs. */
export const locale: Locale = (() => {
  const language = chrome.i18n.getUILanguage().toLowerCase().split("-")[0];
  return language === "cs" || language === "uk" ? language : "en";
})();

type Forms = { one: string; few?: string; other: string };

/** Czech and Ukrainian need more than singular/plural: 1 byt, 2 byty, 5 bytů. */
const plural = (rules: Intl.PluralRules, n: number, forms: Forms) => {
  const form = rules.select(n);
  return form === "one" ? forms.one : form === "few" ? (forms.few ?? forms.other) : forms.other;
};

const enRules = new Intl.PluralRules("en");
const csRules = new Intl.PluralRules("cs");
const ukRules = new Intl.PluralRules("uk");

type Heading = { count: number; top: number; layout: string; area: string; furnished: boolean };

const en = {
  // Box
  heading: ({ count, top, layout, area, furnished }: Heading) =>
    `${count > top ? `Top ${top} of ${count}` : count} similar ${furnished ? "furnished " : ""}${layout} ${plural(enRules, count, { one: "flat", other: "flats" })} in ${area}`,
  prague: "Prague",
  thisListing: "This listing",
  perMonth: "/month",
  samePrice: "same price",
  noCommission: "no commission",
  furnished: "furnished",
  alsoOn: "Also on",
  fees: (amount: string) => `+ ${amount} fees`,
  showTop: (top: number) => `Show top ${top} only ▲`,
  showMore: (n: number) => `Scroll or show ${n} more similar ${plural(enRules, n, { one: "flat", other: "flats" })} ▼`,
  from: (price: string) => `from ${price}`,
  upTo: (price: string) => `up to ${price}`,
  yourFilters: (filters: string) => `Your filters: ${filters}.`,
  noFilters: "No filters set.",
  changeSettings: "Change settings",
  unreachable: (sites: string) => `Couldn't reach ${sites}.`,
  loading: "Reality Scanner: finding similar flats…",
  noneFound: (layout: string, filtered: boolean) =>
    `No similar ${layout} flats found${filtered ? " with your filters" : ""}`,
  error: "Couldn't reach the other sites",
  reload: "Extension was updated — refresh this page",
  similarFlats: "Similar flats",
  settings: "Settings",
  settingsHint: "Settings: price range, furnished only",
  minimize: "Minimize",
  dismiss: "Dismiss",
  // Settings popup
  showOnSites: "Show on property sites",
  worksOn: (sites: string, more: number) => `Works on ${sites} and ${more} more sites.`,
  filtersIntro:
    "Only show similar flats that match these filters. With no price range, flats within ±5 000 Kč of the listing's rent (±30% for sales) are shown.",
  rentTitle: "Rent per month",
  rentHint: "Used on rental listings (pronájem).",
  saleTitle: "Purchase price",
  saleHint: "Used on listings for sale (prodej).",
  rangeFrom: "From",
  rangeTo: "To",
  any: "any",
  furnishedOnly: "Furnished flats only",
  furnishedHint: "Fully furnished (vybavený / zařízený).",
  reset: "Reset",
  saved: "Saved ✓",
};

export type Messages = typeof en;

// Place names stay in the nominative ("Kobylisy · …"), since they can't be declined reliably.
const cs: Messages = {
  heading: ({ count, top, layout, area, furnished }) =>
    `${area} · ${count} ${plural(csRules, count, {
      one: furnished ? "podobný zařízený byt" : "podobný byt",
      few: furnished ? "podobné zařízené byty" : "podobné byty",
      other: furnished ? "podobných zařízených bytů" : "podobných bytů",
    })} ${layout}${count > top ? ` (top ${top})` : ""}`,
  prague: "Praha",
  thisListing: "Tento inzerát",
  perMonth: "/měsíc",
  samePrice: "stejná cena",
  noCommission: "bez provize",
  furnished: "zařízený",
  alsoOn: "Také na",
  fees: (amount) => `+ ${amount} poplatky`,
  showTop: (top) => `Zobrazit jen top ${top} ▲`,
  showMore: (n) =>
    `Zobrazit ${plural(csRules, n, { one: `${n} další podobný byt`, few: `${n} další podobné byty`, other: `${n} dalších podobných bytů` })} ▼`,
  from: (price) => `od ${price}`,
  upTo: (price) => `do ${price}`,
  yourFilters: (filters) => `Vaše filtry: ${filters}.`,
  noFilters: "Žádné filtry.",
  changeSettings: "Změnit nastavení",
  unreachable: (sites) => `Nepodařilo se načíst: ${sites}.`,
  loading: "Reality Scanner: hledám podobné byty…",
  noneFound: (layout, filtered) => `Žádné podobné byty ${layout}${filtered ? " podle vašich filtrů" : ""}`,
  error: "Ostatní weby se nepodařilo načíst",
  reload: "Rozšíření bylo aktualizováno — obnovte stránku",
  similarFlats: "Podobné byty",
  settings: "Nastavení",
  settingsHint: "Nastavení: cenové rozpětí, jen zařízené byty",
  minimize: "Minimalizovat",
  dismiss: "Zavřít",
  showOnSites: "Zobrazovat na webech",
  worksOn: (sites, more) =>
    `Funguje na ${sites} a ${plural(csRules, more, { one: `${more} dalším webu`, other: `${more} dalších webech` })}.`,
  filtersIntro:
    "Zobrazí se jen podobné byty, které odpovídají těmto filtrům. Bez cenového rozpětí se ukazují byty do ±5 000 Kč od nájmu v inzerátu (u prodeje ±30 %).",
  rentTitle: "Měsíční nájem",
  rentHint: "Použije se u pronájmů.",
  saleTitle: "Kupní cena",
  saleHint: "Použije se u prodejů.",
  rangeFrom: "Od",
  rangeTo: "Do",
  any: "libovolná",
  furnishedOnly: "Jen zařízené byty",
  furnishedHint: "Plně zařízené nebo vybavené.",
  reset: "Obnovit výchozí",
  saved: "Uloženo ✓",
};

const uk: Messages = {
  heading: ({ count, top, layout, area, furnished }) =>
    `${area} · ${count} ${plural(ukRules, count, {
      one: furnished ? "схожа мебльована квартира" : "схожа квартира",
      few: furnished ? "схожі мебльовані квартири" : "схожі квартири",
      other: furnished ? "схожих мебльованих квартир" : "схожих квартир",
    })} ${layout}${count > top ? ` (топ-${top})` : ""}`,
  prague: "Прага",
  thisListing: "Це оголошення",
  perMonth: "/міс.",
  samePrice: "та сама ціна",
  noCommission: "без комісії",
  furnished: "з меблями",
  alsoOn: "Також на",
  fees: (amount) => `+ ${amount} платежі`,
  showTop: (top) => `Показати лише топ-${top} ▲`,
  showMore: (n) =>
    `Показати ще ${n} ${plural(ukRules, n, { one: "схожу квартиру", few: "схожі квартири", other: "схожих квартир" })} ▼`,
  from: (price) => `від ${price}`,
  upTo: (price) => `до ${price}`,
  yourFilters: (filters) => `Ваші фільтри: ${filters}.`,
  noFilters: "Фільтри не задано.",
  changeSettings: "Змінити налаштування",
  unreachable: (sites) => `Не вдалося завантажити: ${sites}.`,
  loading: "Reality Scanner: шукаю схожі квартири…",
  noneFound: (layout, filtered) => `Схожих квартир ${layout} не знайдено${filtered ? " за вашими фільтрами" : ""}`,
  error: "Не вдалося завантажити інші сайти",
  reload: "Розширення оновлено — оновіть сторінку",
  similarFlats: "Схожі квартири",
  settings: "Налаштування",
  settingsHint: "Налаштування: діапазон цін, лише з меблями",
  minimize: "Згорнути",
  dismiss: "Закрити",
  showOnSites: "Показувати на сайтах",
  worksOn: (sites, more) =>
    `Працює на ${sites} і ще ${more} ${plural(ukRules, more, { one: "сайті", other: "сайтах" })}.`,
  filtersIntro:
    "Показувати лише схожі квартири, що відповідають цим фільтрам. Без діапазону цін показуються квартири в межах ±5 000 Kč від оренди в оголошенні (±30% для продажу).",
  rentTitle: "Оренда на місяць",
  rentHint: "Для оголошень про оренду (pronájem).",
  saleTitle: "Ціна купівлі",
  saleHint: "Для оголошень про продаж (prodej).",
  rangeFrom: "Від",
  rangeTo: "До",
  any: "будь-яка",
  furnishedOnly: "Лише квартири з меблями",
  furnishedHint: "Повністю мебльовані (vybavený / zařízený).",
  reset: "Скинути",
  saved: "Збережено ✓",
};

export const t: Messages = { en, cs, uk }[locale];
