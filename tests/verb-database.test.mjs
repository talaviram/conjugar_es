import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { conjugationParts } from "../src/conjugation-highlights.mjs";
import { compareAnswerSpelling } from "../src/spanish-spelling.mjs";
import { etiquetasDeFormas, formasNoPersonales, gradeAnswer, openVerbDatabase, VerbDataError } from "../src/verb-database.mjs";
import { createQuiz, QuizPoolError, quizPools, quizPresets, quizSizes } from "../src/verb-quiz.mjs";
import { openVerbSearch } from "../src/verb-search.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let output;
let manifestUrl;
let database;

function build() {
  execFileSync("python3", ["scripts/build_verbs.py", "--output", output], { cwd: root });
}

async function fileFetch(url) {
  return new Response(await readFile(url), { headers: { "content-type": "application/json" } });
}

before(async () => {
  output = await mkdtemp(join(tmpdir(), "conjugar-verbs-test-"));
  manifestUrl = pathToFileURL(join(output, "manifest.json"));
  build();
  database = await openVerbDatabase(manifestUrl, fileFetch);
});

after(async () => {
  if (output) await rm(output, { recursive: true });
});

test("the offline build is reproducible and every catalog file matches its hash", async () => {
  const first = await readFile(manifestUrl, "utf8");
  const manifest = JSON.parse(first);
  assert.equal(manifest.schemaVersion, 2);
  build();
  assert.equal(await readFile(manifestUrl, "utf8"), first);

  let count = 0;
  for (const [letter, filename] of Object.entries(manifest.shards)) {
    const bytes = await readFile(join(output, filename));
    const hash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(filename, `${letter}.${hash.slice(0, 16)}.json`);
    for (const [lemma, entry] of Object.entries(JSON.parse(bytes))) {
      assert.equal(lemma[0], letter);
      assert.equal(entry.forms.infinitivo, lemma);
      assert.equal(Object.keys(entry.forms).length, 13);
      count += 1;
    }
  }
  assert.equal(count, 15143);
  assert.equal(database.verbCount, count);
  assert.equal(database.source.license, "CC BY 4.0");
  assert.deepEqual(manifest.sourceLemmasWithoutForms, ["caler", "eser", "far", "fer", "her", "jar"]);
});

test("quiz presets are cumulative and rounds respect their frequency pool and irregular quota", async () => {
  assert.deepEqual(Object.keys(quizPresets), ["A1", "A2", "B1", "B2.1", "B2.2"]);
  assert.deepEqual(quizSizes, [10, 20, 30]);
  assert.deepEqual(quizPools, [50, 100, 200, "all"]);
  let earlier = [];
  for (const forms of Object.values(quizPresets)) {
    assert.ok(forms.length > earlier.length && earlier.every((form) => forms.includes(form)));
    assert.equal(new Set(forms).size, forms.length);
    earlier = forms;
  }

  const catalog = await openVerbSearch(database, fileFetch);
  const ranked = await catalog.search("", { sort: "frequency" });
  const cases = [
    [10, "A1", 50, 25, 3], [20, "B1", 100, 0, 0],
    [30, "B2.1", 200, 100, 30], [30, "B2.2", "all", 50, 15],
  ];
  for (const [count, level, pool, irregularPercent, irregularCount] of cases) {
    const round = await createQuiz(database, catalog, {
      count, level, pool, irregularPercent, people: ["tú", "él", "ellos"], random: () => 0.4,
    });
    assert.equal(round.length, count);
    assert.equal(new Set(round.map(({ verb }) => verb)).size, count);
    assert.equal(round.filter(({ verb }) => catalog.getVerb(verb).regularity !== "regular").length, irregularCount);
    const eligible = new Set((pool === "all" ? catalog.entries : ranked.slice(0, pool)).map(({ name }) => name));
    for (const { verb, form, person, answers } of round) {
      assert.ok(eligible.has(verb) && quizPresets[level].includes(form));
      assert.ok([null, "tú", "él", "ellos", "usted", "ustedes"].includes(person));
      assert.deepEqual(answers, await database.forms(verb, form, person));
    }
    if (pool === "all") {
      const top200 = new Set(ranked.slice(0, 200).map(({ name }) => name));
      assert.ok(round.some(({ verb }) => !top200.has(verb)));
    }
  }

  const mixedPool = {
    entries: [...ranked.filter(({ regularity }) => regularity === "irregular").slice(0, 9), catalog.getVerb("apostar")],
  };
  const mixedRound = await createQuiz(database, mixedPool, { count: 10, irregularPercent: 100 });
  assert.ok(mixedRound.some(({ verb }) => verb === "apostar"));
});

