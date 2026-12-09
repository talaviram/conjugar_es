import { setupHelpPopover } from "./help-popover.mjs";
import { quizFormHelp } from "./quiz-form-help.mjs";
import { customQuizLevel, quizPreferences } from "./quiz-preferences.mjs";
import { compareAnswerSpelling } from "./spanish-spelling.mjs";
import { etiquetasDeFormas, gradeAnswer, VerbDataError } from "./verb-database.mjs";
import { createQuiz, quizFormWeight, QuizPoolError, quizPools, quizPresets, quizSizes, replaceQuizQuestions } from "./verb-quiz.mjs";

const verdicts = {
  correct: { points: 1, mark: "✓", label: "Correcto. " },
  accent: { points: 0.5, mark: "½", label: "Medio punto por una diferencia de tilde, diéresis o eñe. " },
  incorrect: { points: 0, mark: "×", label: "Respuesta incorrecta. " },
};
const scoreFormat = new Intl.NumberFormat("es");
const chanceFormat = new Intl.NumberFormat("es", { style: "percent", maximumFractionDigits: 2 });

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
  const setupBody = setup.querySelector(".quiz-scroll");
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
  const questionBody = questionForm.querySelector(".quiz-question-body");
  const progress = dialog.querySelector("#progreso-prueba");
  const cue = dialog.querySelector("#verbo-prueba");
  const prompt = dialog.querySelector("#forma-prueba");
  const helpButton = dialog.querySelector("#abrir-ayuda-forma-prueba");
  const helpPopover = dialog.querySelector("#ayuda-forma-prueba");
  const helpTitle = helpPopover.querySelector("#titulo-ayuda-forma-prueba");
  const helpDescription = helpPopover.querySelector("#descripcion-ayuda-forma-prueba");
  const helpExample = helpPopover.querySelector("#ejemplo-ayuda-forma-prueba");
  const closeHelp = setupHelpPopover(helpPopover, helpButton);
  const skip = dialog.querySelector("#saltar-persona-prueba");
  const skipStatus = dialog.querySelector("#estado-salto-prueba");
  const answer = dialog.querySelector("#respuesta-prueba");
  const markedAnswer = dialog.querySelector("#respuesta-revisada-prueba");
  const feedback = dialog.querySelector("#correccion-prueba");
  const check = dialog.querySelector("#comprobar-prueba");
  const result = dialog.querySelector("#resultado-prueba");
  const score = dialog.querySelector("#puntuacion-prueba");
  const repeat = dialog.querySelector("#repetir-prueba");
  const preferences = quizPreferences();
  const fullScreenQuiz = window.matchMedia("(max-width: 40rem), (any-pointer: coarse)");
  const viewport = window.visualViewport;
  let viewportFrame = 0;
  let roundOptions;
  let questions = [];
  let pendingGrade;
  let index = 0;
  let points = 0;
  let hasShownVosotros = false;
  let revision = 0;
  let savedOptions;

  function keepAnswerVisible() {
    if (document.activeElement !== answer) return;
    const body = questionBody.getBoundingClientRect();
    const input = answer.getBoundingClientRect();
    const gap = Math.min(8, Math.max(0, (body.height - input.height) / 2));
    if (input.bottom > body.bottom - gap) questionBody.scrollTop += input.bottom - body.bottom + gap;
    else if (input.top < body.top + gap) questionBody.scrollTop += input.top - body.top - gap;
  }

  function fitQuizToViewport() {
    if (!dialog.open || !fullScreenQuiz.matches || !viewport) return;
    dialog.style.setProperty("--quiz-top", `${viewport.offsetTop}px`);
    dialog.style.setProperty("--quiz-left", `${viewport.offsetLeft}px`);
    dialog.style.setProperty("--quiz-width", `${viewport.width}px`);
    dialog.style.setProperty("--quiz-height", `${viewport.height}px`);
    keepAnswerVisible();
  }

  function scheduleViewportFit() {
    if (!dialog.open || !fullScreenQuiz.matches || viewportFrame) return;
    viewportFrame = requestAnimationFrame(() => {
      viewportFrame = 0;
      fitQuizToViewport();
    });
  }

  function focusAnswer() {
    const preventScroll = fullScreenQuiz.matches && Boolean(viewport);
    answer.focus({ preventScroll });
    if (preventScroll) keepAnswerVisible();
  }

  viewport?.addEventListener("resize", scheduleViewportFit);
  viewport?.addEventListener("scroll", scheduleViewportFit);
  fullScreenQuiz.addEventListener("change", scheduleViewportFit);

  for (const size of quizSizes) count.add(new Option(size, size));
  for (const size of quizPools) pool.add(new Option(size === "all" ? "Todos" : `Top ${size}`, size));
  for (const name of Object.keys(quizPresets)) level.add(new Option(name, name));
  const custom = new Option("Personalizado", customQuizLevel);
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
      const name = etiquetasDeFormas[form];
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = form;
      label.append(checkbox, name);

      const frequency = document.createElement("div");
      frequency.className = "quiz-form-frequency";
      const weight = document.createElement("input");
      weight.type = "range";
      weight.min = "1";
      weight.max = "100";
      weight.id = `frecuencia-prueba-${form}`;
      weight.setAttribute("aria-label", `Frecuencia de ${name.toLowerCase()}`);
      weight.setAttribute("aria-describedby", "ayuda-frecuencias-prueba");
      const chance = document.createElement("output");
      chance.setAttribute("for", weight.id);
      chance.setAttribute("aria-live", "off");
      frequency.append(weight, chance);
      group.append(label, frequency);
      choices.push({ form, checkbox, weight, frequency, chance });
    }
    editor.append(group);
  }

  function selectedForms() {
    return choices.filter(({ checkbox }) => checkbox.checked).map(({ form }) => form);
  }

  function quizOptions() {
    return {
      count: Number(count.value),
      pool: pool.value === "all" ? pool.value : Number(pool.value),
      level: level.value,
      forms: selectedForms(),
      formWeights: Object.fromEntries(choices.filter(({ form, weight }) => weight.valueAsNumber !== quizFormWeight(form))
        .map(({ form, weight }) => [form, weight.valueAsNumber])),
      irregularPercent: Number(percent.value),
      reviewPercent: Number(review.value),
      prioritizeWeakForms: focusWeakForms.checked,
    };
  }

  function storeOptions() {
    const selected = quizOptions();
    const snapshot = JSON.stringify(selected);
    if (snapshot !== savedOptions) {
      preferences.save(selected);
      savedOptions = snapshot;
    }
    return selected;
  }

  function selectForms(forms) {
    for (const { form, checkbox } of choices) checkbox.checked = forms.includes(form);
  }

  function restoreOptions() {
    const saved = preferences.read();
    count.value = saved.count;
    pool.value = saved.pool;
    custom.hidden = saved.level !== customQuizLevel;
    level.value = saved.level;
    percent.value = saved.irregularPercent;
    review.value = saved.reviewPercent;
    focusWeakForms.checked = saved.prioritizeWeakForms;
    selectForms(saved.forms);
    for (const { form, weight } of choices) weight.value = quizFormWeight(form, saved.formWeights);
    savedOptions = JSON.stringify(quizOptions());
  }

  function updateFormChances() {
    const total = choices.reduce((sum, { checkbox, weight }) => sum + (checkbox.checked ? weight.valueAsNumber : 0), 0);
    for (const { checkbox, weight, frequency, chance } of choices) {
      frequency.hidden = !checkbox.checked;
      if (!checkbox.checked) continue;
      chance.value = chanceFormat.format(weight.valueAsNumber / total);
      weight.setAttribute("aria-valuetext", chance.value);
    }
  }

  function updateOptions() {
    updateFormChances();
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

  function showEditor(open) {
    editor.hidden = !open;
    edit.setAttribute("aria-expanded", open);
    edit.textContent = open ? "Ocultar" : "Editar";
  }

  function showSetup() {
    closeHelp();
    setup.hidden = false;
    questionForm.hidden = true;
    result.hidden = true;
    options.disabled = false;
    restoreOptions();
    showEditor(selectedForms().length === 0);
    updateOptions();
    setupBody.scrollTop = 0;
  }

  function showQuestion() {
    closeHelp();
    const question = questions[index];
    setup.hidden = true;
    questionForm.hidden = false;
    progress.textContent = `Pregunta ${index + 1} de ${questions.length}`;
    const shownVerb = question.cue ?? question.verb;
    cue.textContent = shownVerb;
    cue.parentElement.replaceChildren(translationButton(shownVerb), cue);
    const form = etiquetasDeFormas[question.form];
    prompt.textContent = [question.cue ? "Escribe el infinitivo" : form, question.person].filter(Boolean).join(" · ");
    const { description, example } = quizFormHelp(question.form, question.verb);
    helpButton.setAttribute("aria-label", `Ayuda sobre ${form.toLowerCase()}`);
    helpTitle.textContent = form;
    helpDescription.textContent = description;
    helpExample.textContent = example;
    const canSkip = question.person === "vos" || (question.person === "vosotros" && !hasShownVosotros);
    skip.hidden = !canSkip;
    skip.textContent = skip.hidden ? "" : `Saltar y evitar «${question.person}»`;
    if (question.person === "vosotros") hasShownVosotros = true;
    skipStatus.textContent = "";
    answer.value = "";
    answer.readOnly = false;
    answer.hidden = false;
    markedAnswer.hidden = true;
    markedAnswer.textContent = "";
    feedback.textContent = "";
    check.textContent = "Comprobar";
    check.disabled = skip.disabled = false;
    questionBody.scrollTop = 0;
    focusAnswer();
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

  function recordGrade({ question, verdict, changedLetters }) {
    return practiceHistory.record(question, verdict, changedLetters);
  }

  function takePendingGrade() {
    const grade = pendingGrade;
    pendingGrade = undefined;
    return grade;
  }

  function savePendingGrade() {
    const grade = takePendingGrade();
    if (grade) recordGrade(grade).catch(console.error);
  }

  edit.addEventListener("click", () => showEditor(editor.hidden));
  function saveEditedOptions(event) {
    if (event.target === level && Object.hasOwn(quizPresets, level.value)) {
      selectForms(quizPresets[level.value]);
      custom.hidden = true;
    } else if (event.target.type === "checkbox" && editor.contains(event.target)) {
      custom.hidden = false;
      level.value = custom.value;
    }
    storeOptions();
    updateOptions();
  }
  for (const event of ["input", "change"]) options.addEventListener(event, saveEditedOptions);
  dialog.addEventListener("close", () => {
    closeHelp();
    if (!setup.hidden) storeOptions();
    savePendingGrade();
  });
  window.addEventListener("pagehide", (event) => {
    if (dialog.open && !setup.hidden) storeOptions();
    if (!event.persisted) savePendingGrade();
  });

  trigger.addEventListener("click", () => {
    ++revision;
    showSetup();
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    fitQuizToViewport();
  });
  trigger.disabled = false;

  setup.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (start.disabled) return;
    const selected = { ...storeOptions(), people: getPeople(), practice: practiceHistory.list() };
    const request = ++revision;
    start.disabled = true;
    options.disabled = true;
    status.textContent = "Preparando la prueba…";
    try {
      const round = await createQuiz(database, catalog, selected);
      if (!dialog.open || request !== revision) return;
      roundOptions = selected;
      questions = round;
      index = 0;
      points = 0;
      hasShownVosotros = false;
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

  skip.addEventListener("click", async () => {
    if (skip.hidden || skip.disabled) return;
    const request = revision;
    const { person } = questions[index];
    const revisedOptions = { ...roundOptions, people: roundOptions.people.filter((entry) => entry !== person) };
    const grade = takePendingGrade();
    const wasReadOnly = answer.readOnly;
    check.disabled = skip.disabled = answer.readOnly = true;
    skipStatus.textContent = "Buscando otra pregunta…";
    try {
      const revised = await replaceQuizQuestions(database, catalog, questions, index, revisedOptions);
      if (!dialog.open || request !== revision) return;
      questions = revised;
      roundOptions = revisedOptions;
      showQuestion();
      skipStatus.textContent = `Se omitirá «${person}» en esta prueba.`;
    } catch (error) {
      if (!dialog.open || request !== revision) return;
      pendingGrade = grade;
      answer.readOnly = wasReadOnly;
      check.disabled = skip.disabled = false;
      skipStatus.textContent = "No se pudo cambiar la pregunta. Vuelve a intentarlo.";
      skip.focus();
      console.error(error);
    }
  });

  questionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (check.disabled) return;
    const request = revision;
    if (answer.readOnly) {
      const grade = takePendingGrade();
      if (grade) {
        check.disabled = skip.disabled = true;
        try {
          await recordGrade(grade);
          if (!dialog.open || request !== revision) return;
          points += verdicts[grade.verdict].points;
        } catch (error) {
          if (!dialog.open || request !== revision) return;
          pendingGrade = grade;
          check.disabled = skip.disabled = false;
          skipStatus.textContent = "No se pudo guardar la respuesta. Vuelve a intentarlo.";
          check.focus();
          console.error(error);
          return;
        }
      }
      index += 1;
      if (index < questions.length) {
        showQuestion();
      } else {
        closeHelp();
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
      focusAnswer();
      return;
    }

    const question = questions[index];
    check.disabled = skip.disabled = answer.readOnly = true;
    try {
      const result = await checkAnswer(question, response);
      if (!dialog.open || request !== revision) return;
      const closest = result.verdict === "correct" ? null : closestCorrection(response, result);
      const grade = { question, verdict: result.verdict, changedLetters: closest?.corrections.size };
      if (!skip.hidden) pendingGrade = grade;
      else {
        await recordGrade(grade);
        if (!dialog.open || request !== revision) return;
        points += verdicts[grade.verdict].points;
      }
      showVerdict(response, result, closest);
      check.textContent = index + 1 === questions.length ? "Ver resultado" : "Siguiente";
      check.disabled = skip.disabled = false;
      check.focus();
    } catch (error) {
      if (!dialog.open || request !== revision) return;
      feedback.textContent = "No se pudo comprobar esa forma. Vuelve a intentarlo.";
      answer.readOnly = false;
      check.disabled = skip.disabled = false;
      focusAnswer();
      console.error(error);
    }
  });

  repeat.addEventListener("click", () => {
    showSetup();
    title.focus();
  });
}
