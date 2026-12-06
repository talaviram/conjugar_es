(() => {
  const key = "conjugar.theme";
  const colors = {
    red: "#a51d35",
    yellow: "#ffc738",
    green: "#00634f",
    gray: "#515151",
    dark: "#171416",
  };
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');

  function applyTheme(value) {
    const theme = Object.hasOwn(colors, value) ? value : "gray";
    root.dataset.theme = theme;
    themeColor.content = colors[theme];
    root.style.setProperty("--swatch", colors[theme]);
  }

  try {
    applyTheme(localStorage.getItem(key));
  } catch {
    applyTheme();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const trigger = document.getElementById("abrir-temas");
    const choices = document.querySelectorAll("#paleta-temas button");

    function showSelection() {
      for (const choice of choices) {
        choice.setAttribute("aria-pressed", String(choice.dataset.theme === root.dataset.theme));
      }
    }

    for (const choice of choices) {
      choice.style.setProperty("--swatch", colors[choice.dataset.theme]);
      choice.addEventListener("click", () => {
        applyTheme(choice.dataset.theme);
        showSelection();
        trigger.focus({ preventScroll: true });
        try {
          localStorage.setItem(key, root.dataset.theme);
        } catch {
          // Keep the theme active for this page when browser storage is blocked.
        }
      });
    }
    window.addEventListener("storage", (event) => {
      if (event.key !== key && event.key !== null) return;
      applyTheme(event.newValue);
      showSelection();
    });
    showSelection();
  });
})();
