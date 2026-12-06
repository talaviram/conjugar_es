function registerOffline(status) {
  const unavailable = () => {
    status.textContent = "No se pudo preparar el uso sin conexión. Vuelve a abrir la app con internet.";
  };
  status.hidden = false;
  status.textContent = "Descargando los datos para usar Conjugar sin conexión…";

  navigator.serviceWorker.register(new URL("../service-worker.js", import.meta.url)).then((registration) => {
    const worker = registration.active ?? registration.installing ?? registration.waiting;
    if (!worker) {
      unavailable();
      return;
    }

    function showState() {
      if (worker.state === "activated") status.textContent = "Conjugar está listo para usarse sin conexión.";
      if (worker.state === "redundant") unavailable();
    }
    worker.addEventListener("statechange", showState);
    showState();
  }).catch(unavailable);
}

if ("serviceWorker" in navigator) {
  registerOffline(document.getElementById("estado-sin-conexion"));
}
