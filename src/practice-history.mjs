const storageKey = "conjugar.practiceHistory";
const alphabet = new Intl.Collator("es");

export function comparePracticeRank(first, second) {
  return second.score - first.score || alphabet.compare(first.verb, second.verb);
}

export function rankPracticeContexts(entries) {
  const totals = new Map();
  for (const { contexts } of entries) {
    for (const { form, person, score } of contexts) {
      const key = `${form}:${person ?? ""}`;
      totals.set(key, { form, person, score: (totals.get(key)?.score ?? 0) + score });
    }
  }
  return [...totals.values()].sort((first, second) => second.score - first.score);
}

export function createPracticeHistory(storage = () => globalThis.localStorage, locks = globalThis.navigator?.locks) {
  let temporary;

  function read() {
    if (temporary) return temporary;
    try {
      const entries = JSON.parse(storage().getItem(storageKey) ?? "[]");
      return Array.isArray(entries) ? entries.filter((entry) =>
        typeof entry?.verb === "string" && Number.isFinite(entry.score) && entry.score > 0 && Array.isArray(entry.contexts)) : [];
    } catch {
      return [];
    }
  }

  async function change(transform) {
    function save() {
      const previous = read();
      const entries = transform(previous);
      if (entries === previous) return;
      try {
        if (entries.length) storage().setItem(storageKey, JSON.stringify(entries));
        else storage().removeItem(storageKey);
        temporary = undefined;
      } catch {
        temporary = entries;
      }
    }

    if (locks) await locks.request(storageKey, save).catch(save);
    else save();
  }

  return {
    list: () => [...read()].sort(comparePracticeRank),
    async record({ verb, form, person }, verdict, changedLetters = 1) {
      const changeInScore = verdict === "correct" ? -1 : verdict === "accent" ? (changedLetters > 1 ? 0.5 : 0.25) : 1;
      await change((entries) => {
        const previous = entries.find((entry) => entry.verb === verb);
        if (!previous && changeInScore < 0) return entries;
        const otherVerbs = entries.filter((entry) => entry.verb !== verb);
        const score = (previous?.score ?? 0) + changeInScore;
        if (score <= 0) return otherVerbs;

        const contexts = previous?.contexts ?? [];
        const matches = (entry) => entry.form === form && entry.person === person;
        const contextScore = (contexts.find(matches)?.score ?? 0) + changeInScore;
        const pending = contexts.filter((entry) => !matches(entry));
        if (contextScore > 0) pending.push({ form, person, score: contextScore });
        return [...otherVerbs, { verb, score, contexts: pending }];
      });
    },
    remove: (verb) => change((entries) => entries.filter((entry) => entry.verb !== verb)),
    clear: () => change(() => []),
  };
}
