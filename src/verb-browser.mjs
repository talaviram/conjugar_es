import { conjugationParts } from "./conjugation-highlights.mjs";
import { createPracticeHistory } from "./practice-history.mjs";
import { setupPracticeSettings } from "./practice-settings.mjs";
import { setupQuizDialog } from "./quiz-dialog.mjs";
import { createTranslationButton, setupTranslationDialog } from "./translation-dialog.mjs";
import { etiquetasDeFormas, formasNoPersonales, openVerbDatabase } from "./verb-database.mjs";
import { normalizeSearch, openVerbSearch } from "./verb-search.mjs";
import { translationLanguages, translationPreferences } from "./verb-translation.mjs";

const number = new Intl.NumberFormat("es-ES");
const alphabetical = new Intl.Collator("es", { sensitivity: "variant" });
const pageSize = 25;
const personRows = [
  ["yo", "yo"], ["tú", "tú"], ["vos", "vos"], ["él", "él / ella / usted"],
  ["nosotros", "nosotros / nosotras"], ["vosotros", "vosotros / vosotras"], ["ellos", "ellos / ellas / ustedes"],
];
const commandRows = [
  ["tú", "tú"], ["vos", "vos"], ["usted", "usted"], ["nosotros", "nosotros / nosotras"],
  ["vosotros", "vosotros / vosotras"], ["ustedes", "ustedes"],
];
const groups = [
  { id: "indicativo", title: "Indicativo", matrices: [
    ["Tiempos simples", ["presente_indicativo", "preterito_imperfecto_indicativo", "preterito_perfecto_simple", "futuro_simple_indicativo", "condicional_simple"]],
    ["Tiempos compuestos", ["preterito_perfecto_compuesto_indicativo", "preterito_pluscuamperfecto_indicativo", "preterito_anterior", "futuro_compuesto_indicativo", "condicional_compuesto"]],
  ] },
  { id: "subjuntivo", title: "Subjuntivo", matrices: [
    ["Tiempos simples", ["presente_subjuntivo", "preterito_imperfecto_subjuntivo_ra", "preterito_imperfecto_subjuntivo_se", "futuro_simple_subjuntivo"]],
    ["Tiempos compuestos", ["preterito_perfecto_compuesto_subjuntivo", "preterito_pluscuamperfecto_subjuntivo_ra", "preterito_pluscuamperfecto_subjuntivo_se", "futuro_compuesto_subjuntivo"]],
  ] },
  { id: "imperativo", title: "Imperativo", matrices: [
    [null, ["imperativo_afirmativo", "imperativo_negativo"]],
  ], people: commandRows },
  { id: "formas-no-personales", title: "Formas no personales" },
];
const usageLabels = { none: "No pronominal", optional: "También pronominal", required: "Solo pronominal" };
const regularityLabels = { regular: "Regular", irregular: "Irregular", mixed: "Regular e irregular" };

const catalogView = document.getElementById("catalogo");
const detailView = document.getElementById("detalle");
const searchForm = document.getElementById("busqueda");
const input = document.getElementById("consulta");
const clear = document.getElementById("borrar");
const status = document.getElementById("resultado");
const sortControl = document.getElementById("orden");
const rankingOption = sortControl.querySelector("[value=ranking]");
const panel = document.getElementById("tabla-catalogo");
const nameHeading = document.getElementById("columna-verbo");
const matchesHeading = document.getElementById("columna-coincidencia");
const rankHeading = document.getElementById("columna-ranking");
const pronominalHelp = document.getElementById("ayuda-pronominal");
const pronominalHelpButton = document.getElementById("abrir-ayuda-pronominal");
const supportsHelpPopover = typeof pronominalHelp.hidePopover === "function";
pronominalHelpButton.hidden = !supportsHelpPopover;
const rows = document.getElementById("verbos");
const paging = document.getElementById("paginacion");
const previous = document.getElementById("anterior");
const next = document.getElementById("siguiente");
const pageDescription = document.getElementById("pagina");
const settings = document.getElementById("ajustes");
const settingsButton = document.getElementById("abrir-ajustes");
const settingsTabs = [...settings.querySelectorAll("[role=tab]")];
const defaultLanguage = document.getElementById("idioma-predeterminado");
const practiceHistory = createPracticeHistory();
const renderPracticeSettings = setupPracticeSettings(document.getElementById("ajustes-practica"), practiceHistory);
const sources = document.getElementById("fuentes");
const preferences = translationPreferences();
const translationDialog = document.getElementById("traduccion");
const openTranslation = setupTranslationDialog(translationDialog, preferences);
const translationButton = (verb) => createTranslationButton(verb, openTranslation);