test("every editable form can fill a 30-verb quiz and invalid or infeasible options are rejected", async () => {
  const catalog = await openVerbSearch(database, fileFetch);
  for (const form of Object.keys(etiquetasDeFormas)) {
    const round = await createQuiz(database, catalog, {
      count: 30, pool: 200, forms: [form], people: ["ellos"], random: () => 0.4,
    });
    assert.equal(round.length, 30, form);
    assert.equal(new Set(round.map(({ verb }) => verb)).size, 30, form);
    for (const question of round) {
      assert.equal(question.form, form);
      assert.ok(question.answers.length > 0);
      if (form.startsWith("imperativo_")) assert.equal(question.person, "ustedes");
      if (formasNoPersonales.includes(form)) assert.equal(question.person, null);
      if (form === "infinitivo") {
        assert.ok(!question.answers.includes(question.cue));
        assert.ok((await database.forms(question.verb, "gerundio")).includes(question.cue));
      }
    }
  }

  for (const options of [{ forms: [] }, { pool: 75 }, { irregularPercent: -1 }, { irregularPercent: 101 }, { count: 15 }]) {
    await assert.rejects(createQuiz(database, catalog, { count: 10, ...options }), /Invalid quiz options/u);
  }
  await assert.rejects(createQuiz(database, catalog, { count: 30, pool: 50, irregularPercent: 100 }), (error) => {
    assert.ok(error instanceof QuizPoolError);
    assert.deepEqual([error.kind, error.required, error.available], ["irregular", 30, 28]);
    return true;
  });
  await assert.rejects(createQuiz(database, catalog, {
    count: 10, pool: 50, forms: ["imperativo_negativo"], people: ["yo"],
  }), /have the selected forms/u);
});

test("simple forms cover irregulars, spelling changes, mood, and regional persons", async () => {
  const cases = [
    [" HABLAR ", "presente_indicativo", "tú", ["hablas"]],
    ["hablar", "presente_indicativo", "vos", ["hablás"]],
    ["hablar", "presente_indicativo", "vosotras", ["habláis"]],
    ["hablar", "presente_indicativo", "ustedes", ["hablan"]],
    ["hablar", "presente_subjuntivo", "vos", ["hables", "hablés"]],
    ["tocar", "preterito_perfecto_simple", "yo", ["toqué"]],
    ["oír", "preterito_perfecto_simple", "ella", ["oyó"]],
    ["dormir", "preterito_perfecto_simple", "ellos", ["durmieron"]],
    ["tener", "preterito_imperfecto_subjuntivo_ra", "nosotras", ["tuviéramos"]],
    ["tener", "preterito_imperfecto_subjuntivo_se", "nosotros", ["tuviésemos"]],
    ["tener", "futuro_simple_subjuntivo", "él", ["tuviere"]],
    ["dar", "imperativo_afirmativo", "usted", ["dé"]],
    ["hablar", "imperativo_negativo", "vos", ["no hables", "no hablés"]],
  ];
  for (const [lemma, tense, person, expected] of cases) {
    assert.deepEqual(await database.forms(lemma, tense, person), expected, [lemma, tense, person].join(" "));
  }
  assert.deepEqual(new Set(await database.forms("apostar", "presente_indicativo", "yo")), new Set(["aposto", "apuesto"]));
});

