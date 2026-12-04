import { compareAnswerSpelling } from "./spanish-spelling.mjs";
import { etiquetasDeFormas, gradeAnswer, VerbDataError } from "./verb-database.mjs";
import { createQuiz, QuizPoolError, quizPools, quizPresets, quizSizes } from "./verb-quiz.mjs";

const verdicts = {
  correct: { points: 1, mark: "✓", label: "Correcto. " },
  accent: { points: 0.5, mark: "½", label: "Medio punto por una diferencia de tilde, diéresis o eñe. " },
  incorrect: { points: 0, mark: "×", label: "Respuesta incorrecta. " },
};
const scoreFormat = new Intl.NumberFormat("es");

function showSpelling(element, letters, changes) {
  for (const [index, letter] of letters.entries()) {
    if (changes.has(index)) {
      const mark = document.createElement("span");
      mark.className = "quiz-letter-change";
      mark.textContent = letter;
      element.append(mark);
    } else {
      element.append(letter);
    }
  }
  element.normalize();
}

function closestCorrection(response, { verdict, answers }) {
  const candidates = verdict === "accent"
    ? answers.filter((expected) => gradeAnswer(response, [expected]) === "accent")
    : answers;
  return candidates.map((expected) => ({ expected, ...compareAnswerSpelling(response, expected) }))
    .sort((first, second) => first.distance - second.distance)[0];
}