for (const [code, label] of Object.entries(translationLanguages)) {
  defaultLanguage.add(new Option(label, code));
}

function selectSettingsTab(selectedTab) {
  for (const tab of settingsTabs) {
    const active = tab === selectedTab;
    tab.setAttribute("aria-selected", active);
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
  }
  if (selectedTab.id === "pestana-practica") renderPracticeSettings();
}

for (const [index, tab] of settingsTabs.entries()) {
  tab.addEventListener("click", () => selectSettingsTab(tab));
  tab.addEventListener("keydown", (event) => {
    let target;
    switch (event.key) {
      case "ArrowLeft": target = settingsTabs.at(index - 1); break;
      case "ArrowRight": target = settingsTabs[(index + 1) % settingsTabs.length]; break;
      case "Home": target = settingsTabs[0]; break;
      case "End": target = settingsTabs.at(-1); break;
      default: return;
    }
    event.preventDefault();
    selectSettingsTab(target);
    target.focus();
  });
}

settingsButton.addEventListener("click", () => {
  defaultLanguage.value = preferences.read() ?? "";
  selectSettingsTab(settingsTabs[0]);
  settings.showModal();
});
defaultLanguage.addEventListener("change", () => {
  if (defaultLanguage.value) preferences.save(defaultLanguage.value);
  else preferences.clear();
});

for (const option of settings.querySelectorAll(".person-options input")) {
  const key = `conjugar.showPerson.${option.value}`;
  const hideClass = `hide-${option.value}`;
  try {
    option.checked = localStorage.getItem(key) !== "false";
  } catch {
    // The checked markup provides the default when storage is unavailable.
  }
  detailView.classList.toggle(hideClass, !option.checked);
  option.addEventListener("change", () => {
    detailView.classList.toggle(hideClass, !option.checked);
    try {
      localStorage.setItem(key, String(option.checked));
    } catch {
      // The current page still applies the choice when storage is blocked.
    }
  });
}

let database;
let catalog;
let searchRequest;
let rankingRequest;
let timer;
let revision = 0;
let page = 1;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(text, href, className, route = false) {
  const anchor = node("a", text, className);
  anchor.href = href;
  if (route) anchor.dataset.route = "";
  return anchor;
}

function address({ query, pageNumber = 1, verb, sort }) {
  const url = new URL(location.pathname, location.href);
  if (query.trim()) url.searchParams.set("q", query);
  if (sort !== "ranking") url.searchParams.set("orden", sort);
  if (pageNumber > 1) url.searchParams.set("pagina", pageNumber);
  if (verb) url.searchParams.set("verbo", verb);
  return url;
}

function route() {
  const params = new URLSearchParams(location.search);
  const requestedPage = Number(params.get("pagina"));
  const sort = params.get("orden");
  return {
    query: (params.get("q") ?? "").slice(0, 60),
    pageNumber: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
    verb: params.get("verbo"),
    sort: sort === "az" || sort === "za" ? sort : "ranking",
  };
}

function navigate(url) {
  if (location.href !== url.href) history.pushState(null, "", url);
  window.scrollTo(0, 0);
  showRoute(true);
}

function focusPage(element, focus) {
  if (!focus) return;
  element.tabIndex = -1;
  element.focus({ preventScroll: true });
}

function positionPronominalHelp() {
  if (!pronominalHelp.matches(":popover-open")) return;
  const { top, right, bottom } = pronominalHelpButton.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  if (bottom < 0 || top > clientHeight) {
    pronominalHelp.hidePopover();
    return;
  }

  const inset = 12;
  const gap = 8;
  const spaceAbove = top - gap - inset;
  const spaceBelow = clientHeight - bottom - gap - inset;
  const naturalHeight = pronominalHelp.scrollHeight + pronominalHelp.offsetHeight - pronominalHelp.clientHeight;
  const opensAbove = spaceBelow < naturalHeight && spaceAbove > spaceBelow;
  pronominalHelp.style.maxHeight = `${opensAbove ? spaceAbove : spaceBelow}px`;

  const { offsetWidth, offsetHeight } = pronominalHelp;
  pronominalHelp.style.left = `${Math.max(inset, Math.min(right - offsetWidth, clientWidth - offsetWidth - inset))}px`;
  pronominalHelp.style.top = `${opensAbove ? top - offsetHeight - gap : bottom + gap}px`;
}

