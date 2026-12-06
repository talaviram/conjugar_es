import { comparePracticeRank, rankPracticeContexts } from "./practice-history.mjs";
import { etiquetasDeFormas, formasNoPersonales, VerbDataError } from "./verb-database.mjs";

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
const simpleNonPersonalForms = new Set(["infinitivo", "gerundio", "participio"]);

export function validQuizFormWeight(weight) {
  return Number.isInteger(weight) && weight >= 1 && weight <= 100;
}

export function quizFormWeight(form, weights) {
  const weight = weights?.[form];
  if (validQuizFormWeight(weight)) return weight;
  return simpleNonPersonalForms.has(form) ? 10 : 50;
}

function shuffled(values, random) {
  const items = [...values];
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

function* weightedFormOrder(choices, random) {
  const remaining = [...choices];
  let total = remaining.reduce((sum, { weight }) => sum + weight, 0);
  while (remaining.length > 1) {
    let draw = random() * total;
    const index = remaining.findIndex(({ weight }) => (draw -= weight) < 0);
    const [{ form, weight }] = remaining.splice(index, 1);
    total -= weight;
    yield form;
  }
  if (remaining.length) yield remaining[0].form;
}

function peopleFor(form, people) {
  if (formasNoPersonales.includes(form)) return [null];
  if (form.startsWith("imperativo_")) {
    return people.filter((person) => person !== "yo").map((person) => commandPeople[person] ?? person);
  }
  return people;
}

async function questionAt(database, verb, form, person) {
  const answers = await database.forms(verb, form, person);
  if (!answers.length) return null;
  if (form !== "infinitivo") return { verb, form, person, answers };
  const [cue] = await database.forms(verb, "gerundio");
  return cue ? { verb, form, person, answers, cue } : null;
}

async function questionFor(database, verb, choices, people, random, preferred) {
  for (const { form, person } of preferred) {
    const question = await questionAt(database, verb, form, person);
    if (question) return question;
  }
  for (const form of weightedFormOrder(choices, random)) {
    for (const person of shuffled(peopleFor(form, people), random)) {
      const question = await questionAt(database, verb, form, person);
      if (question) return question;
    }
  }
  return null;
}

function practiceFocus(practice, forms, people, random, prioritizeWeakForms) {
  if (!prioritizeWeakForms || !practice.length) return () => [];

  const inQuiz = ({ form, person }) => forms.includes(form) && peopleFor(form, people).includes(person);
  const shared = rankPracticeContexts(practice).filter(inQuiz);
  const total = shared.reduce((sum, { score }) => sum + score, 0);
  return (entry) => {
    const own = entry?.contexts.filter(inQuiz).sort((first, second) => second.score - first.score);
    if (own?.length) return own;
    // Keep variety across new verbs while giving difficult forms more opportunities to appear.
    if (!shared.length || random() >= 0.5) return [];
    let remaining = random() * total;
    const focus = shared.find(({ score }) => (remaining -= score) < 0);
    return focus ? [focus] : [];
  };
}

async function collectQuestions(entries, count, makeQuestion) {
  const questions = [];
  let offset = 0;
  while (questions.length < count && offset < entries.length) {
    const batch = entries.slice(offset, offset + count - questions.length);
    const results = await Promise.all(batch.map(makeQuestion));
    questions.push(...results.filter(Boolean));
    offset += batch.length;
  }
  return questions;
}

async function quizEntries(database, catalog, pool) {
  if (pool === "all") return catalog.entries;
  const [ranked, counts] = await Promise.all([catalog.search("", { sort: "frequency" }), database.verbFrequencies()]);
  return ranked.filter(({ lemma }) => Object.hasOwn(counts, lemma)).slice(0, pool);
}

function isIrregular({ regularity }) {
  return regularity === "irregular" || regularity === "mixed";
}

export async function createQuiz(database, catalog, {
  count, level = "A1", forms = quizPresets[level], formWeights, pool = "all", irregularPercent = 50,
  reviewPercent = 0, practice = [], prioritizeWeakForms = true, people = defaultPeople, random = Math.random,
}) {
  if (!quizSizes.includes(count) || !quizPools.includes(pool) ||
      !Number.isFinite(irregularPercent) || irregularPercent < 0 || irregularPercent > 100 ||
      !Number.isFinite(reviewPercent) || reviewPercent < 0 || reviewPercent > 100 ||
      !Array.isArray(forms) || !forms.length || forms.some((form) => !Object.hasOwn(etiquetasDeFormas, form))) {
    throw new RangeError("Invalid quiz options");
  }

  const entries = await quizEntries(database, catalog, pool);
  const regular = entries.filter(({ regularity }) => regularity === "regular");
  const irregular = entries.filter(isIrregular);
  const irregularCount = Math.round(count * irregularPercent / 100);
  const groups = [
    { entries: regular, slots: count - irregularCount, kind: "regular" },
    { entries: irregular, slots: irregularCount, kind: "irregular" },
  ];
  const history = new Map(practice.map((entry) => [entry.verb, entry]));
  const reviewTarget = Math.round(count * reviewPercent / 100);
  const focus = practiceFocus(practice, forms, people, random, prioritizeWeakForms);
  const choices = forms.map((form) => ({ form, weight: quizFormWeight(form, formWeights) }));
  const makeQuestion = ({ name }) => questionFor(database, name, choices, people, random, focus(history.get(name)));
  const compareVerbs = (first, second) => comparePracticeRank(history.get(first), history.get(second));

  const candidates = await Promise.all(groups.map(async ({ entries, slots, kind }) => {
    if (entries.length < slots) {
      throw new QuizPoolError(kind, slots, entries.length,
        `The pool contains ${entries.length} ${kind} verbs. The quiz requires ${slots}.`);
    }
    const saved = entries.filter(({ name }) => history.has(name)).sort((first, second) => compareVerbs(first.name, second.name));
    const fresh = shuffled(entries.filter(({ name }) => !history.has(name)), random);
    const newQuestions = await collectQuestions(fresh, slots, makeQuestion);
    const required = slots - newQuestions.length;
    const review = await collectQuestions(saved, Math.min(slots, Math.max(required, reviewTarget)), makeQuestion);
    if (review.length < required) {
      const available = newQuestions.length + review.length;
      throw new QuizPoolError(kind, slots, available,
        `${available} ${kind} verbs have the selected forms. The quiz requires ${slots}.`);
    }
    return { slots, newQuestions, mandatory: review.slice(0, required), optional: review.slice(required) };
  }));
  const mandatoryCount = candidates.reduce((sum, { mandatory }) => sum + mandatory.length, 0);
  const selected = new Set(candidates.flatMap(({ optional }) => optional)
    .sort((first, second) => compareVerbs(first.verb, second.verb)).slice(0, Math.max(0, reviewTarget - mandatoryCount)));
  const questions = candidates.flatMap(({ slots, newQuestions, mandatory, optional }) => {
    const review = [...mandatory, ...optional.filter((question) => selected.has(question))];
    return [...review, ...newQuestions.slice(0, slots - review.length)];
  });
  return shuffled(questions, random);
}

export async function replaceQuizQuestions(database, catalog, questions, index, {
  forms, formWeights, people, pool = "all", practice = [], prioritizeWeakForms = true, random = Math.random,
}) {
  const entries = await quizEntries(database, catalog, pool);
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const used = new Set(questions.map(({ verb }) => verb));
  const unused = shuffled(entries.filter(({ name }) => !used.has(name)), random);
  const history = new Map(practice.map((entry) => [entry.verb, entry]));
  const focus = practiceFocus(practice, forms, people, random, prioritizeWeakForms);
  const choices = forms.map((form) => ({ form, weight: quizFormWeight(form, formWeights) }));
  const prepared = new Map();
  function makeQuestion({ name }) {
    if (!prepared.has(name)) prepared.set(name, questionFor(database, name, choices, people, random, focus(history.get(name))));
    return prepared.get(name);
  }

  const revised = [...questions];
  for (let position = index; position < questions.length; position++) {
    const original = questions[position];
    if (peopleFor(original.form, people).includes(original.person)) continue;

    const entry = byName.get(original.verb);
    const review = history.has(original.verb);
    const candidates = unused.filter((candidate) => !used.has(candidate.name) && isIrregular(candidate) === isIrregular(entry));
    const preferred = candidates.filter(({ name }) => history.has(name) === review);
    const other = candidates.filter(({ name }) => history.has(name) !== review);
    let replacement;
    try {
      [replacement] = await collectQuestions([...preferred, ...other], 1, makeQuestion);
    } catch (error) {
      if (!(error instanceof VerbDataError)) throw error;
      // The original verb is already loaded and can still be asked with a different pronoun offline.
      replacement = await makeQuestion(entry);
      if (!replacement) throw error;
    }
    replacement ??= await makeQuestion(entry);
    if (!replacement) throw new RangeError(`No replacement available for ${original.verb}`);
    revised[position] = replacement;
    used.add(replacement.verb);
  }
  return revised;
}
