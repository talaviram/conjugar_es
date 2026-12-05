import assert from "node:assert/strict";
import { test } from "node:test";
import { VerbDataError } from "../src/verb-database.mjs";
import { replaceQuizQuestions } from "../src/verb-quiz.mjs";

const present = "presente_indicativo";
const imperative = "imperativo_afirmativo";
const participle = "participio";
const entry = (name, regularity = "regular") => ({ name, lemma: name, regularity });
const question = (verb, person, form = present) => ({ verb, person, form, answers: [verb] });
const database = { forms: async (verb, form, person) => [`${verb} ${form} ${person}`] };

test("excluding a pronoun replaces affected slots within the pool and preserves finished and unaffected questions", async () => {
  const entries = [entry("hablar"), entry("andar", "irregular"), entry("cantar"), entry("partir"), entry("volver"),
    entry("correr"), entry("tener", "irregular"), entry("apostar", "mixed"), entry("cambiar")];
  const questions = [question("hablar", "vos"), question("andar", "vos"), question("cantar", "vos"),
    question("partir", "vosotros"), question("volver", "usted", imperative), question("correr", null, participle)];
  const rounds = await replaceQuizQuestions({
    ...database, verbFrequencies: async () => Object.fromEntries(entries.slice(0, -1).map(({ lemma }) => [lemma, 1])),
  }, { search: async () => entries }, questions, 1, {
    forms: [present], people: ["tú", "vosotros", "él"], pool: 50, random: () => 0.99,
    practice: [{ verb: "andar", score: 1, contexts: [] }, { verb: "apostar", score: 1, contexts: [] }],
  });
  assert.equal(rounds.length, questions.length);
  assert.equal(rounds[0], questions[0]);
  assert.equal(rounds[3], questions[3]);
  assert.equal(rounds[4], questions[4]);
  assert.equal(rounds[5], questions[5]);
  assert.deepEqual(rounds.slice(1, 3).map(({ verb, person }) => [verb, person]), [["apostar", "tú"], ["cantar", "tú"]]);
  assert.equal(new Set(rounds.map(({ verb }) => verb)).size, rounds.length);
  assert.equal(questions[1].person, "vos");
});

test("the original verb can be asked with a different pronoun when spare verbs are unavailable offline", async () => {
  const offline = {
    forms: async (verb, form, person) => {
      if (verb === "dormir") throw new VerbDataError("Offline");
      return database.forms(verb, form, person);
    },
  };
  const questions = [question("ser", "vosotros")];
  const revised = await replaceQuizQuestions(offline, {
    entries: [entry("ser", "irregular"), entry("dormir", "irregular")],
  }, questions, 0, { forms: [present], people: ["tú"] });
  assert.deepEqual(revised, [{ verb: "ser", person: "tú", form: present, answers: ["ser presente_indicativo tú"] }]);
});