function showAnswers(cell, answers, query) {
  if (answers.length === 0) {
    cell.append(node("span", "—", "empty-cell"));
    return;
  }
  for (const { text, parts } of answers) {
    const line = node("span", undefined, "answer");
    const matched = query && normalizeSearch(text) === query;
    const content = matched ? node("mark", undefined, "matched") : line;
    if (parts) {
      const { prefix, stem, ending, clitic, changed } = parts;
      content.append(prefix, changed && stem ? node("span", stem, "changed") : stem);
      if (ending) content.append(node("strong", ending, "ending"));
      content.append(clitic);
    } else {
      content.textContent = text;
    }
    if (matched) line.append(content);
    cell.append(line);
  }
}

function rowHeader(text) {
  const cell = node("th", text);
  cell.scope = "row";
  return cell;
}

async function conjugationAnswers(verb, tense, person) {
  const [answers, regular] = await Promise.all([
    database.forms(verb, tense, person), database.regularPatterns(verb, tense, person),
  ]);
  return answers.map((text) => ({ text, parts: conjugationParts(text, regular) }));
}

function detailTable(label, headings, dataRows, query, caption = false) {
  const container = node("div", undefined, "panel conjugation-table");
  const table = node("table");
  if (caption) table.createCaption().textContent = label;
  else table.setAttribute("aria-label", label);
  if (headings) {
    const heading = table.createTHead().insertRow();
    for (const text of headings) {
      const cell = node("th", text);
      cell.scope = "col";
      heading.append(cell);
    }
  }

  const body = table.createTBody();
  for (const [name, columns, person] of dataRows) {
    const row = body.insertRow();
    if (person) row.dataset.person = person;
    row.append(rowHeader(name));
    for (const answers of columns) showAnswers(row.insertCell(), answers, query);
  }
  container.append(table);
  return container;
}

async function conjugationTables(verb, group, title, forms, query) {
  const label = title ? `${group.title} · ${title}` : group.title;
  const people = group.people ?? personRows;
  const dataRows = await Promise.all(people.map(async ([person, name]) => [
    name, await Promise.all(forms.map((tense) => conjugationAnswers(verb, tense, person))), person,
  ]));
  const names = forms.map((form) => etiquetasDeFormas[form]);
  const wide = detailTable(label, ["Persona", ...names], dataRows, query);
  wide.classList.add("wide-conjugations");

  const cards = node("div", undefined, "conjugation-cards");
  for (const [index, name] of names.entries()) {
    const tenseRows = dataRows.map(([name, columns, person]) => [name, [columns[index]], person]);
    cards.append(detailTable(name, null, tenseRows, query, true));
  }
  const layout = document.createDocumentFragment();
  layout.append(wide, cards);
  return layout;
}

async function nonpersonalTable(verb, query) {
  const dataRows = await Promise.all(formasNoPersonales.map(async (form) => [
    etiquetasDeFormas[form], [await conjugationAnswers(verb, form, null)],
  ]));
  const panel = detailTable("Formas no personales", null, dataRows, query);
  panel.classList.add("nonpersonal");
  return panel;
}

async function renderGroup(verb, group, query) {
  const section = node("section", undefined, "form-group");
  section.id = group.id;
  section.append(node("h2", group.title));
  if (group.matrices) {
    const matrices = await Promise.all(group.matrices.map(([title, forms]) => conjugationTables(verb, group, title, forms, query)));
    for (const [index, [title]] of group.matrices.entries()) {
      if (title) section.append(node("h3", title));
      section.append(matrices[index]);
    }
  } else {
    section.append(await nonpersonalTable(verb, query));
  }
  return section;
}

