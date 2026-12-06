import { etiquetasDeFormas } from "./verb-database.mjs";
import { quizPools, quizPresets, quizSizes, validQuizFormWeight } from "./verb-quiz.mjs";

const storageKey = "conjugar.quizPreferences";
export const customQuizLevel = "personalizado";

function percentage(value, fallback) {
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : fallback;
}

function validOptions(saved) {
  const customForms = Array.isArray(saved.forms)
    ? [...new Set(saved.forms.filter((form) => typeof form === "string" && Object.hasOwn(etiquetasDeFormas, form)))]
    : [];
  const preset = typeof saved.level === "string" && Object.hasOwn(quizPresets, saved.level) ? saved.level : "A1";
  const hasCustomForms = Array.isArray(saved.forms) && (saved.forms.length === 0 || customForms.length > 0);
  const level = saved.level === customQuizLevel && hasCustomForms ? customQuizLevel : preset;

  return {
    count: quizSizes.includes(saved.count) ? saved.count : quizSizes[0],
    pool: quizPools.includes(saved.pool) ? saved.pool : 50,
    level,
    forms: level === customQuizLevel ? customForms : quizPresets[level],
    formWeights: Object.fromEntries(Object.entries(saved.formWeights ?? {}).filter(([form, weight]) =>
      Object.hasOwn(etiquetasDeFormas, form) && validQuizFormWeight(weight))),
    irregularPercent: percentage(saved.irregularPercent, 50),
    reviewPercent: percentage(saved.reviewPercent, 30),
    prioritizeWeakForms: typeof saved.prioritizeWeakForms === "boolean" ? saved.prioritizeWeakForms : true,
  };
}

export function quizPreferences(storage = () => globalThis.localStorage) {
  let temporary;

  return {
    read() {
      if (temporary) return temporary;
      try {
        return validOptions(JSON.parse(storage().getItem(storageKey)) ?? {});
      } catch {
        return validOptions({});
      }
    },
    save(options) {
      const saved = validOptions(options);
      try {
        storage().setItem(storageKey, JSON.stringify(saved));
        temporary = undefined;
      } catch {
        temporary = saved;
      }
    },
  };
}
