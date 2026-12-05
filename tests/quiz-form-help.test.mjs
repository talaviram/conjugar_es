import assert from "node:assert/strict";
import { test } from "node:test";
import { quizFormHelp } from "../src/quiz-form-help.mjs";
import { etiquetasDeFormas } from "../src/verb-database.mjs";

test("each quiz form has a description and two examples so help can use a different verb", () => {
  for (const form of Object.keys(etiquetasDeFormas)) {
    const reading = quizFormHelp(form, "cantar");
    const singing = quizFormHelp(form, "leer");
    assert.ok(reading.description && reading.example && singing.example, form);
    assert.notEqual(reading.example, singing.example, form);
    assert.deepEqual(quizFormHelp(form, "leerse"), singing, form);
  }
});
