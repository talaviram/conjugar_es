export function conjugationParts(answer, patterns) {
  if (!patterns.length) return null;

  const offset = answer.lastIndexOf(" ") + 1;
  const prefix = answer.slice(0, offset);
  const word = answer.slice(offset);
  const exact = patterns.find(({ stem, ending, clitic }) => word === stem + ending + clitic);
  const pattern = exact ?? patterns.find(({ ending, clitic }) => ending && word.endsWith(ending + clitic));

  if (pattern) {
    const { ending, clitic } = pattern;
    const stem = word.slice(0, word.length - ending.length - clitic.length);
    return { prefix, stem, ending, clitic, changed: stem !== pattern.stem };
  }

  // An irregular form with a different ending has no reliable stem boundary here.
  const knownClitic = patterns[0].clitic;
  const clitic = word.endsWith(knownClitic) ? knownClitic : "";
  return { prefix, stem: word.slice(0, word.length - clitic.length), ending: "", clitic, changed: true };
}
