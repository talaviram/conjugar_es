const preferenceKey = "conjugar.translationLanguage";

export const translationLanguages = Object.freeze({
  de: "Alemán", ar: "Árabe", ca: "Catalán", "zh-CN": "Chino simplificado", "zh-TW": "Chino tradicional",
  ko: "Coreano", eu: "Euskera", fr: "Francés", gl: "Gallego", el: "Griego", he: "Hebreo", hi: "Hindi",
  en: "Inglés", it: "Italiano", ja: "Japonés", nl: "Neerlandés", pl: "Polaco", pt: "Portugués",
  ru: "Ruso", sv: "Sueco", tr: "Turco", uk: "Ucraniano", vi: "Vietnamita",
});

export function suggestedTranslationLanguage(locales) {
  for (const locale of locales) {
    const [base, ...subtags] = locale.toLowerCase().split("-");
    if (base === "zh") return subtags.some((tag) => ["hant", "tw", "hk", "mo"].includes(tag)) ? "zh-TW" : "zh-CN";
    if (Object.hasOwn(translationLanguages, base)) return base;
  }
  return "en";
}

export function translationPreferences(storage = () => globalThis.localStorage) {
  let temporary;
  return {
    read() {
      if (temporary !== undefined) return temporary ?? undefined;
      try {
        const saved = storage().getItem(preferenceKey);
        return Object.hasOwn(translationLanguages, saved) ? saved : undefined;
      } catch {
        return undefined;
      }
    },
    save(language) {
      if (!Object.hasOwn(translationLanguages, language)) return;
      try {
        storage().setItem(preferenceKey, language);
        temporary = undefined;
      } catch {
        // The current page can remember a selection when persistent storage is blocked.
        temporary = language;
      }
    },
    clear() {
      try {
        storage().removeItem(preferenceKey);
        temporary = undefined;
      } catch {
        temporary = null;
      }
    },
  };
}

export class TranslationLimitError extends Error {}

export function createVerbTranslator(fetchImpl = globalThis.fetch) {
  const cache = new Map();

  async function request(verb, language) {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.search = new URLSearchParams({ q: verb, langpair: `es|${language}` });
    const response = await fetchImpl(url);
    if (response.status === 429) throw new TranslationLimitError();
    if (!response.ok) throw new Error(`Translation request failed (${response.status})`);

    const data = await response.json();
    const status = Number(data.responseStatus);
    if (status === 429 || data.quotaFinished === true) throw new TranslationLimitError();
    const text = data.responseData?.translatedText;
    if (status !== 200 || typeof text !== "string" || !text.trim()) throw new Error("Translation unavailable");
    return text.trim();
  }

  return async function translate(verb, language) {
    if (!Object.hasOwn(translationLanguages, language)) throw new Error("Unsupported translation language");
    const key = `${language}:${verb}`;
    if (!cache.has(key)) {
      cache.set(key, request(verb, language).catch((error) => {
        cache.delete(key);
        throw error;
      }));
    }
    return cache.get(key);
  };
}
