import { etiquetasDeFormas, formasNoPersonales } from "./verb-database.mjs";

const a1 = ["presente_indicativo", "infinitivo", "participio"];
const a2 = [...a1, "preterito_imperfecto_indicativo", "preterito_perfecto_simple",
  "preterito_perfecto_compuesto_indicativo", "imperativo_afirmativo", "gerundio"];
const b1 = [...a2, "futuro_simple_indicativo", "condicional_simple", "preterito_pluscuamperfecto_indicativo",
  "presente_subjuntivo", "imperativo_negativo"];
const b21 = [...b1, "preterito_imperfecto_subjuntivo_ra", "preterito_imperfecto_subjuntivo_se",
  "preterito_perfecto_compuesto_subjuntivo", "futuro_compuesto_indicativo"];
const b22 = [...b21, "preterito_pluscuamperfecto_subjuntivo_ra", "preterito_pluscuamperfecto_subjuntivo_se",
  "condicional_compuesto", "infinitivo_compuesto"];

export const quizPresets = Object.freeze({
  A1: Object.freeze(a1),
  A2: Object.freeze(a2),
  B1: Object.freeze(b1),
  "B2.1": Object.freeze(b21),
  "B2.2": Object.freeze(b22),
});

export const quizSizes = Object.freeze([10, 20, 30]);
export const quizPools = Object.freeze([50, 100, 200, "all"]);

export class QuizPoolError extends RangeError {
  constructor(kind, required, available, message) {
    super(message);
    this.kind = kind;
    this.required = required;
    this.available = available;
  }
}

const defaultPeople = ["yo", "tú", "vos", "él", "nosotros", "vosotros", "ellos"];
const commandPeople = { él: "usted", ellos: "ustedes" };

function shuffled(values, random) {
  const items = [...values];
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

async function questionFor(database, verb, forms, people, random) {
  for (const form of shuffled(forms, random)) {
    let candidates = people;
    if (formasNoPersonales.includes(form)) candidates = [null];
    else if (form.startsWith("imperativo_")) {
      candidates = people.filter((person) => person !== "yo").map((person) => commandPeople[person] ?? person);
    }
    for (const person of shuffled(candidates, random)) {
      const answers = await database.forms(verb, form, person);
      if (!answers.length) continue;
      if (form !== "infinitivo") return { verb, form, person, answers };
      const [cue] = await database.forms(verb, "gerundio");
      if (cue) return { verb, form, person, answers, cue };
    }
  }
  return null;
}

async function sampleQuestions(database, entries, count, kind, forms, people, random) {
  if (!count) return [];
  if (entries.length < count) {
    throw new QuizPoolError(kind, count, entries.length,
      `The pool contains ${entries.length} ${kind} verbs. The quiz requires ${count}.`);
  }
  const verbs = shuffled(entries, random);
  const questions = [];
  let offset = 0;
  while (questions.length < count && offset < verbs.length) {
    const batch = verbs.slice(offset, offset + count - questions.length);
    const results = await Promise.all(batch.map(({ name }) => questionFor(database, name, forms, people, random)));
    questions.push(...results.filter(Boolean));
    offset += batch.length;
  }
  if (questions.length !== count) {
    throw new QuizPoolError(kind, count, questions.length,
      `${questions.length} ${kind} verbs have the selected forms. The quiz requires ${count}.`);
  }
  return questions;
}

export async function createQuiz(database, catalog, {
  count, level = "A1", forms = quizPresets[level], pool = "all", irregularPercent = 50,
  people = defaultPeople, random = Math.random,
}) {
  if (!quizSizes.includes(count) || !quizPools.includes(pool) ||
      !Number.isFinite(irregularPercent) || irregularPercent < 0 || irregularPercent > 100 ||
      !Array.isArray(forms) || !forms.length || forms.some((form) => !Object.hasOwn(etiquetasDeFormas, form))) {
    throw new RangeError("Invalid quiz options");
  }

  let entries = catalog.entries;
  if (pool !== "all") {
    const [ranked, counts] = await Promise.all([catalog.search("", { sort: "frequency" }), database.verbFrequencies()]);
    entries = ranked.filter(({ lemma }) => Object.hasOwn(counts, lemma)).slice(0, pool);
  }

  const regular = entries.filter(({ regularity }) => regularity === "regular");
  const irregular = entries.filter(({ regularity }) => regularity === "irregular" || regularity === "mixed");
  const irregularCount = Math.round(count * irregularPercent / 100);
  const [regularQuestions, irregularQuestions] = await Promise.all([
    sampleQuestions(database, regular, count - irregularCount, "regular", forms, people, random),
    sampleQuestions(database, irregular, irregularCount, "irregular", forms, people, random),
  ]);
  return shuffled([...regularQuestions, ...irregularQuestions], random);
}
