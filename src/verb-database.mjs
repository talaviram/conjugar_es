import { attachClitic } from "./spanish-stress.mjs";
import { answerSpelling, foldSpanishSpelling } from "./spanish-spelling.mjs";

export const etiquetasDeFormas = Object.freeze({
  presente_indicativo: "Presente de indicativo",
  preterito_imperfecto_indicativo: "Pretérito imperfecto de indicativo",
  preterito_perfecto_simple: "Pretérito perfecto simple",
  futuro_simple_indicativo: "Futuro simple de indicativo",
  condicional_simple: "Condicional simple",
  preterito_perfecto_compuesto_indicativo: "Pretérito perfecto compuesto de indicativo",
  preterito_pluscuamperfecto_indicativo: "Pretérito pluscuamperfecto de indicativo",
  preterito_anterior: "Pretérito anterior",
  futuro_compuesto_indicativo: "Futuro compuesto de indicativo",
  condicional_compuesto: "Condicional compuesto",
  presente_subjuntivo: "Presente de subjuntivo",
  preterito_imperfecto_subjuntivo_ra: "Pretérito imperfecto de subjuntivo (-ra)",
  preterito_imperfecto_subjuntivo_se: "Pretérito imperfecto de subjuntivo (-se)",
  futuro_simple_subjuntivo: "Futuro simple de subjuntivo",
  preterito_perfecto_compuesto_subjuntivo: "Pretérito perfecto compuesto de subjuntivo",
  preterito_pluscuamperfecto_subjuntivo_ra: "Pretérito pluscuamperfecto de subjuntivo (-ra)",
  preterito_pluscuamperfecto_subjuntivo_se: "Pretérito pluscuamperfecto de subjuntivo (-se)",
  futuro_compuesto_subjuntivo: "Futuro compuesto de subjuntivo",
  imperativo_afirmativo: "Imperativo afirmativo",
  imperativo_negativo: "Imperativo negativo",
  infinitivo: "Infinitivo",
  gerundio: "Gerundio",
  participio: "Participio",
  infinitivo_compuesto: "Infinitivo compuesto",
  gerundio_compuesto: "Gerundio compuesto",
});

const personOrder = ["yo", "tu", "vos", "el", "nosotros", "vosotros", "ellos"];
const aliases = { ella: "el", usted: "el", nosotras: "nosotros", vosotras: "vosotros", ellas: "ellos", ustedes: "ellos" };
const clitics = { yo: "me", tu: "te", vos: "te", el: "se", nosotros: "nos", vosotros: "os", ellos: "se" };
const compoundTenses = {
  preterito_perfecto_compuesto_indicativo: "presente_indicativo",
  preterito_pluscuamperfecto_indicativo: "preterito_imperfecto_indicativo",
  preterito_anterior: "preterito_perfecto_simple",
  futuro_compuesto_indicativo: "futuro_simple_indicativo",
  condicional_compuesto: "condicional_simple",
  preterito_perfecto_compuesto_subjuntivo: "presente_subjuntivo",
  preterito_pluscuamperfecto_subjuntivo_ra: "preterito_imperfecto_subjuntivo_ra",
  preterito_pluscuamperfecto_subjuntivo_se: "preterito_imperfecto_subjuntivo_se",
  futuro_compuesto_subjuntivo: "futuro_simple_subjuntivo",
  infinitivo_compuesto: "infinitivo",
  gerundio_compuesto: "gerundio",
};
const nonfinite = new Set(["infinitivo", "gerundio", "participio", "infinitivo_compuesto", "gerundio_compuesto"]);
const commands = new Set(["imperativo_afirmativo", "imperativo_negativo"]);
const regularModels = { ar: "amar", er: "temer", ir: "partir" };

export const formasNoPersonales = Object.freeze([...nonfinite]);

function normalize(text) {
  return text.toLowerCase().trim().replace(/\s+/gu, " ").normalize("NFC");
}

