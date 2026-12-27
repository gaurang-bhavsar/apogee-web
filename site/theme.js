// Run in the head so the first paint uses the saved palette.
(() => {
  const key = "apogee.theme";
  const preference = matchMedia("(prefers-color-scheme: dark)");
  let choice;
  try {
    choice = localStorage.getItem(key);
  } catch {
    // The switch still works with browser storage disabled.
  }
  const root = document.documentElement;
  function apply() {
    root.dataset.theme = choice || (preference.matches ? "dark" : "light");
    const toggle = document.querySelector(".theme-toggle");
    if (toggle)
      toggle.setAttribute(
        "aria-pressed",
        String(root.dataset.theme === "dark"),
      );
  }
  apply();
  preference.addEventListener("change", apply);
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      choice = event.newValue;
      apply();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector(".theme-toggle");
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="moon" d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/><g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g></svg>';
    toggle.hidden = false;
    apply();
    toggle.onclick = () => {
      choice = root.dataset.theme === "dark" ? "light" : "dark";
      apply();
      try {
        localStorage.setItem(key, choice);
      } catch {
        /* Session only. */
      }
    };
  });
})();