test("compound forms preserve both participles and the correct haber", async () => {
  const cases = [
    ["hablar", "preterito_perfecto_compuesto_indicativo", "yo", ["he hablado"]],
    ["hablar", "preterito_perfecto_compuesto_indicativo", "vos", ["has hablado"]],
    ["ver", "preterito_pluscuamperfecto_indicativo", "ella", ["había visto"]],
    ["hacer", "preterito_anterior", "yo", ["hube hecho"]],
    ["decir", "futuro_compuesto_indicativo", "ellos", ["habrán dicho"]],
    ["romper", "condicional_compuesto", "vosotros", ["habríais roto"]],
    ["freír", "preterito_perfecto_compuesto_subjuntivo", "yo", ["haya frito", "haya freído"]],
    ["proveer", "preterito_pluscuamperfecto_subjuntivo_ra", "yo", ["hubiera provisto", "hubiera proveído"]],
    ["imprimir", "preterito_pluscuamperfecto_subjuntivo_se", "yo", ["hubiese impreso", "hubiese imprimido"]],
    ["poner", "futuro_compuesto_subjuntivo", "yo", ["hubiere puesto"]],
    ["ver", "gerundio_compuesto", null, ["habiendo visto"]],
    ["arrepentirse", "infinitivo_compuesto", null, ["haberse arrepentido"]],
    ["arrepentirse", "gerundio_compuesto", null, ["habiéndose arrepentido"]],
  ];
  for (const [lemma, tense, person, expected] of cases) {
    assert.deepEqual(await database.forms(lemma, tense, person), expected, [lemma, tense, person].join(" "));
  }
});

test("pronominal forms position clitics and preserve stress", async () => {
  const cases = [
    ["arrepentir", "presente_indicativo", "yo", ["me arrepiento"]],
    ["arrepentirse", "imperativo_afirmativo", "tú", ["arrepiéntete"]],
    ["arrepentirse", "imperativo_afirmativo", "vos", ["arrepentite"]],
    ["arrepentirse", "imperativo_afirmativo", "vosotros", ["arrepentíos"]],
    ["arrepentirse", "imperativo_negativo", "tú", ["no te arrepientas"]],
    ["arrepentirse", "preterito_perfecto_compuesto_indicativo", "nosotros", ["nos hemos arrepentido"]],
    ["arrepentirse", "infinitivo", null, ["arrepentirse"]],
    ["arrepentirse", "gerundio", null, ["arrepintiéndose"]],
    ["arrepentirse", "participio", null, ["arrepentido"]],
    ["sentarse", "imperativo_afirmativo", "nosotros", ["sentémonos"]],
    ["sentarse", "imperativo_afirmativo", "vosotros", ["sentaos"]],
    ["irse", "imperativo_afirmativo", "tú", ["vete"]],
    ["irse", "imperativo_afirmativo", "vos", ["andate"]],
    ["irse", "imperativo_afirmativo", "nosotros", ["vámonos", "vayámonos"]],
    ["irse", "imperativo_afirmativo", "vosotros", ["idos", "iros"]],
    ["reírse", "imperativo_afirmativo", "tú", ["ríete"]],
    ["reírse", "imperativo_afirmativo", "vos", ["reíte"]],
    ["reírse", "gerundio", null, ["riéndose"]],
    ["lavar", "presente_indicativo", "yo", ["lavo"]],
    ["lavarse", "presente_indicativo", "yo", ["me lavo"]],
  ];
  for (const [lemma, tense, person, expected] of cases) {
    assert.deepEqual(await database.forms(lemma, tense, person), expected, [lemma, tense, person].join(" "));
  }
});

test("all source pronominal paradigms produce well-formed command and gerund strings", async () => {
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
  for (const filename of Object.values(manifest.shards)) {
    const entries = JSON.parse(await readFile(join(output, filename), "utf8"));
    for (const [lemma, entry] of Object.entries(entries)) {
      if (entry.pronominal === "none") continue;
      const infinitive = lemma + "se";
      const options = { includeRestricted: true };
      const gerunds = await database.forms(infinitive, "gerundio");
      assert.ok(gerunds.length, infinitive);
      const commands = await Promise.all(manifest.personOrder.map((person) =>
        database.forms(infinitive, "imperativo_afirmativo", person, options)));
      for (const answer of [...gerunds, ...commands.flat()]) {
        assert.match(answer, /^[a-záéíóúüñ]+$/u, infinitive);
        assert.doesNotMatch(answer, /undefined|[áéíóú].*[áéíóú]/u, infinitive);
      }
    }
  }
});

