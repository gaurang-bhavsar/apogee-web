const orbit = document.querySelector(".orbit");
const planet = orbit.querySelector(".planet");

gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
  const tilt = gsap.quickTo(planet, "rotation", {
    duration: 0.65,
    ease: "power3.out",
    svgOrigin: "0 0",
  });
  const lift = gsap.quickTo(planet, "y", { duration: 0.6, ease: "power3.out" });
  let release, frame;
  let x, y;
  function update() {
    frame = 0;
    const box = orbit.getBoundingClientRect();
    if (!box.width || !box.height) return;
    tilt(((x - box.left) / box.width - 0.5) * 16);
    lift(((y - box.top) / box.height - 0.5) * 15);
  }
  function follow(event) {
    clearTimeout(release);
    x = event.clientX;
    y = event.clientY;
    frame ||= requestAnimationFrame(update);
  }
  function settle(event) {
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(release);
    release = setTimeout(
      () => {
        tilt(0);
        lift(0);
      },
      event.pointerType === "touch" ? 180 : 0,
    );
  }
  orbit.addEventListener("pointermove", follow);
  orbit.addEventListener("pointerdown", follow);
  orbit.addEventListener("pointerleave", settle);
  orbit.addEventListener("pointercancel", settle);
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(release);
    orbit.removeEventListener("pointermove", follow);
    orbit.removeEventListener("pointerdown", follow);
    orbit.removeEventListener("pointerleave", settle);
    orbit.removeEventListener("pointercancel", settle);
  };
});

const pdf = document.querySelector("#file");
pdf.addEventListener("change", () => {
  pdf.classList.toggle("has-file", pdf.files.length > 0);
});