export function setupQuizDialog(dialog, trigger, { database, catalog, formGroups, getPeople, translationButton, practiceHistory }) {
  const title = dialog.querySelector("#titulo-prueba");
  const setup = dialog.querySelector("#configurar-prueba");
  const options = dialog.querySelector("#opciones-prueba");
  const count = dialog.querySelector("#cantidad-prueba");
  const pool = dialog.querySelector("#grupo-prueba");
  const percent = dialog.querySelector("#irregulares-prueba");
  const percentLabel = dialog.querySelector("#porcentaje-prueba");
  const fraction = dialog.querySelector("#recuento-prueba");
  const review = dialog.querySelector("#repaso-prueba");
  const reviewLabel = dialog.querySelector("#porcentaje-repaso-prueba");
  const reviewCount = dialog.querySelector("#recuento-repaso-prueba");
  const focusWeakForms = dialog.querySelector("#priorizar-dificultades-prueba");
  const level = dialog.querySelector("#nivel-prueba");
  const edit = dialog.querySelector("#editar-prueba");
  const editor = dialog.querySelector("#formas-prueba");
  const status = dialog.querySelector("#estado-prueba");
  const start = dialog.querySelector("#empezar-prueba");
  const questionForm = dialog.querySelector("#pregunta-prueba");
  const progress = dialog.querySelector("#progreso-prueba");
  const cue = dialog.querySelector("#verbo-prueba");
  const prompt = dialog.querySelector("#forma-prueba");
  const answer = dialog.querySelector("#respuesta-prueba");
  const markedAnswer = dialog.querySelector("#respuesta-revisada-prueba");
  const feedback = dialog.querySelector("#correccion-prueba");
  const check = dialog.querySelector("#comprobar-prueba");
  const result = dialog.querySelector("#resultado-prueba");
  const score = dialog.querySelector("#puntuacion-prueba");
  const repeat = dialog.querySelector("#repetir-prueba");
  let questions = [];
  let index = 0;
  let points = 0;
  let revision = 0;

  for (const size of quizSizes) count.add(new Option(size, size));
  for (const size of quizPools) pool.add(new Option(size === "all" ? "Todos" : `Top ${size}`, size));
  pool.value = "all";
  for (const name of Object.keys(quizPresets)) level.add(new Option(name, name));
  const custom = new Option("Personalizado", "personalizado");
  custom.disabled = true;
  custom.hidden = true;
  level.add(custom);

  const choices = [];
  for (const [title, forms] of formGroups) {
    const group = document.createElement("fieldset");
    const heading = document.createElement("legend");
    heading.textContent = title;
    group.append(heading);
    for (const form of forms) {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = form;
      label.append(checkbox, etiquetasDeFormas[form]);
      group.append(label);
      choices.push(checkbox);
    }
    editor.append(group);
  }

  function selectedForms() {
    return choices.filter((choice) => choice.checked).map((choice) => choice.value);
  }

  function updateOptions() {
    percentLabel.value = `${percent.value}%`;
    percent.setAttribute("aria-valuetext", percentLabel.value);
    const irregulars = Math.round(Number(count.value) * Number(percent.value) / 100);
    fraction.textContent = `${irregulars} de ${count.value} verbos`;
    reviewLabel.value = `${review.value}%`;
    review.setAttribute("aria-valuetext", reviewLabel.value);
    const target = Math.round(Number(count.value) * Number(review.value) / 100);
    reviewCount.textContent = practiceHistory.list().length
      ? `Objetivo de repaso · ${target} de ${count.value} verbos`
      : "Aún no tienes verbos guardados para repasar.";
    start.disabled = selectedForms().length === 0;
    status.textContent = start.disabled ? "Elige al menos un tiempo o una forma." : "";
  }

  function applyPreset() {
    const forms = quizPresets[level.value];
    for (const choice of choices) choice.checked = forms.includes(choice.value);
    custom.hidden = true;
    updateOptions();
  }

  function showEditor(open) {
    editor.hidden = !open;
    edit.setAttribute("aria-expanded", open);
    edit.textContent = open ? "Ocultar" : "Editar";
  }

  function showSetup() {
    setup.hidden = false;
    questionForm.hidden = true;
    result.hidden = true;
    options.disabled = false;
    showEditor(false);
    updateOptions();
  }

  function showQuestion() {
    const question = questions[index];
    setup.hidden = true;
    questionForm.hidden = false;
    progress.textContent = `Pregunta ${index + 1} de ${questions.length}`;
    const shownVerb = question.cue ?? question.verb;
    cue.textContent = shownVerb;
    cue.parentElement.replaceChildren(translationButton(shownVerb), cue);
    const form = etiquetasDeFormas[question.form];
    prompt.textContent = [question.cue ? "Escribe el infinitivo" : form, question.person].filter(Boolean).join(" · ");
    answer.value = "";
    answer.readOnly = false;
    answer.hidden = false;
    markedAnswer.hidden = true;
    markedAnswer.textContent = "";
    feedback.textContent = "";
    check.textContent = "Comprobar";
    check.disabled = false;
    answer.focus();
  }

  async function checkAnswer(question, response) {
    const answers = question.answers;
    const verdict = gradeAnswer(response, answers);
    if (verdict === "correct" || !question.cue || !catalog.getVerb(response)) return { verdict, answers };

    // Two infinitives can share the gerund displayed as the clue.
    const gerunds = await database.forms(response, "gerundio");
    if (gerunds.includes(question.cue)) {
      const alternatives = await database.forms(response, "infinitivo");
      const alternateVerdict = gradeAnswer(response, alternatives);
      if (verdicts[alternateVerdict].points > verdicts[verdict].points) {
        return { verdict: alternateVerdict, answers: alternatives };
      }
    }
    return { verdict, answers };
  }

  function showVerdict(response, { verdict, answers }, closest) {
    const outcome = verdicts[verdict];
    const mark = document.createElement("span");
    mark.className = `quiz-mark quiz-mark-${verdict}`;
    mark.textContent = outcome.mark;
    mark.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.className = "visually-hidden";
    label.textContent = outcome.label;
    const correction = document.createElement("span");
    correction.className = "quiz-correction";
    feedback.replaceChildren(mark, label, correction);
    if (verdict === "correct") {
      correction.textContent = answers.find((expected) => gradeAnswer(response, [expected]) === "correct");
      return;
    }

    showSpelling(markedAnswer, closest.typed, closest.typedErrors);
    answer.hidden = true;
    markedAnswer.hidden = false;

    showSpelling(correction, closest.correct, closest.corrections);
    for (const expected of answers) {
      if (expected !== closest.expected) correction.append(` o ${expected}`);
    }
  }

  edit.addEventListener("click", () => showEditor(editor.hidden));
  for (const control of [count, pool]) control.addEventListener("change", updateOptions);
  for (const slider of [percent, review]) slider.addEventListener("input", updateOptions);
  level.addEventListener("change", applyPreset);
  editor.addEventListener("change", () => {
    custom.hidden = false;
    level.value = custom.value;
    updateOptions();
  });
  applyPreset();

  trigger.addEventListener("click", () => {
    ++revision;
    showSetup();
    dialog.showModal();
  });
  trigger.disabled = false;

  setup.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (start.disabled) return;
    const request = ++revision;
    start.disabled = true;
    options.disabled = true;
    status.textContent = "Preparando la prueba…";
    try {
      const round = await createQuiz(database, catalog, {
        count: Number(count.value), forms: selectedForms(),
        pool: pool.value === "all" ? pool.value : Number(pool.value),
        irregularPercent: Number(percent.value), people: getPeople(),
        reviewPercent: Number(review.value), practice: practiceHistory.list(), prioritizeWeakForms: focusWeakForms.checked,
      });
      if (!dialog.open || request !== revision) return;
      questions = round;
      index = 0;
      points = 0;
      showQuestion();
    } catch (error) {
      if (!dialog.open || request !== revision) return;
      options.disabled = false;
      start.disabled = false;
      if (error instanceof QuizPoolError) {
        const kind = error.kind === "regular" ? "regulares" : "irregulares";
        status.textContent = `La prueba requiere ${error.required} verbos ${kind}. Con estas opciones hay ${error.available}. Ajusta el grupo, el porcentaje o las formas.`;
        return;
      }
      if (error instanceof VerbDataError) {
        const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
        status.textContent = local
          ? "No se pudieron cargar los datos de los verbos. Comprueba que el servidor local de Conjugar sigue en marcha."
          : "No se pudieron cargar los datos de los verbos. Comprueba tu conexión o recarga la página.";
      } else {
        status.textContent = "No se pudo preparar la prueba. Vuelve a intentarlo.";
      }
      console.error(error);
    }
  });

  questionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (check.disabled) return;
    if (answer.readOnly) {
      index += 1;
      if (index < questions.length) {
        showQuestion();
      } else {
        questionForm.hidden = true;
        result.hidden = false;
        score.textContent = `${scoreFormat.format(points)} de ${questions.length} puntos`;
        score.focus();
      }
      return;
    }

    const response = answer.value.trim();
    if (!response) {
      feedback.textContent = "Escribe una respuesta.";
      answer.focus();
      return;
    }

    const request = revision;
    const question = questions[index];
    check.disabled = true;
    answer.readOnly = true;
    try {
      const result = await checkAnswer(question, response);
      if (!dialog.open || request !== revision) return;
      const closest = result.verdict === "correct" ? null : closestCorrection(response, result);
      await practiceHistory.record(question, result.verdict, closest?.corrections.size);
      if (!dialog.open || request !== revision) return;
      showVerdict(response, result, closest);
      points += verdicts[result.verdict].points;
      check.textContent = index + 1 === questions.length ? "Ver resultado" : "Siguiente";
      check.disabled = false;
      check.focus();
    } catch (error) {
      if (!dialog.open || request !== revision) return;
      feedback.textContent = "No se pudo comprobar esa forma. Vuelve a intentarlo.";
      answer.readOnly = false;
      check.disabled = false;
      answer.focus();
      console.error(error);
    }
  });

  repeat.addEventListener("click", () => {
    showSetup();
    title.focus();
  });
}