test("rare cells stay out of default practice and unavailable cells are empty", async () => {
  assert.deepEqual(await database.forms("llover", "presente_indicativo", "yo"), []);
  assert.deepEqual(await database.forms("llover", "preterito_perfecto_compuesto_indicativo", "yo"), []);
  assert.deepEqual(await database.forms("llover", "presente_indicativo", "él"), ["llueve"]);
  assert.deepEqual(await database.forms("llover", "presente_indicativo", "yo", { includeRestricted: true }), ["lluevo"]);
  assert.deepEqual(await database.forms("concernir", "presente_indicativo", "ellos"), ["conciernen"]);
  assert.deepEqual(await database.forms("abolir", "presente_indicativo", "yo"), ["abolo"]);
  assert.deepEqual(await database.forms("soler", "imperativo_afirmativo", "usted"), []);
  assert.deepEqual(await database.forms("haber", "imperativo_negativo", "tú"), []);
  assert.deepEqual(await database.forms("hablar", "imperativo_negativo", "yo"), []);
  assert.deepEqual(await database.forms("serse", "presente_indicativo", "yo"), []);
  assert.deepEqual(await database.forms("canturrearear", "presente_indicativo", "yo"), []);
  assert.deepEqual(await database.forms("hablar", "gerundio", "yo"), []);
  assert.deepEqual(await database.forms("hablar", "constructor", "yo"), []);
});

test("answer grading distinguishes accents from spelling and accepts variants", () => {
  assert.equal(gradeAnswer(" ¡ NO    TE   VAYAS ! ", ["no te vayas"]), "correct");
  assert.equal(gradeAnswer(" oi\u0301 ", ["oí"]), "correct");
  assert.equal(gradeAnswer("he imprimido", ["he impreso", "he imprimido"]), "correct");
  assert.equal(gradeAnswer("hablas", ["hablás"]), "accent");
  assert.equal(gradeAnswer("hablás", ["hablas", "hablás"]), "correct");
  assert.equal(gradeAnswer("toco", ["toqué"]), "incorrect");
  assert.equal(gradeAnswer("anadió", ["añadió"]), "accent");
  assert.equal(gradeAnswer("averigue", ["averigüe"]), "accent");
  assert.equal(gradeAnswer("entreveneis", ["entrevenís"]), "incorrect");
  assert.equal(gradeAnswer("", []), "incorrect");
});

test("answer highlights align extra, missing and accented letters", () => {
  const cases = [
    ["entreveneis", "entrevenís", "ei", "í"],
    ["ENTREVENIS", "entrevenís", "I", "í"],
    ["he imprmido", "he imprimido", "", "i"],
    ["añadde", "añade", "d", ""],
    [" ¡ NO   ANADES ! ", "no añades", "N", "ñ"],
  ];
  for (const [typed, expected, typedErrors, corrections] of cases) {
    const diff = compareAnswerSpelling(typed, expected);
    assert.equal(diff.typed.filter((_, index) => diff.typedErrors.has(index)).join(""), typedErrors, typed);
    assert.equal(diff.correct.filter((_, index) => diff.corrections.has(index)).join(""), corrections, typed);
  }
});

test("data loads by letter, concurrent lookups share a request, and failures can retry", async () => {
  const requests = [];
  const disconnected = new TypeError("Failed to fetch");
  const loaded = await openVerbDatabase(manifestUrl, async (url) => {
    requests.push(url.pathname);
    if (/\/h\./u.test(url.pathname)) {
      if (requests.length === 2) throw disconnected;
      if (requests.length === 3) return new Response(null, { status: 503 });
    }
    return fileFetch(url);
  });
  assert.equal(requests.length, 1);
  await assert.rejects(loaded.forms("hablar", "presente_indicativo", "yo"),
    (error) => error instanceof VerbDataError && error.cause === disconnected);
  await assert.rejects(loaded.forms("hablar", "presente_indicativo", "yo"),
    (error) => error instanceof VerbDataError && /503/u.test(error.message));
  assert.deepEqual(await Promise.all([
    loaded.forms("hablar", "presente_indicativo", "yo"),
    loaded.forms("hacer", "presente_indicativo", "yo"),
  ]), [["hablo"], ["hago"]]);
  assert.equal(requests.length, 4);
});

