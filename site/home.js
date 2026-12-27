const guide = document.querySelector("dialog");
const content = document.getElementById("guide-content");
const books = document.querySelectorAll(".shelf details");
books.forEach((book, i) => {
  const spine = book.querySelector("summary");
  spine.dataset.number = String(i + 1).padStart(2, "0");
  spine.setAttribute("aria-haspopup", "dialog");
  spine.onclick = (event) => {
    event.preventDefault();
    const page = book.querySelector("article").cloneNode(true);
    page.querySelector("h3").id = "guide-title";
    content.replaceChildren(page);
    guide.style.setProperty("--cover", getComputedStyle(book).backgroundColor);
    guide.showModal();
  };
});
guide.querySelector("button").onclick = () => guide.close();

const press = document.querySelector(".press");
const slip = press.querySelector(".slip");
const finding = document.querySelector("#finding");
const findings = [
  finding.textContent.trim(),
  "Louisiana detected the wave just 7 milliseconds before Washington.",
  "The waves carried away energy equal to about three Suns’ worth of mass.",
];
let index = 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function advance() {
  index = (index + 1) % findings.length;
  finding.textContent = findings[index];
  document.querySelector("#serial").textContent = "0" + (index + 1) + " / 03";
}
function printNext() {
  if (press.classList.contains("busy")) return;
  gsap.killTweensOf(slip);
  if (reduced.matches) return advance();
  press.classList.add("busy");
  gsap
    .timeline({ onComplete: () => press.classList.remove("busy") })
    .to(slip, {
      y: press.offsetWidth * 0.34,
      rotation: 7,
      opacity: 0,
      duration: 0.23,
      ease: "power2.in",
    })
    .call(advance)
    .set(slip, { y: -slip.offsetHeight, rotation: 0, opacity: 1 })
    .to(slip, {
      y: -press.offsetWidth * 0.11,
      duration: 0.48,
      ease: "power2.out",
      clearProps: "transform",
    });
}
document.querySelector(".again").onclick = printNext;
press.querySelector(".print").onclick = printNext;
slip.onclick = printNext;
let startY = null;
slip.onpointerdown = (e) => {
  if (e.button !== 0 || reduced.matches || press.classList.contains("busy"))
    return;
  startY = e.clientY;
  slip.setPointerCapture(e.pointerId);
};
slip.onpointermove = (e) => {
  if (startY === null || !slip.hasPointerCapture(e.pointerId)) return;
  const pull = Math.min(
    Math.max(e.clientY - startY, 0),
    press.offsetWidth * 0.16,
  );
  gsap.set(slip, { y: pull - press.offsetWidth * 0.11, rotation: pull * 0.04 });
};
slip.onlostpointercapture = () => {
  startY = null;
  if (!press.classList.contains("busy"))
    gsap.to(slip, {
      y: -press.offsetWidth * 0.11,
      rotation: 0,
      duration: 0.22,
      clearProps: "transform",
      overwrite: true,
    });
};
slip.onpointerup = (e) => {
  if (startY !== null && e.clientY - startY > 12) printNext();
};
const media = gsap.matchMedia();
media.add("(prefers-reduced-motion: no-preference)", () => {
  const eyes = press.querySelector(".eyes");
  const layers = [
    [".glow", 0.29, 64],
    [".setting-sun", 0.15, 20],
    [".reflection", 0.15, 0],
    [".mirror", -0.044, 0],
    [".stars", -0.014, -14],
    [".peaks", -0.023, -7],
    [".valley", -0.044, -12],
  ].map(([selector, dx, dy]) => {
    const move = (axis) =>
      gsap.quickTo(selector, axis, { duration: 0.85, ease: "power3.out" });
    const x = move("x"),
      y = move("y");
    return (u, v) => {
      x(u * dx);
      y(v * dy);
    };
  });
  function resetSky() {
    layers.forEach((move) => move(0, 0));
  }
  function follow(e) {
    if (e.pointerType === "touch") return;
    const box = press.getBoundingClientRect();

    layers.forEach((move) =>
      move(e.clientX - innerWidth / 2, e.clientY / innerHeight - 0.5),
    );
    if (box.bottom < 0) return;
    const angle = Math.atan2(
      e.clientY - box.top - box.height * 0.4,
      e.clientX - box.left - box.width / 2,
    );
    gsap.to(eyes, {
      x: Math.cos(angle) * 4,
      y: Math.sin(angle) * 3,
      duration: 0.16,
      overwrite: true,
    });
  }
  window.addEventListener("pointermove", follow);
  document.documentElement.addEventListener("pointerleave", resetSky);
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    gsap.from(books, {
      y: 22,
      opacity: 0,
      duration: 0.45,
      ease: "power2.out",
      stagger: 0.07,
      clearProps: "transform,opacity",
    });
  });
  observer.observe(document.querySelector(".shelf"));
  return () => {
    observer.disconnect();

    window.removeEventListener("pointermove", follow);
    document.documentElement.removeEventListener("pointerleave", resetSky);
  };
});
