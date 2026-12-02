const acute = { a: "á", e: "é", i: "í", o: "ó", u: "ú" };
const plain = { á: "a", é: "e", í: "i", ó: "o", ú: "u" };
const vowel = /[aeiouáéíóúü]/;
const strong = /[aeoáéó]/;
const accentedWeak = /[íú]/;

function vowelGroups(word) {
  const groups = [];
  let lastVowel = -2;
  for (let index = 0; index < word.length; index += 1) {
    const letter = word[index];
    if (!vowel.test(letter)) continue;
    if (letter === "u" && /[gq]/.test(word[index - 1] ?? "") && /[eiéí]/.test(word[index + 1] ?? "")) continue;

    const previous = groups.at(-1);
    const contiguous = index === lastVowel + 1 || (index === lastVowel + 2 && word[index - 1] === "h");
    const hasStrong = previous?.some((position) => strong.test(word[position]));
    const hasAccentedWeak = previous?.some((position) => accentedWeak.test(word[position]));
    const lastLetter = word[lastVowel];
    const sameVowel = (plain[lastLetter] ?? lastLetter) === (plain[letter] ?? letter);
    const hiatus = sameVowel || (hasStrong && (strong.test(letter) || accentedWeak.test(letter))) ||
      (hasAccentedWeak && strong.test(letter));

    if (previous && contiguous && !hiatus) previous.push(index);
    else groups.push([index]);
    lastVowel = index;
  }
  return groups;
}

function defaultStressGroup(word, groups) {
  return groups.at(/[aeiouáéíóúüns]$/u.test(word) && groups.length > 1 ? -2 : -1);
}

// Infinitives, gerunds and affirmative commands retain their stress when a clitic is attached.
export function attachClitic(word, clitic, dropFinalS = false) {
  const writtenAccent = word.search(/[áéíóú]/);
  const defaultGroup = defaultStressGroup(word, vowelGroups(word));
  const stress = writtenAccent >= 0 ? writtenAccent :
    defaultGroup.find((position) => strong.test(word[position])) ?? defaultGroup.at(-1);
  const stem = dropFinalS ? word.slice(0, -1) : word;
  const joined = stem.replace(/[áéíóú]/g, (letter) => plain[letter]) + clitic;
  const marksHiatus = accentedWeak.test(word[stress]) &&
    (/[aeoáéó]h?$/.test(word.slice(0, stress)) || /^h?[aeoáéó]/.test(word.slice(stress + 1)));

  if (!marksHiatus && defaultStressGroup(joined, vowelGroups(joined)).includes(stress)) return joined;
  return joined.slice(0, stress) + acute[joined[stress]] + joined.slice(stress + 1);
}