test("the browser covers the catalog and searches infinitives and conjugated forms", async () => {
  const search = await openVerbSearch(database, fileFetch);
  assert.equal((await search.search("")).length, database.verbCount);
  assert.equal(search.getVerb("arrepentir").selected, "arrepentirse");
  assert.equal(search.getVerb("lavarse").selected, "lavarse");

  for (const [query, verb] of [["habalr", "hablar"], ["oir", "oír"], ["anadir", "añadir"], ["añadir", "añadir"], ["arrepentirse", "arrepentirse"]]) {
    const matches = await search.search(query);
    assert.ok(matches.some((match) => match.verb === verb), query);
  }
  const matches = await search.search("fuimos");
  assert.deepEqual(matches.filter((match) => match.form).map((match) => match.verb), ["fuir", "ir", "ser"]);

  const cases = [
    ["me arrepiento", "arrepentirse", "me arrepiento"],
    ["arrepientete", "arrepentirse", "arrepiéntete"],
    ["no hables", "hablar", "no hables"],
    ["no hablés", "hablar", "no hablés"],
    ["he impreso", "imprimir", "he impreso"],
    ["han escrito", "escribir", "han escrito"],
    ["iros", "irse", "iros"],
    ["lavemonos", "lavarse", "lavémonos"],
    ["anade", "añadir", "añade"],
    ["añade", "añadir", "añade"],
    ["averigue", "averiguar", "averigüe"],
    ["averigüe", "averiguar", "averigüe"],
    ["entrevenis", "entrevenir", "entrevenís"],
    ["entrevenís", "entrevenir", "entrevenís"],
  ];
  for (const [query, verb, form] of cases) {
    assert.ok((await search.search(query)).some((match) => match.verb === verb && match.form === form), query);
  }
  assert.deepEqual(await search.search("sin coincidencias posibles"), []);
});

test("the CORPES XXI 1.5 counts preserve the official verb rows and license", async () => {
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
  const source = database.frequencySource;
  assert.equal(source.authors, "Real Academia Española");
  assert.equal(source.version, "1.5");
  assert.equal(source.license, "CC BY-SA 4.0");
  assert.equal(source.verbCount, 9050);
  assert.match(await readFile(source.licenseFile, "utf8"), /CC BY-SA 4\.0/u);

  const bytes = await readFile(new URL(manifest.frequency.counts, manifestUrl));
  const hash = createHash("sha256").update(bytes).digest("hex");
  assert.equal(manifest.frequency.counts, `frecuencias-corpes.${hash.slice(0, 16)}.json`);

  const corpus = JSON.parse(gunzipSync(await readFile(join(root, "data/sources/corpes-verbs.json.gz"))));
  assert.equal(Object.keys(corpus).length, 14077);
  assert.equal(Object.values(corpus).reduce((sum, count) => sum + count, 0), 67493311);
  assert.equal(corpus.levantar, 92679); // The archive also has a row for levantar under class F.
  assert.equal(corpus.trabajo, undefined); // CORPES treats this lemma as a noun.

  const counts = await database.verbFrequencies();
  assert.equal(Object.keys(counts).length, source.verbCount);
  assert.equal(counts.ser, 7661318);
  assert.equal(counts.estar, 2167050);
  assert.equal(counts.tener, 2077360);
  assert.equal(counts.hablar, 340746);
  assert.equal(counts["oír"], 79784);
  assert.equal(counts.arrepentir, 8541); // The archive records this verb under arrepentirse.
  assert.equal(counts.resentir, 1 + 2669); // The archive records both lemmas.
  assert.equal(counts.ababillar, undefined);

  const catalog = await openVerbSearch(database, fileFetch);
  for (const { lemma, pronominal } of catalog.entries) {
    const expected = (corpus[lemma] ?? 0) + (pronominal === "none" ? 0 : (corpus[`${lemma}se`] ?? 0));
    assert.equal(counts[lemma], expected || undefined, lemma);
  }
});

test("frequency sorting ranks measured verbs first and respects search relevance", async () => {
  const catalog = await openVerbSearch(database, fileFetch);
  const counts = await database.verbFrequencies();
  const options = { sort: "frequency" };
  const sorted = await catalog.search("", options);
  assert.equal(sorted.length, database.verbCount);
  assert.deepEqual(sorted.slice(0, 5).map(({ lemma }) => lemma), ["ser", "estar", "tener", "ir", "hacer"]);

  const alphabetical = new Intl.Collator("es", { sensitivity: "variant" });
  for (let index = 1; index < sorted.length; index += 1) {
    const [before, after] = [sorted[index - 1], sorted[index]];
    const difference = (counts[before.lemma] ?? 0) - (counts[after.lemma] ?? 0);
    assert.ok(difference > 0 || (difference === 0 && alphabetical.compare(before.name, after.name) <= 0));
  }

  const matches = (await catalog.search("fuimos", options)).filter(({ form }) => form);
  assert.deepEqual(matches.map(({ lemma }) => lemma), ["ser", "ir", "fuir"]);
  assert.equal((await catalog.search("estar", options))[0].lemma, "estar");
});

