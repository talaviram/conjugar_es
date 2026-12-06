import assert from "node:assert/strict";
import { test } from "node:test";
import { customQuizLevel, quizPreferences } from "../src/quiz-preferences.mjs";
import { quizPresets } from "../src/verb-quiz.mjs";

const defaults = {
  count: 10, pool: 50, level: "A1", forms: quizPresets.A1, formWeights: {},
  irregularPercent: 50, reviewPercent: 30, prioritizeWeakForms: true,
};

function memoryStorage(initial) {
  let saved = initial;
  return () => ({ getItem: () => saved, setItem: (_key, value) => { saved = value; } });
}

test("quiz preferences default to Top 50 and remember a named preset and all options", () => {
  const storage = memoryStorage(null);
  assert.deepEqual(quizPreferences(storage).read(), defaults);

  const last = {
    count: 20, pool: "all", level: "B2.1", forms: quizPresets["B2.1"],
    formWeights: { presente_indicativo: 75, infinitivo_compuesto: 25 },
    irregularPercent: 0, reviewPercent: 100, prioritizeWeakForms: false,
  };
  quizPreferences(storage).save(last);
  const reloaded = quizPreferences(storage);
  assert.deepEqual(reloaded.read(), last);
});

test("quiz preferences keep valid custom forms and fall back for stale or corrupt data", () => {
  const saved = {
    count: 99, pool: 200, level: customQuizLevel,
    forms: ["preterito_anterior", "removed-form", "preterito_anterior", "participio"],
    formWeights: { preterito_anterior: 1, participio: 0, gerundio: 101, "removed-form": 30 },
    irregularPercent: -1, reviewPercent: 25, prioritizeWeakForms: false,
  };
  assert.deepEqual(quizPreferences(memoryStorage(JSON.stringify(saved))).read(), {
    ...defaults, pool: 200, level: customQuizLevel, forms: ["preterito_anterior", "participio"],
    formWeights: { preterito_anterior: 1 },
    reviewPercent: 25, prioritizeWeakForms: false,
  });
  const storage = memoryStorage(JSON.stringify({ level: customQuizLevel, forms: ["removed-form"] }));
  assert.deepEqual(quizPreferences(storage).read(), defaults);
  assert.deepEqual(quizPreferences(memoryStorage("{invalid JSON")).read(), defaults);
});

test("quiz preferences remember custom options during the page session when storage is blocked", () => {
  const preferences = quizPreferences(() => { throw new Error("Unavailable"); });
  assert.deepEqual(preferences.read(), defaults);
  const chosen = { ...defaults, pool: 100, level: customQuizLevel, forms: ["imperativo_negativo"] };
  preferences.save(chosen);
  assert.deepEqual(preferences.read(), chosen);
});

test("quiz preferences preserve an unfinished custom setup with no forms selected", () => {
  const storage = memoryStorage(null);
  const draft = { ...defaults, pool: 100, level: customQuizLevel, forms: [], reviewPercent: 70 };
  quizPreferences(storage).save(draft);
  assert.deepEqual(quizPreferences(storage).read(), draft);
});
