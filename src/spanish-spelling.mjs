export function foldSpanishSpelling(text) {
  return text.normalize("NFC").replace(/[áéíóúüñÁÉÍÓÚÜÑ]/gu, (letter) => letter.normalize("NFD")[0]);
}

export function answerSpelling(text) {
  return text.normalize("NFC").trim().replace(/\s+/gu, " ").replace(/^¡\s*|\s*!$/gu, "");
}

export function compareAnswerSpelling(answer, expected) {
  const typed = [...answerSpelling(answer)];
  const correct = [...answerSpelling(expected)];
  const left = typed.map((letter) => letter.toLowerCase());
  const right = correct.map((letter) => letter.toLowerCase());
  const foldedLeft = left.map(foldSpanishSpelling);
  const foldedRight = right.map(foldSpanishSpelling);
  const changeCost = (i, j) => left[i] === right[j] ? 0 : foldedLeft[i] === foldedRight[j] ? 1 : 2;

  // Align spelling marks before unrelated letters, so an extra letter does not shift the highlights.
  const costs = [Array.from({ length: right.length + 1 }, (_, j) => 2 * j)];
  for (let i = 1; i <= left.length; i++) {
    const previous = costs[i - 1];
    const row = [2 * i];
    for (let j = 1; j <= right.length; j++) {
      row[j] = Math.min(previous[j] + 2, row[j - 1] + 2, previous[j - 1] + changeCost(i - 1, j - 1));
    }
    costs.push(row);
  }

  let i = left.length;
  let j = right.length;
  const distance = costs[i][j];
  const typedErrors = new Set();
  const corrections = new Set();
  while (i || j) {
    if (i && j && costs[i][j] === costs[i - 1][j - 1] + changeCost(i - 1, j - 1)) {
      i--;
      j--;
      if (left[i] !== right[j]) {
        typedErrors.add(i);
        corrections.add(j);
      }
    } else if (i && costs[i][j] === costs[i - 1][j] + 2) {
      typedErrors.add(--i);
    } else {
      corrections.add(--j);
    }
  }
  return { typed, correct, typedErrors, corrections, distance };
}