async function showDetail(current, version, focus) {
  const entry = catalog.getVerb(current.verb);
  const back = link("Volver a los verbos", address({ ...current, verb: null }), "back", true);
  const title = node("h1", entry?.selected ?? "Verbo no encontrado");
  title.id = "titulo-verbo";
  const titleRow = node("div", undefined, "verb-title");
  if (entry) titleRow.append(translationButton(entry.selected));
  titleRow.append(title);
  detailView.replaceChildren(back, titleRow);
  document.title = entry ? `${entry.selected} · Conjugar` : "Verbo no encontrado · Conjugar";
  focusPage(title, focus);
  if (!entry) return;

  const meta = node("div", undefined, "detail-meta");
  if (Object.hasOwn(regularityLabels, entry.regularity)) {
    meta.append(node("span", regularityLabels[entry.regularity], `regularity-label ${entry.regularity}`));
  }
  meta.append(node("span", usageLabels[entry.pronominal]));
  const alternate = entry.choices.find((choice) => choice !== entry.selected);
  if (alternate) {
    const text = alternate === entry.lemma ? "Ver forma no pronominal" : "Ver forma pronominal";
    meta.append(link(text, address({ ...current, verb: alternate }), undefined, true));
  }
  const menu = node("nav", undefined, "detail-menu");
  menu.setAttribute("aria-label", "Secciones de conjugación");
  for (const group of groups) menu.append(link(group.title, `#${group.id}`));
  const loading = node("p", "Cargando conjugaciones…", "result-status");
  loading.setAttribute("role", "status");
  detailView.append(meta, loading);

  try {
    const tables = await Promise.all(groups.map((group) => renderGroup(entry.selected, group, normalizeSearch(current.query))));
    if (version !== revision) return;
    const legend = node("p", undefined, "change-legend");
    legend.append(node("strong", "Terminación", "ending"), " · ",
      node("span", "Cambio de raíz, grafía o forma", "changed"), " respecto al modelo regular.");
    loading.replaceWith(menu, legend, ...tables);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    if (version !== revision) return;
    loading.textContent = "No se pudieron cargar las conjugaciones. Vuelve a abrir el verbo para intentarlo de nuevo.";
    console.error(error);
  }
}

function frequencyRanks() {
  rankingRequest ??= Promise.all([database.verbFrequencies(), catalog.search("", { sort: "frequency" })])
    .then(([counts, entries]) => {
      const ranks = new Map();
      for (const { lemma } of entries) {
        if (Object.hasOwn(counts, lemma)) ranks.set(lemma, ranks.size + 1);
      }
      return ranks;
    }).catch((error) => {
      rankingRequest = undefined;
      console.error(error);
      return new Map();
    });
  return rankingRequest;
}

function sortEntries(entries, sort, ranks) {
  const direction = sort === "za" ? -1 : 1;
  const unranked = ranks.size + 1;
  return [...entries].sort((first, second) => {
    const rankDifference = sort === "ranking"
      ? (ranks.get(first.lemma) ?? unranked) - (ranks.get(second.lemma) ?? unranked)
      : 0;
    return rankDifference || direction * alphabetical.compare(first.verb ?? first.name, second.verb ?? second.name);
  });
}

async function showCatalog(current, version, focus) {
  input.value = current.query;
  clear.hidden = input.value.length === 0;
  sortControl.value = current.sort;
  sortControl.disabled = false;
  document.title = "Conjugar · Verbos del español";
  focusPage(catalogView, focus);
  if (searchRequest?.query !== current.query) {
    searchRequest = { query: current.query, promise: catalog.search(current.query) };
    status.textContent = "Buscando verbos…";
  }
  try {
    const [matches, ranks] = await Promise.all([searchRequest.promise, frequencyRanks()]);
    if (version !== revision) return;
    rankingOption.disabled = ranks.size === 0;
    const sort = rankingOption.disabled && current.sort === "ranking" ? "az" : current.sort;
    sortControl.value = sort;
    const entries = sortEntries(matches, sort, ranks);
    const count = entries.length;
    const pages = Math.ceil(count / pageSize);
    page = Math.max(1, Math.min(current.pageNumber, pages));
    const showMatches = entries.some((entry) => entry.form);
    const query = normalizeSearch(current.query);
    matchesHeading.hidden = !showMatches;
    nameHeading.removeAttribute("aria-sort");
    rankHeading.removeAttribute("aria-sort");
    if (sort === "ranking") rankHeading.setAttribute("aria-sort", "ascending");
    else nameHeading.setAttribute("aria-sort", sort === "za" ? "descending" : "ascending");
    const body = document.createDocumentFragment();
    for (const entry of entries.slice((page - 1) * pageSize, page * pageSize)) {
      const row = node("tr");
      const name = row.insertCell();
      const verb = entry.verb ?? entry.name;
      const actions = node("div", undefined, "verb-cell");
      actions.append(translationButton(verb), link(verb, address({ ...current, pageNumber: page, verb, sort }), undefined, true));
      name.append(actions);
      if (showMatches) {
        const answers = entry.form ? [{ text: entry.form }] : [];
        const mainMatch = row.insertCell();
        mainMatch.className = "match-column";
        showAnswers(mainMatch, answers, query);
        if (answers.length) {
          const compactMatch = node("div", undefined, "compact-match");
          showAnswers(compactMatch, answers, query);
          name.append(compactMatch);
        }
      }
      const usage = row.insertCell();
      usage.className = "usage-column";
      usage.textContent = usageLabels[entry.pronominal];
      const rank = ranks.get(entry.lemma);
      const rankCell = row.insertCell();
      rankCell.className = "rank-column";
      rankCell.textContent = rank ? number.format(rank) : "—";
      if (!rank) rankCell.title = rankingOption.disabled ? "Ranking no disponible" : "Sin datos en CORPES XXI";
      body.append(row);
    }
    rows.replaceChildren(body);
    panel.hidden = count === 0;
    paging.hidden = pages < 2;
    previous.disabled = page === 1;
    next.disabled = page === pages;
    pageDescription.textContent = `Página ${number.format(page)} de ${number.format(pages)}`;
    status.textContent = count === 0 ? "No se encontraron verbos." : `${number.format(count)} ${count === 1 ? "verbo" : "verbos"}`;
  } catch (error) {
    if (version !== revision) return;
    searchRequest = undefined;
    panel.hidden = true;
    status.textContent = "No se pudo completar la búsqueda. Vuelve a intentarlo.";
    console.error(error);
  }
}

