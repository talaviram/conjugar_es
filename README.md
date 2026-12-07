# Conjugar

I asked Codex to help me build Conjugar because I wanted a simple way to practice Spanish verb conjugations. Some of the apps I found were paid, covered fewer forms than I wanted, or were unavailable in my region. Conjugar is for learners who want to practice entirely in Spanish.

Search by infinitive or conjugated form, browse conjugation tables, and take quizzes that focus on the forms you find difficult. [Open Conjugar](https://conjugar.pages.dev/)

## Screenshots

![Desktop verb catalog sorted by frequency, with the search field and quiz button visible](docs/screenshots/catalog.png)

<p>
  <img src="docs/screenshots/conjugation.png" width="300" alt="Mobile conjugation page for dormir, with irregular stem changes and endings highlighted">
  <img src="docs/screenshots/quiz.png" width="300" alt="Mobile quiz setup with level, verb pool, irregular-verb quota, and individual form weights">
</p>

## Install and use offline

Open Conjugar in a modern browser. On browsers that support installation, look for **Install app** in the browser menu. On an iPhone or iPad, open Conjugar in Safari and select **Share → Add to Home Screen**. [Browser installation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable#installation_from_the_web)

Keep the app open on your first online visit while it downloads the verb data. When **Ajustes → Acerca de** shows **Conjugar está listo para usarse sin conexión**, you can search the full catalog, look up conjugations, and take quizzes offline. Automatic translation requires an internet connection. Conjugar sends the selected infinitive to MyMemory and saves your chosen target language in the browser. [MyMemory API](https://mymemory.translated.net/doc/spec.php)

## Run locally

Use Python 3 and Node.js 22 or later. The build verifies the checked-in source snapshots and uses only standard libraries.

```sh
npm run dev
```

`npm run dev` serves the app at `http://127.0.0.1:4173/`. `npm run build` assembles the static site and its offline cache inventory in `dist/`.

`npm run build:data` writes the standalone catalog to `public/verbs/`. It includes a manifest, 26 conjugation files grouped by the first letter of the infinitive, and a separate search index. The conjugation and search filenames carry content hashes, and the manifest includes the data version and source attribution. Run `python3 scripts/build_verbs.py --output PATH` to build elsewhere. The checked-in snapshots in `data/sources/` let both builds run offline.

## Deploy to Cloudflare Pages

The live app is [conjugar.pages.dev](https://conjugar.pages.dev/). To publish changes, authenticate with Wrangler once using `npx wrangler login`, then build and upload the static site:

```sh
npm run build
npx wrangler pages deploy dist --project-name=conjugar --branch=main
```

The first command assembles the app and offline data in `dist/`. The second uploads that folder to the existing Cloudflare Pages project. Run both commands again after making changes you want to publish.

## Browser API

```js
import { etiquetasDeFormas, gradeAnswer, openVerbDatabase } from "./src/verb-database.mjs";

const database = await openVerbDatabase("./verbs/manifest.json");
const answers = await database.forms("arrepentirse", "imperativo_afirmativo", "tú");
// ["arrepiéntete"]
gradeAnswer("arrepientete", answers); // "accent"
etiquetasDeFormas.imperativo_afirmativo; // "Imperativo afirmativo"

const variants = await database.forms("imprimir", "preterito_perfecto_compuesto_indicativo", "yo");
// ["he impreso", "he imprimido"]
gradeAnswer("he imprimido", variants); // "correct"
```

`forms(infinitive, tense, person?, options?)` returns an array of accepted forms, with the default form first. Omit `person` for non-finite forms. For finite forms, use `yo`, `tú`, `vos`, `él`, `ella`, `usted`, `nosotros`, `nosotras`, `vosotros`, `vosotras`, `ellos`, `ellas`, or `ustedes`. For third-person commands, the prompt should use `usted` or `ustedes`. A missing or restricted cell returns an empty array, which a practice round can skip. Pass `{ includeRestricted: true }` as the fourth argument for reference lookup of uncommon source forms.

An infinitive ending in `-se` requests pronominal forms, including `me arrepiento`, `no te arrepientas`, and `arrepiéntete`. A pronominal-only lemma also works without the suffix. `gradeAnswer` returns `correct`, `accent`, or `incorrect`. It accepts case, spacing, and Unicode normalization differences. The `accent` result covers acute accents, diaereses, and `n` versus `ñ`.

The form IDs use Spanish names in both the generated files and the lookup API. Use `etiquetasDeFormas` for the accented Spanish labels shown to learners. [RAE and ASALE conjugation models](https://www.rae.es/dpd/ayuda/modelos-de-conjugacion-verbal)

| Formas | Identificadores |
| --- | --- |
| Indicativo simple | `presente_indicativo`, `preterito_imperfecto_indicativo`, `preterito_perfecto_simple`, `futuro_simple_indicativo`, `condicional_simple` |
| Subjuntivo simple | `presente_subjuntivo`, `preterito_imperfecto_subjuntivo_ra`, `preterito_imperfecto_subjuntivo_se`, `futuro_simple_subjuntivo` |
| Imperativo | `imperativo_afirmativo`, `imperativo_negativo` |
| Indicativo compuesto | `preterito_perfecto_compuesto_indicativo`, `preterito_pluscuamperfecto_indicativo`, `preterito_anterior`, `futuro_compuesto_indicativo`, `condicional_compuesto` |
| Subjuntivo compuesto | `preterito_perfecto_compuesto_subjuntivo`, `preterito_pluscuamperfecto_subjuntivo_ra`, `preterito_pluscuamperfecto_subjuntivo_se`, `futuro_compuesto_subjuntivo` |
| Formas no personales | `infinitivo`, `gerundio`, `participio`, `infinitivo_compuesto`, `gerundio_compuesto` |

## Data and attribution

*Conjugador del español*, Karb and Sil (Wordkers), CC BY 4.0, a partir de la base del conjugador del Molino de Ideas. Snapshot dated November 28, 2026. [Source and attribution](https://datos.wordkers.com/conjugador/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The build normalizes spellings and tense IDs, retains alternatives from the source, combines metadata rows that share an infinitive, and applies the sourced corrections in [data/editorial.json](data/editorial.json). It imports 15,143 distinct infinitives with complete simple paradigms. Six additional headwords appear only in the source metadata and are listed in the manifest. The browser composes perfect forms with *haber* and supplies negative commands and pronominal forms. [RAE on voseo](https://www.rae.es/dpd/voseo) · [RAE on clitic spelling](https://www.rae.es/diccionario-estudiante/docs/ortografia.pdf#page=16)

Each verb page shows the classification derived from the catalog’s corrected conjugations. The comparison uses *amar*, *temer*, and *partir* as models and allows predictable spelling changes. A shared infinitive can display both patterns when the source includes a regular and an irregular conjugation. [RAE and ASALE on regular verbs](https://www.rae.es/gtg/verbo-regular)

Coverage of regional variants and rare usages follows the source and the documented corrections. Where two senses share an infinitive, the database accepts alternatives at the spelling level. A quiz targeting a specific sense would need sense-specific prompts and answer data.

## Verb frequency

The frequency data comes from the full lemma list of *Corpus del Español del Siglo XXI (CORPES XXI)*, version 1.5, Real Academia Española, June 2026. The build uses the rows tagged `V` and adds counts for an attested `-se` lemma when the catalog treats it as a variant of the same verb. The corpus has measurements for 9,050 catalog verbs. [CORPES XXI](https://www.rae.es/banco-de-datos/corpes-xxi) · [Official lemma archive](https://www.rae.es/corpes/assets/rae/files/corpes/corpes_lemas.zip)

The extracted verb counts and the build’s catalog frequency file are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The generated manifest identifies the source, describes the adaptation, and links to the license copied from the RAE archive. A build runs offline from the checked-in extract. To regenerate it, download the official archive and run `python3 scripts/import_corpes.py /path/to/corpes_lemas.zip`. The importer checks the archive against the pinned SHA-256.

`await database.verbFrequencies()` returns counts keyed by the catalog’s base infinitive. An absent key means the corpus has no measured count for that entry. `search("", { sort: "frequency" })` on an instance from `openVerbSearch(database)` lists measured verbs in descending order, breaks ties alphabetically, and places unmeasured verbs last. For a nonempty query, frequency sorts matches of equal relevance.

## License

Conjugar was created by Tal Aviram with help from OpenAI Codex. The original application code, interface, icons, tests, and project documentation are licensed under the [MIT License](LICENSE).

The MIT license does not replace licenses for third-party material:

- The adapted conjugation catalog comes from *Conjugador del español* by Karb and Sil (Wordkers), based on Molino de Ideas, and is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The attribution and changes are described above.
- The CORPES XXI frequency extract in `data/sources/corpes-verbs.json.gz` and derived frequency data are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). A copy of the source license ships with the generated data.
- RAE and ASALE references are cited for editorial corrections and selected test examples. Their dictionaries and other publications are not relicensed by this project.
- Translation is an optional call to the external [MyMemory API](https://mymemory.translated.net/doc/spec.php). The app sends a selected infinitive when you request a translation. MyMemory is not bundled here; its [service terms](https://mymemory.translated.net/terms-and-conditions) apply to API use.

The MIT license covers this project's original code and assets. Reuse of the included datasets must follow their respective licenses and attributions.

## Quiz API

Open **Hacer una prueba** in the footer to configure a round. The quiz dialog starts with the Top 50 group and remembers your choices, including custom forms, in the current browser. The quiz uses the browser’s verb data for question generation and grading. The **vos** and **vosotros** switches in settings also apply to quiz prompts. Answers that differ from an accepted form only in accents, diaereses, or `n` versus `ñ` earn half a point.

```js
import { createQuiz } from "./src/verb-quiz.mjs";
import { openVerbSearch } from "./src/verb-search.mjs";

const catalog = await openVerbSearch(database);
const questions = await createQuiz(database, catalog, {
  count: 20,
  level: "A2",
  pool: 100,
  irregularPercent: 35,
});
```

The quiz generates one question per distinct verb and returns all accepted answers for each question. `count` accepts 10, 20, or 30. Use `pool` to draw from the top 50, 100, or 200 verbs by CORPES rank, or pass `"all"` for the whole catalog. `irregularPercent` ranges from 0 to 100 and rounds to the nearest whole verb. Mixed regular and irregular paradigms count toward the irregular quota. An infeasible combination raises a `RangeError`. The generator defaults to A1, the whole catalog, and 50% irregular verbs.

The browser saves difficulty by verb and by form and person. An incorrect submission adds one difficulty point. A spelling-mark-only error adds 0.25 for one changed letter or 0.5 for several. A correct answer removes one point, and the verb leaves the list at zero. Open **Ajustes → Práctica** to review, remove, or reset this history.

**Saltar y evitar** is available on **vos** questions and the first **vosotros** question of each round. It replaces the question in place, discards any answer to it, and excludes that pronoun from the rest of the round. The quiz can ask the same verb with a different pronoun when the selected pool has no spare replacement.

Pass the entries from `createPracticeHistory().list()` as `practice`, and set `reviewPercent` to target a share of saved verbs within the selected frequency pool and irregular quota. The app starts the slider at 30%. The generator fills the round from other available verbs when needed. `prioritizeWeakForms` also favors difficult form and person combinations on other verbs when they fit the quiz options.

The cumulative presets cover A1, A2, B1, B2.1, and B2.2. The two B2 presets split the B2 material for this app. Supply `forms` to use a custom selection from `etiquetasDeFormas` and `people` to limit the pronouns. [Instituto Cervantes A1–A2 grammar inventory](https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/niveles/02_gramatica_inventario_a1-a2.htm) · [B1–B2 grammar inventory](https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/niveles/02_gramatica_inventario_b1-b2.htm)

Under **Nivel → Editar**, each enabled form has a frequency slider and a percentage of the random draw. Preferences are saved in the browser. The simple infinitive, gerund, and participle start with one fifth of the weight of an ordinary tense. Pass integer weights from 1 to 100 in `formWeights` to customize `createQuiz`. A verb’s available forms and the difficult-form practice option can affect the final mix.

## Reference tests

`npm test` builds the database in a temporary directory, verifies reproducibility and catalog integrity, and runs lookup and answer-grading tests. The same command checks our answers against a sample of entries in the RAE and ASALE dictionaries. [The test cases](tests/fixtures/rae-forms.json) record the tense, person, accepted spellings, and source URL for each example. The suite compares complete answer sets for those cells so it catches extra answers as well as missing variants. The tests run offline. [Diccionario de la lengua española](https://dle.rae.es/) · [Diccionario panhispánico de dudas](https://www.rae.es/dpd/)
