import { rankPracticeContexts } from "./practice-history.mjs";
import { etiquetasDeFormas } from "./verb-database.mjs";

const number = new Intl.NumberFormat("es");

function formatScore(score) {
  return `${number.format(score)} ${score === 1 ? "punto" : "puntos"}`;
}

function showContexts(list, contexts) {
  list.replaceChildren(...contexts.map(({ form, person, score }) => {
    const item = document.createElement("li");
    item.textContent = [etiquetasDeFormas[form] ?? form, person, formatScore(score)].filter(Boolean).join(" · ");
    return item;
  }));
}

export function setupPracticeSettings(panel, practiceHistory) {
  const status = panel.querySelector("#estado-practica");
  const ranking = panel.querySelector("#ranking-practica");
  const difficulties = panel.querySelector("#dificultades-practica");
  const reset = panel.querySelector("#reiniciar-practica");

  function render() {
    const entries = practiceHistory.list();
    const overall = rankPracticeContexts(entries);
    status.textContent = entries.length ? "Verbos ordenados por puntos de dificultad." : "Aún no tienes verbos guardados para repasar.";
    difficulties.hidden = !overall.length;
    showContexts(difficulties.querySelector("ul"), overall);
    reset.hidden = !entries.length;
    ranking.replaceChildren(...entries.map(({ verb, score, contexts }, index) => {
      const item = document.createElement("li");
      const row = document.createElement("div");
      row.className = "practice-verb-row";
      const name = document.createElement("strong");
      name.textContent = verb;
      const amount = document.createElement("span");
      amount.className = "quiz-status";
      amount.textContent = formatScore(score);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "quiet";
      remove.textContent = "Quitar";
      remove.setAttribute("aria-label", `Quitar ${verb} del historial`);
      remove.addEventListener("click", async () => {
        await practiceHistory.remove(verb);
        render();
        (ranking.querySelectorAll("button")[index] ?? (reset.hidden ? status : reset)).focus();
      });
      row.append(name, amount, remove);
      item.append(row);

      if (contexts.length) {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Tiempos y personas";
        const list = document.createElement("ul");
        list.className = "practice-contexts";
        showContexts(list, [...contexts].sort((first, second) => second.score - first.score));
        details.append(summary, list);
        item.append(details);
      }
      return item;
    }));
  }

  reset.addEventListener("click", async () => {
    if (!window.confirm("¿Borrar todo tu historial de práctica?")) return;
    await practiceHistory.clear();
    render();
    status.focus();
  });

  return render;
}
