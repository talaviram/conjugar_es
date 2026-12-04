import { foldSpanishSpelling } from "./spanish-spelling.mjs";
import { etiquetasDeFormas, formasNoPersonales } from "./verb-database.mjs";

const collator = new Intl.Collator("es", { sensitivity: "variant" });
const persons = ["yo", "tú", "vos", "él", "nosotros", "vosotros", "ellos"];
const cells = Object.keys(etiquetasDeFormas).flatMap((tense) => (
  formasNoPersonales.includes(tense) ? [[tense, null]] : persons.map((person) => [tense, person])
));

function normalizedText(text) {
  return text.toLowerCase().normalize("NFC").trim()
    .replace(/^[¡¿]+|[!?.]+$/gu, "").trim().replace(/\s+/gu, " ");
}

export function normalizeSearch(text) {
  return foldSpanishSpelling(normalizedText(text));
}

function editDistance(query, name, limit) {
  if (Math.abs(query.length - name.length) > limit) return limit + 1;
  let older;
  let previous = Array.from({ length: name.length + 1 }, (_, index) => index);
  for (let row = 1; row <= query.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= name.length; column += 1) {
      const cost = Number(query[row - 1] !== name[column - 1]);
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
      if (row > 1 && column > 1 && query[row - 1] === name[column - 2] && query[row - 2] === name[column - 1]) {
        current[column] = Math.min(current[column], older[column - 2] + 1);
      }
    }
    older = previous;
    previous = current;
  }
  return previous[name.length];
}

function lemmaRank(query, name) {
  if (name === query) return 0;
  if (name.startsWith(query)) return 2;
  if (name.includes(query)) return 3;
  if (query.length < 3 || query.includes(" ")) return Infinity;
  const limit = query.length < 6 ? 1 : 2;
  const distance = editDistance(query, name, limit);
  return distance <= limit ? 3 + distance : Infinity;
}

function candidateWords(word) {
  const words = [word];
  if (word.length >= 4 && /(?:me|te|se)$/u.test(word)) words.push(word.slice(0, -2));
  if (word.endsWith("nos")) words.push(`${word.slice(0, -3)}s`);
  if (word.endsWith("os")) words.push(`${word.slice(0, -2)}d`);
  if (word === "iros" || word === "idos") words.push("id");
  return words;
}

async function loadJSON(url, fetchImpl) {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Could not load verb search data (${response.status}): ${url}`);
  return response.json();
}

export async function openVerbSearch(database, fetchImpl = globalThis.fetch) {
  const files = database.searchFiles;
  if (!files) throw new Error("Verb search index is missing");
  const catalog = (await loadJSON(files.catalog, fetchImpl)).map(([lemma, pronominal, regularity]) => {
    const name = pronominal === "required" ? `${lemma}se` : lemma;
    const choices = pronominal === "optional" ? [lemma, `${lemma}se`] : [name];
    return { lemma, name, pronominal, regularity, choices, searchTerms: [...new Set([lemma, ...choices].map(normalizeSearch))] };
  });
  const sortNames = (first, second) => collator.compare(first.name, second.name);
  const entries = [...catalog].sort(sortNames);
  const byLemma = new Map(catalog.map((entry) => [entry.lemma, entry]));
  const shards = new Map();

  function getVerb(infinitive) {
    const name = normalizedText(infinitive);
    const withSe = name.endsWith("se");
    const entry = byLemma.get(withSe ? name.slice(0, -2) : name);
    if (!entry || (withSe && entry.pronominal === "none")) return undefined;
    return { ...entry, selected: withSe ? name : entry.name };
  }

  async function candidates(word) {
    const prefix = word.slice(0, 2);
    if (!Object.hasOwn(files.forms, prefix)) return [];
    if (!shards.has(prefix)) {
      shards.set(prefix, loadJSON(files.forms[prefix], fetchImpl).catch((error) => {
        shards.delete(prefix);
        throw error;
      }));
    }
    const entries = await shards.get(prefix);
    return Object.hasOwn(entries, word) ? entries[word] : [];
  }

  async function match(entry, query, spelling) {
    let accentMatch;
    let fewestChanges = Infinity;
    for (const verb of entry.choices) {
      const forms = await Promise.all(cells.map(([tense, person]) => database.forms(verb, tense, person)));
      for (const answers of forms) {
        for (const form of answers) {
          if (form === spelling) return { verb, form };
          if (normalizeSearch(form) !== query) continue;
          const changes = [...form].filter((letter, index) => letter !== spelling[index]).length;
          if (changes < fewestChanges) {
            accentMatch = { verb, form };
            fewestChanges = changes;
          }
        }
      }
    }
    return accentMatch;
  }

  async function search(rawQuery, { sort = "relevance" } = {}) {
    const spelling = normalizedText(rawQuery.slice(0, 60));
    const query = normalizeSearch(spelling);
    const frequency = sort === "frequency" ? await database.verbFrequencies() : null;
    const compareMatches = frequency
      ? (first, second) => (frequency[second.lemma] ?? 0) - (frequency[first.lemma] ?? 0) || sortNames(first, second)
      : sortNames;
    if (!query) return frequency ? [...entries].sort(compareMatches) : entries;

    const ranked = new Map();
    for (const entry of catalog) {
      const rank = Math.min(...entry.searchTerms.map((term) => lemmaRank(query, term)));
      if (!Number.isFinite(rank)) continue;
      const verb = entry.choices.find((choice) => normalizeSearch(choice) === query) ?? entry.name;
      ranked.set(entry.lemma, { ...entry, verb, rank });
    }

    if (query.length >= 2 && /^[a-z ]+$/u.test(query)) {
      const words = candidateWords(query.split(" ").at(-1));
      const indices = new Set((await Promise.all(words.map(candidates))).flat());
      await Promise.all([...indices].map(async (index) => {
        const entry = catalog[index];
        const existing = ranked.get(entry.lemma);
        if (existing?.rank === 0) return;
        const result = await match(entry, query, spelling);
        if (result) ranked.set(entry.lemma, { ...entry, ...result, rank: 1 });
      }));
    }

    return [...ranked.values()].sort((first, second) => first.rank - second.rank || compareMatches(first, second));
  }

  return { entries, getVerb, search };
}