test("the verb catalog classifies each conjugation and preserves mixed patterns", async () => {
  const search = await openVerbSearch(database, fileFetch);
  assert.ok(search.entries.every(({ regularity }) => ["regular", "irregular", "mixed"].includes(regularity)));
  for (const verb of ["abajar", "tocar", "llegar", "cazar", "dirigir", "distinguir", "averiguar", "enviar", "lavarse", "abolir"]) {
    assert.equal(search.getVerb(verb).regularity, "regular", verb);
  }
  for (const verb of ["ser", "escribir", "imprimir", "reír", "arrepentirse", "seguir", "balbucir"]) {
    assert.equal(search.getVerb(verb).regularity, "irregular", verb);
  }
  assert.equal(search.getVerb("apostar").regularity, "mixed");
});

test("highlighting recognizes endings and shows irregular stems or whole forms", async () => {
  const cases = [
    ["abajar", "presente_indicativo", "yo", "abajo", "", "abaj", "o", "", false],
    ["escribir", "presente_indicativo", "yo", "escribo", "", "escrib", "o", "", false],
    ["escribir", "participio", null, "escrito", "", "escrito", "", "", true],
    ["escribir", "preterito_perfecto_compuesto_indicativo", "yo", "he escrito", "he ", "escrito", "", "", true],
    ["pensar", "presente_indicativo", "yo", "pienso", "", "piens", "o", "", true],
    ["tocar", "preterito_perfecto_simple", "yo", "toqué", "", "toqu", "é", "", true],
    ["tener", "futuro_simple_indicativo", "yo", "tendré", "", "tendr", "é", "", true],
    ["arrepentirse", "presente_indicativo", "yo", "me arrepiento", "me ", "arrepient", "o", "", true],
    ["arrepentirse", "imperativo_afirmativo", "tú", "arrepiéntete", "", "arrepiént", "e", "te", true],
    ["imprimir", "preterito_perfecto_compuesto_indicativo", "yo", "he impreso", "he ", "impreso", "", "", true],
    ["imprimir", "preterito_perfecto_compuesto_indicativo", "yo", "he imprimido", "he ", "imprim", "ido", "", false],
    ["hablar", "presente_subjuntivo", "vos", "hablés", "", "habl", "és", "", false],
    ["lavarse", "imperativo_afirmativo", "nosotros", "lavémonos", "", "lav", "émo", "nos", false],
    ["lavarse", "imperativo_afirmativo", "vosotros", "lavaos", "", "lav", "a", "os", false],
    ["oír", "infinitivo", null, "oír", "", "o", "ír", "", false],
  ];
  for (const [verb, tense, person, answer, prefix, stem, ending, clitic, changed] of cases) {
    assert.ok((await database.forms(verb, tense, person)).includes(answer), answer);
    assert.deepEqual(conjugationParts(answer, await database.regularPatterns(verb, tense, person)),
      { prefix, stem, ending, clitic, changed }, answer);
  }
});

const academyReferences = JSON.parse(await readFile(new URL("./fixtures/rae-forms.json", import.meta.url), "utf8"));

test("every reference form has a Spanish display label", () => {
  const referencedForms = new Set(academyReferences.flatMap(({ checks }) => checks.map(([form]) => form)));
  assert.deepEqual(new Set(Object.keys(etiquetasDeFormas)), referencedForms);
  assert.equal(etiquetasDeFormas.preterito_perfecto_simple, "Pretérito perfecto simple");
  assert.equal(etiquetasDeFormas.preterito_imperfecto_subjuntivo_se, "Pretérito imperfecto de subjuntivo (-se)");
});

test("the accepted forms agree with the sampled RAE and ASALE references", async (suite) => {
  for (const { verb, source, checks } of academyReferences) {
    for (const [tense, person, expected] of checks) {
      await suite.test([verb, tense, person].filter(Boolean).join(" "), async () => {
        const actual = await database.forms(verb, tense, person);
        assert.deepEqual(new Set(actual), new Set(expected), source);
        if (expected.length === 0) {
          assert.deepEqual(await database.forms(verb, tense, person, { includeRestricted: true }), [], source);
        }
      });
    }
  }
});
