import assert from "node:assert/strict";
import { test } from "node:test";
import { createVerbTranslator, suggestedTranslationLanguage, translationPreferences, TranslationLimitError } from "../src/verb-translation.mjs";

test("the first translation suggests a supported browser language or English", () => {
  assert.equal(suggestedTranslationLanguage(["es-ES", "fr-CA", "en-US"]), "fr");
  assert.equal(suggestedTranslationLanguage(["zh-Hant-HK"]), "zh-TW");
  assert.equal(suggestedTranslationLanguage(["zh-Hans"]), "zh-CN");
  assert.equal(suggestedTranslationLanguage(["fa", "es-ES"]), "en");
});

test("the last confirmed language persists across page loads and works with blocked storage", () => {
  const saved = new Map();
  const storage = () => ({
    getItem: (key) => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  });
  const first = translationPreferences(storage);
  assert.equal(first.read(), undefined);
  first.save("en");
  first.save("he");
  assert.equal(translationPreferences(storage).read(), "he");
  first.save("es");
  assert.equal(first.read(), "he");
  first.clear();
  assert.equal(translationPreferences(storage).read(), undefined);

  const blocked = translationPreferences(() => { throw new Error("storage disabled"); });
  assert.equal(blocked.read(), undefined);
  blocked.save("de");
  assert.equal(blocked.read(), "de");

  const readOnly = translationPreferences(() => ({
    getItem: () => "de",
    removeItem() { throw new Error("storage disabled"); },
  }));
  assert.equal(readOnly.read(), "de");
  readOnly.clear();
  assert.equal(readOnly.read(), undefined);
});

test("MyMemory lookup is keyless and caches requests by verb and target language", async () => {
  const requests = [];
  const translate = createVerbTranslator(async (url) => {
    requests.push(url);
    const text = url.searchParams.get("langpair") === "es|en" ? "to hear" : "entendre";
    return Response.json({ responseStatus: 200, responseData: { translatedText: text } });
  });
  assert.deepEqual(await Promise.all([translate("oír", "en"), translate("oír", "en")]), ["to hear", "to hear"]);
  assert.equal(await translate("oír", "fr"), "entendre");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].origin + requests[0].pathname, "https://api.mymemory.translated.net/get");
  assert.deepEqual(Object.fromEntries(requests[0].searchParams), { q: "oír", langpair: "es|en" });
  await assert.rejects(translate("oír", "es"), /Unsupported translation language/);
  assert.equal(requests.length, 2);
});

test("failed or quota-limited translations can be retried", async () => {
  const responses = [
    new Response(null, { status: 429 }),
    Response.json({ responseStatus: "429", responseData: { translatedText: "Limit reached" } }),
    Response.json({ responseStatus: 200, responseData: {} }),
    Response.json({ responseStatus: 200, responseData: { translatedText: "write" } }),
  ];
  const translate = createVerbTranslator(async () => responses.shift());
  await assert.rejects(translate("escribir", "en"), TranslationLimitError);
  await assert.rejects(translate("escribir", "en"), TranslationLimitError);
  await assert.rejects(translate("escribir", "en"), /Translation unavailable/);
  assert.equal(await translate("escribir", "en"), "write");
});
