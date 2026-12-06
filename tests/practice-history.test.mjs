import assert from "node:assert/strict";
import { test } from "node:test";
import { createPracticeHistory, rankPracticeContexts } from "../src/practice-history.mjs";
import { createQuiz } from "../src/verb-quiz.mjs";

const weak = { form: "preterito_perfecto_compuesto_indicativo", person: "vosotros" };
const present = { form: "presente_indicativo", person: "yo" };

test("practice scores persist by verb and form, recover on successes, and can be removed or reset", async () => {
  const saved = new Map();
  const storage = () => ({
    getItem: (key) => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: (key) => saved.delete(key),
  });
  const first = createPracticeHistory(storage, null);
  await first.record({ verb: "andar", ...present }, "correct");
  assert.equal(saved.size, 0);
  await first.record({ verb: "andar", ...weak }, "incorrect");
  await first.record({ verb: "andar", ...present }, "accent", 1);
  await first.record({ verb: "andar", ...present }, "accent", 2);
  await first.record({ verb: "ser", ...weak }, "incorrect");

  const second = createPracticeHistory(storage, null);
  assert.deepEqual(second.list(), [
    { verb: "andar", score: 1.75, contexts: [{ ...weak, score: 1 }, { ...present, score: 0.75 }] },
    { verb: "ser", score: 1, contexts: [{ ...weak, score: 1 }] },
  ]);
  assert.deepEqual(rankPracticeContexts(second.list()), [{ ...weak, score: 2 }, { ...present, score: 0.75 }]);
  await second.record({ verb: "andar", ...weak }, "correct");
  assert.deepEqual(first.list().find(({ verb }) => verb === "andar"), {
    verb: "andar", score: 0.75, contexts: [{ ...present, score: 0.75 }],
  });
  await second.record({ verb: "andar", ...present }, "correct");
  assert.deepEqual(first.list().map(({ verb }) => verb), ["ser"]);
  await second.record({ verb: "oír", form: "infinitivo", person: null }, "accent");
  await first.remove("ser");
  assert.deepEqual(second.list(), [{ verb: "oír", score: 0.25, contexts: [{ form: "infinitivo", person: null, score: 0.25 }] }]);
  await second.clear();
  assert.deepEqual(first.list(), []);
  assert.equal(saved.size, 0);
});

test("practice can be used in the current page when browser storage is blocked", async () => {
  const history = createPracticeHistory(() => { throw new Error("Storage unavailable"); }, null);
  await history.record({ verb: "ser", ...weak }, "incorrect");
  assert.equal(history.list()[0].score, 1);
  await history.clear();
  assert.deepEqual(history.list(), []);
});

const regular = Array.from({ length: 10 }, (_, index) => ({ name: `r${index}`, regularity: "regular" }));
const irregular = Array.from({ length: 10 }, (_, index) => ({ name: `i${index}`, regularity: "irregular" }));
const catalog = { entries: [...regular, ...irregular] };
const database = { forms: async (verb) => verb === "r0" ? [] : ["forma"] };
const opts = {
  count: 10, irregularPercent: 40, forms: [weak.form, present.form], formWeights: { [weak.form]: 1, [present.form]: 100 },
  people: ["vosotros", "yo"], random: () => 0.4,
};

function progress(verb, score) {
  return { verb, score, contexts: [{ ...weak, score }] };
}

test("review prioritizes ranked verbs and weak form/person combinations and falls back when necessary", async () => {
  const practice = [progress("r0", 100), progress("r1", 4), progress("i0", 3), progress("r2", 2), progress("excluded", 500)];
  const review = await createQuiz(database, catalog, { ...opts, practice, reviewPercent: 20 });
  assert.equal(review.length, 10);
  assert.equal(new Set(review.map(({ verb }) => verb)).size, 10);
  assert.equal(review.filter(({ verb }) => verb.startsWith("i")).length, 4);
  assert.deepEqual(review.filter(({ verb }) => practice.some((entry) => entry.verb === verb)).map(({ verb }) => verb).sort(), ["i0", "r1"]);
  assert.ok(review.every(({ form, person }) => form === weak.form && person === weak.person));

  const more = await createQuiz(database, catalog, { ...opts, practice, reviewPercent: 100, prioritizeWeakForms: false });
  assert.equal(more.length, 10);
  assert.deepEqual(more.filter(({ verb }) => practice.some((entry) => entry.verb === verb)).map(({ verb }) => verb).sort(), ["i0", "r1", "r2"]);
  assert.ok(more.every(({ form, person }) => form === present.form && person === present.person));

  const fresh = await createQuiz(database, catalog, { ...opts, practice, reviewPercent: 0, people: ["yo"] });
  assert.ok(fresh.every(({ verb, person }) => person === "yo" && !practice.some((entry) => entry.verb === verb)));
  await assert.rejects(createQuiz(database, catalog, { ...opts, reviewPercent: 101 }), /Invalid quiz options/u);
});

test("review reserves room for saved verbs needed to satisfy the irregular quota", async () => {
  const practice = [progress("r1", 10), progress("r2", 9), progress("r3", 8),
    ...irregular.slice(0, 8).map(({ name }) => progress(name, 1))];
  const round = await createQuiz(database, catalog, { ...opts, practice, reviewPercent: 30 });
  assert.equal(round.length, 10);
  assert.equal(round.filter(({ verb }) => verb.startsWith("i")).length, 4);
  const reviewed = round.filter(({ verb }) => practice.some((entry) => entry.verb === verb));
  assert.equal(reviewed.filter(({ verb }) => verb.startsWith("i")).length, 2);
  assert.deepEqual(reviewed.filter(({ verb }) => verb.startsWith("r")).map(({ verb }) => verb), ["r1"]);
});
