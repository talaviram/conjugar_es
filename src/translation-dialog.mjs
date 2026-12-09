import { createVerbTranslator, suggestedTranslationLanguage, translationLanguages, TranslationLimitError } from "./verb-translation.mjs";

export function createTranslationButton(verb, openTranslation) {
  const button = document.createElement("button");
  button.className = "icon-button translate-verb";
  button.type = "button";
  button.title = `Traducir ${verb}`;
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-haspopup", "dialog");

  const icon = document.createElement("span");
  icon.className = "translate-icon";
  icon.setAttribute("aria-hidden", "true");
  for (const character of ["A", "文"]) {
    const tile = document.createElement("span");
    tile.textContent = character;
    icon.append(tile);
  }
  button.append(icon);
  button.addEventListener("click", () => openTranslation(verb, button));
  return button;
}

export function setupTranslationDialog(dialog, preferences) {
  const verbName = dialog.querySelector("#verbo-traduccion");
  const form = dialog.querySelector("#formulario-traduccion");
  const language = dialog.querySelector("#idioma-traduccion");
  const submit = dialog.querySelector("#enviar-traduccion");
  const status = dialog.querySelector("#estado-traduccion");
  const result = dialog.querySelector("#resultado-traduccion");
  const translate = createVerbTranslator();
  let selectedVerb;
  let revision = 0;

  for (const [code, label] of Object.entries(translationLanguages)) {
    language.add(new Option(label, code));
  }

  function showStatus(message) {
    result.hidden = true;
    status.textContent = message;
  }

  async function translateCurrent() {
    const request = ++revision;
    const target = language.value;
    preferences.save(target);
    submit.disabled = true;
    showStatus("Traduciendo…");

    try {
      const text = await translate(selectedVerb, target);
      if (!dialog.open || request !== revision) return;
      status.textContent = "";
      result.lang = target;
      result.textContent = text;
      result.hidden = false;
    } catch (error) {
      if (!dialog.open || request !== revision) return;
      showStatus(error instanceof TranslationLimitError
        ? "Se alcanzó el límite diario de traducción. Vuelve a intentarlo más tarde."
        : "No se pudo traducir el verbo. Vuelve a intentarlo.");
    } finally {
      if (request === revision) submit.disabled = false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    translateCurrent();
  });
  language.addEventListener("change", () => {
    if (preferences.read()) translateCurrent();
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) ++revision;
  });

  return function openTranslation(verb, trigger) {
    const saved = preferences.read();
    selectedVerb = verb;
    verbName.textContent = verb;
    language.value = saved ?? suggestedTranslationLanguage(navigator.languages);
    submit.disabled = false;
    showStatus(saved ? "" : "Elige el idioma que quieres usar para las traducciones.");
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    if (saved) translateCurrent();
  };
}
