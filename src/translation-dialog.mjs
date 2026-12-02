import { createVerbTranslator, suggestedTranslationLanguage, translationLanguages, translationPreferences, TranslationLimitError } from "./verb-translation.mjs";

export function setupTranslationDialog(dialog) {
  const verbName = dialog.querySelector("#verbo-traduccion");
  const form = dialog.querySelector("#formulario-traduccion");
  const language = dialog.querySelector("#idioma-traduccion");
  const submit = dialog.querySelector("#enviar-traduccion");
  const status = dialog.querySelector("#estado-traduccion");
  const result = dialog.querySelector("#resultado-traduccion");
  const preferences = translationPreferences();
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

  return function openTranslation(verb) {
    const saved = preferences.read();
    selectedVerb = verb;
    verbName.textContent = verb;
    language.value = saved ?? suggestedTranslationLanguage(navigator.languages);
    submit.disabled = false;
    showStatus(saved ? "" : "Elige el idioma que quieres usar para las traducciones.");
    dialog.showModal();
    if (saved) translateCurrent();
  };
}
