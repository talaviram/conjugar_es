import assert from "node:assert/strict";
import { test } from "node:test";
import { createQuiz, quizFormWeight, replaceQuizQuestions } from "../src/verb-quiz.mjs";

const present = "presente_indicativo";
const gerund = "gerundio";
const catalog = {
  entries: Array.from({ length: 11 }, (_, index) => ({ name: `verb${index}`, regularity: "regular" })),
};
const database = { forms: async (_, form) => [form] };
const options = {
  count: 10, irregularPercent: 0, forms: [present, gerund], people: ["tú"], random: () => 0.7,
};

test("the simple non-personal forms have a lower default chance than other forms", async () => {
  for (const form of ["infinitivo", gerund, "participio"]) assert.equal(quizFormWeight(form), 10);
  for (const form of [present, "infinitivo_compuesto", "gerundio_compuesto"]) assert.equal(quizFormWeight(form), 50);
  const round = await createQuiz(database, catalog, options);
  assert.ok(round.every(({ form }) => form === present));
});

test("the same odds apply to replacement questions and fall back when a form is unavailable", async () => {
  const formWeights = { [present]: 1, [gerund]: 100 };
  const formLimited = { forms: async (verb, form) => verb === "verb0" && form === gerund ? [] : [form] };
  const round = await createQuiz(formLimited, catalog, { ...options, formWeights });
  assert.ok(round.some(({ verb }) => verb === "verb0"));
  assert.ok(round.every(({ verb, form }) => form === (verb === "verb0" ? present : gerund)));

  const original = [{ verb: "verb0", form: present, person: "vosotros", answers: [present] }];
  const replacement = await replaceQuizQuestions(database, catalog, original, 0, { ...options, formWeights });
  assert.equal(replacement[0].form, gerund);
  assert.equal(replacement[0].person, null);
});