function showRoute(focus = false) {
  if (!catalog) return;
  if (translationDialog.open) translationDialog.close();
  if (supportsHelpPopover && pronominalHelp.matches(":popover-open")) pronominalHelp.hidePopover();
  clearTimeout(timer);
  const version = ++revision;
  const current = route();
  catalogView.hidden = Boolean(current.verb);
  detailView.hidden = !current.verb;
  if (current.verb) showDetail(current, version, focus);
  else showCatalog(current, version, focus);
}

function queueSearch(delay) {
  history.replaceState(null, "", address({ ...route(), query: input.value, pageNumber: 1 }));
  clear.hidden = input.value.length === 0;
  ++revision;
  clearTimeout(timer);
  timer = setTimeout(showRoute, delay);
}

input.addEventListener("input", (event) => {
  if (!event.isComposing) queueSearch(140);
});
input.addEventListener("compositionend", () => queueSearch(140));
searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  queueSearch(0);
});
clear.addEventListener("click", () => {
  input.value = "";
  input.focus();
  queueSearch(0);
});
sortControl.addEventListener("change", () => {
  history.pushState(null, "", address({ ...route(), pageNumber: 1, sort: sortControl.value }));
  showRoute();
});
previous.addEventListener("click", () => navigate(address({ ...route(), pageNumber: page - 1 })));
next.addEventListener("click", () => navigate(address({ ...route(), pageNumber: page + 1 })));
document.addEventListener("click", (event) => {
  const anchor = event.target.closest("a[data-route]");
  if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(new URL(anchor.href));
});
window.addEventListener("popstate", () => showRoute());
if (supportsHelpPopover) {
  pronominalHelp.addEventListener("toggle", positionPronominalHelp);
  window.addEventListener("resize", positionPronominalHelp);
  window.addEventListener("scroll", positionPronominalHelp, { passive: true });
}

try {
  database = await openVerbDatabase(new URL("../verbs/manifest.json", import.meta.url));
  catalog = await openVerbSearch(database);
  setupQuizDialog(document.getElementById("prueba"), document.getElementById("abrir-prueba"), {
    database,
    catalog,
    translationButton,
    practiceHistory,
    formGroups: groups.map(({ title, matrices }) => [title, matrices ? matrices.flatMap(([, forms]) => forms) : formasNoPersonales]),
    getPeople: () => personRows.map(([person]) => person).filter((person) => !detailView.classList.contains(`hide-${person}`)),
  });
  const { source, frequencySource } = database;
  const conjugations = node("li");
  conjugations.append(link(source.title, source.url), ` de ${source.authors}, a partir de la base del conjugador del Molino de Ideas. `,
    link(source.license, source.licenseUrl), ". Datos adaptados para este catálogo.");
  sources.append(conjugations);
  if (frequencySource) {
    const frequency = node("li");
    frequency.append("Frecuencias de la Real Academia Española ", link(`(CORPES XXI ${frequencySource.version})`, frequencySource.url), ". ",
      link(frequencySource.license, frequencySource.licenseFile), `. ${frequencySource.changes}`);
    sources.append(frequency);
  }
  showRoute();
} catch (error) {
  status.textContent = "No se pudo cargar el catálogo. Vuelve a cargar la página para intentarlo de nuevo.";
  console.error(error);
}