function personKey(person) {
  if (person === null) return null;
  const key = normalize(person).replace(/[úé]/g, (letter) => ({ ú: "u", é: "e" })[letter]);
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

function variants(cell) {
  if (Array.isArray(cell)) return [...cell];
  return cell ? [cell] : [];
}

function simpleForms(verb, tense, person, personIndex) {
  const cell = verb.forms[tense];
  if (nonfinite.has(tense)) return variants(cell);

  const forms = variants(cell?.[personIndex]);
  if (person === "vos" && tense === "presente_subjuntivo" && forms.length) {
    for (const form of variants(cell[personOrder.indexOf("vosotros")])) {
      // The stressed voseo variants correspond to -áis/-éis without the i.
      const alternate = form.replace(/([áé])is$/u, "$1s");
      if (alternate !== form && !forms.includes(alternate)) forms.push(alternate);
    }
  }
  return forms;
}

function restricted(verb, tense, person) {
  return (verb.practicePersons && !verb.practicePersons.includes(person)) ||
    (commands.has(tense) && verb.restrictCommands) || verb.restricted?.[tense]?.includes(person);
}

function pronominalCommand(lemma, form, person) {
  if (person === "vosotros") {
    if (lemma === "ir") return ["idos", "iros"];
    if (/[ií]d$/u.test(form)) return [form.slice(0, -2) + "íos"];
    return [form.slice(0, -1) + "os"];
  }
  return [attachClitic(form, clitics[person], person === "nosotros" && form.endsWith("s"))];
}

export class VerbDataError extends Error {}

async function fetchJSON(fetchImpl, url) {
  try {
    const response = await fetchImpl(url);
    if (!response.ok) throw new VerbDataError(`Could not load verb data (${response.status}): ${url}`);
    return await response.json();
  } catch (error) {
    if (error instanceof VerbDataError) throw error;
    throw new VerbDataError(`Could not read verb data: ${url}`, { cause: error });
  }
}

/** Load the catalog index. Letter files are fetched on demand and cached for this instance. */
export async function openVerbDatabase(manifestUrl, fetchImpl = globalThis.fetch) {
  const url = new URL(manifestUrl, globalThis.location?.href);
  const manifest = await fetchJSON(fetchImpl, url);
  if (manifest.schemaVersion !== 2 || manifest.personOrder?.join() !== personOrder.join()) {
    throw new Error("Unsupported verb database schema");
  }
  const shards = new Map();
  const frequency = manifest.frequency;
  let frequencyRequest;

  async function verbFrequencies() {
    if (!frequency) return Object.freeze({});

    frequencyRequest ??= fetchJSON(fetchImpl, new URL(frequency.counts, url)).then(Object.freeze).catch((error) => {
      frequencyRequest = undefined;
      throw error;
    });
    return frequencyRequest;
  }

  async function find(lemma) {
    const letter = lemma[0];
    if (!Object.hasOwn(manifest.shards, letter)) return undefined;
    if (!shards.has(letter)) {
      const request = fetchJSON(fetchImpl, new URL(manifest.shards[letter], url)).catch((error) => {
        shards.delete(letter);
        throw error;
      });
      shards.set(letter, request);
    }
    const entries = await shards.get(letter);
    return Object.hasOwn(entries, lemma) ? entries[lemma] : undefined;
  }

  async function forms(infinitive, tense, person = null, { includeRestricted = false } = {}) {
    if (!Object.hasOwn(etiquetasDeFormas, tense)) return [];
    const input = normalize(infinitive);
    person = personKey(person);
    const personIndex = personOrder.indexOf(person);
    if (nonfinite.has(tense) ? person !== null : personIndex < 0) return [];
    if (commands.has(tense) && person === "yo") return [];

    const pronominal = input.endsWith("se");
    const lemma = pronominal ? input.slice(0, -2) : input;
    const verb = await find(lemma);
    if (!verb || (pronominal && verb.pronominal === "none")) return [];
    const withClitic = pronominal || verb.pronominal === "required";
    const isCompound = Object.hasOwn(compoundTenses, tense);
    const simpleTense = isCompound ? compoundTenses[tense] : tense;
    const sourceTense = tense === "imperativo_negativo" ? "presente_subjuntivo" : simpleTense;

    if (person !== null && !includeRestricted &&
        (restricted(verb, tense, person) || restricted(verb, sourceTense, person) ||
         (tense === "imperativo_negativo" && restricted(verb, "imperativo_afirmativo", person)))) return [];

    if (isCompound) {
      const auxiliaries = simpleForms(await find("haber"), simpleTense, person, personIndex);
      const clitic = withClitic ? clitics[person] : undefined;
      return auxiliaries.flatMap((auxiliary) => {
        const head = !withClitic ? auxiliary :
          clitic ? `${clitic} ${auxiliary}` : attachClitic(auxiliary, "se");
        return variants(verb.forms.participio).map((participle) => `${head} ${participle}`);
      });
    }
    if (!Object.hasOwn(verb.forms, sourceTense)) return [];
    const answers = simpleForms(verb, sourceTense, person, personIndex);
    if (tense === "imperativo_negativo") {
      const prefix = withClitic ? `no ${clitics[person]} ` : "no ";
      return answers.map((answer) => prefix + answer);
    }
    if (!withClitic || tense === "participio") return answers;
    if (tense === "imperativo_afirmativo") {
      return [...new Set(answers.flatMap((answer) => pronominalCommand(lemma, answer, person)))];
    }
    if (person === null) return answers.map((answer) => attachClitic(answer, "se"));
    return answers.map((answer) => `${clitics[person]} ${answer}`);
  }

  // Keep the stem, ending and attached pronoun separate for display. Free words are omitted.
  async function regularPatterns(infinitive, tense, person = null) {
    const input = normalize(infinitive);
    const pronominal = input.endsWith("se");
    const lemma = pronominal ? input.slice(0, -2) : input;
    const infinitiveEnding = lemma.slice(-2);
    const verbClass = infinitiveEnding.normalize("NFD").replace(/\u0301/gu, "");
    if (!Object.hasOwn(regularModels, verbClass)) return [];
    const root = lemma.slice(0, -2);
    if (tense === "infinitivo") return [{ stem: root, ending: infinitiveEnding, clitic: pronominal ? "se" : "" }];

    const model = regularModels[verbClass];
    const usesInfinitive = tense === "futuro_simple_indicativo" || tense === "condicional_simple";
    const modelStem = usesInfinitive ? model : model.slice(0, -2);
    const stem = usesInfinitive ? root + verbClass : root;
    const key = personKey(person);
    const attachedClitics = { gerundio: "se", imperativo_afirmativo: clitics[key] };
    const clitic = pronominal ? (attachedClitics[tense] ?? "") : "";
    const modeled = await forms(model, tense, key);
    return modeled.flatMap((answer) => {
      const word = answer.slice(answer.lastIndexOf(" ") + 1);
      if (!word.startsWith(modelStem)) return [];
      const ending = word.slice(modelStem.length);
      const bare = stem + ending;
      if (!clitic) return [{ stem, ending, clitic }];

      const attached = tense === "gerundio" ? [attachClitic(bare, clitic)] : pronominalCommand(model, bare, key);
      return attached.map((form) => ({
        stem: form.slice(0, stem.length),
        ending: form.slice(stem.length, -clitic.length),
        clitic,
      }));
    });
  }

  return {
    dataVersion: manifest.dataVersion,
    verbCount: manifest.verbCount,
    source: manifest.source,
    frequencySource: frequency && {
      ...frequency.source,
      verbCount: frequency.verbCount,
      changes: frequency.changes,
      licenseFile: new URL(frequency.licenseFile, url),
    },
    verbFrequencies,
    searchFiles: manifest.search && {
      catalog: new URL(manifest.search.catalog, url),
      forms: Object.fromEntries(Object.entries(manifest.search.forms).map(([prefix, filename]) => [prefix, new URL(filename, url)])),
    },
    forms,
    regularPatterns,
  };
}

/** Spelling-mark differences receive partial credit in the quiz. */
export function gradeAnswer(answer, expected) {
  const normalized = answerSpelling(answer).toLowerCase();
  const forms = expected.map((form) => answerSpelling(form).toLowerCase());
  if (forms.includes(normalized)) return "correct";
  const folded = foldSpanishSpelling(normalized);
  if (forms.some((form) => foldSpanishSpelling(form) === folded)) return "accent";
  return "incorrect";
}
