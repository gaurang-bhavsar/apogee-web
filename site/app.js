const search = document.querySelector("#guide-search");
if (search) {
  const sections = document.querySelectorAll(".doc-section:not(.doc-callout)");
  search.hidden = false;
  function filterGuides() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const section of sections) {
      for (const guide of section.querySelectorAll(".doc-card")) {
        guide.hidden = !guide.textContent
          .toLowerCase()
          .replace(/\s+/g, " ")
          .includes(query);
        if (!guide.hidden) count++;
      }
      section.hidden = !section.querySelector(".doc-card:not([hidden])");
      document.querySelector('.books a[href="#' + section.id + '"]').hidden =
        section.hidden;
    }
    document.querySelector("#no-guides").hidden = count !== 0;
  }
  search.addEventListener("input", filterGuides);
  filterGuides();
}

const flight = document.querySelector(".flight");
if (flight) {
  const scene = flight.parentElement;
  const satellite = flight.querySelector("img");
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  let spin, frame;
  function syncMotion() {
    flight.disabled = !motion.matches;
    cancelAnimationFrame(frame);
    spin?.cancel();
    flight.style.transform = "";
  }
  syncMotion();
  motion.addEventListener("change", syncMotion);
  scene.onpointermove = (event) => {
    if (flight.disabled || event.pointerType === "touch") return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const box = scene.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      flight.style.transform = `translate(${x * 16}%,${y * 16}%) rotate(${x * 14}deg)`;
    });
  };
  scene.onpointerleave = scene.onpointercancel = () => {
    cancelAnimationFrame(frame);
    flight.style.transform = "";
  };
  flight.onclick = () => {
    spin?.cancel();
    spin = satellite.animate(
      [
        { transform: "rotate(0deg)" },
        {
          transform: "rotate(-15deg) scale(.8)",
          offset: 0.18,
          easing: "cubic-bezier(.22,.75,.25,1.16)",
        },
        { transform: "rotate(360deg)" },
      ],
      1150,
    );
  };
}

// Heights encode the number of entries in each release.
const index = document.querySelector(".release-index-inner");
if (index) {
  const links = [...index.querySelectorAll("a")];
  const releases = links.map((link) => document.querySelector(link.hash));
  const counts = releases.map(
    (section) => section.querySelectorAll("li").length,
  );
  const peak = Math.max(1, ...counts);
  const chart = document.createElement("div");
  chart.className = links.length < 5 ? "history compact-history" : "history";
  const caption = document.createElement("span");
  chart.append(caption);
  document.querySelector(".page-head-side").append(chart);
  let active = 0;
  function describe(i) {
    caption.textContent = [
      links[i].textContent,
      links[i].title,
      counts[i] + " entries",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  links.forEach((link, i) => {
    const bar = document.createElement("a");
    bar.href = link.hash;
    if (links.length < 5) bar.textContent = link.textContent;
    bar.setAttribute(
      "aria-label",
      link.textContent + ", " + counts[i] + " entries",
    );
    bar.style.setProperty("--height", (counts[i] / peak) * 100 + "%");
    bar.onfocus = bar.onpointerenter = () => describe(i);
    chart.append(bar);
  });
  chart.onpointerleave = chart.onfocusout = () => describe(active);
  describe(0);
  let observer;
  function observeReleases() {
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          links[active].removeAttribute("aria-current");
          active = releases.indexOf(entry.target);
          const current = links[active];
          current.setAttribute("aria-current", "location");
          index.scrollLeft =
            current.offsetLeft -
            index.clientWidth / 2 +
            current.offsetWidth / 2;
          describe(active);
        }
      },
      {
        rootMargin: "-100px 0px -" + Math.max(0, innerHeight - 110) + "px 0px",
        threshold: 0,
      },
    );
    // Observe a thin band under the sticky index.
    releases.forEach((section) => observer.observe(section));
  }
  observeReleases();
  window.addEventListener("resize", observeReleases);
}
