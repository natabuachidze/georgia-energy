const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

if ("IntersectionObserver" in window) {
  const plots = [
    { selector: ".season-results", bars: ".season-track span", axis: "scaleX", stagger: 115 },
    { selector: ".hydro-plot", bars: ".hydro-column i", axis: "scaleY", stagger: 24 },
    { selector: ".balance-plot", bars: ".balance-track i", axis: "scaleX", stagger: 18 },
  ];
  const settings = new Map();

  const chartObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      chartObserver.unobserve(entry.target);
      if (reduceMotion.matches) continue;

      const { bars, axis, stagger } = settings.get(entry.target);
      entry.target.querySelectorAll(bars).forEach((bar, index) => bar.animate(
        [{ transform: `${axis}(.15)` }, { transform: `${axis}(1)` }],
        { duration: 650, delay: index * stagger, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "backwards" },
      ));
    }
  }, { threshold: 0.42 });
  for (const plot of plots) {
    document.querySelectorAll(plot.selector).forEach((element) => {
      settings.set(element, plot);
      chartObserver.observe(element);
    });
  }

  const detailObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      detailObserver.unobserve(entry.target);
      if (reduceMotion.matches) continue;

      entry.target.animate(
        [{ opacity: 0.68, transform: "translateY(10px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 470, easing: "cubic-bezier(.18, .82, .3, 1)" },
      );
    }
  }, { threshold: 0.20 });
  document.querySelectorAll(".season-intro, .annual-overview, .trade-totals, .closing-byline")
    .forEach((element) => detailObserver.observe(element));
}

const borderMap = document.querySelector(".border-figure");
if (borderMap && "IntersectionObserver" in window) {
  let inView = false;
  let pending = false;

  function updateBorder() {
    pending = false;
    const bounds = borderMap.getBoundingClientRect();
    borderMap.dataset.direction = reduceMotion.matches || bounds.top > innerHeight * 0.40 ? "in" : "out";
  }

  function requestBorder() {
    if (inView && !pending) {
      pending = true;
      requestAnimationFrame(updateBorder);
    }
  }

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    borderMap.classList.toggle("is-in-view", inView);
    requestBorder();
  }).observe(borderMap);
  addEventListener("scroll", requestBorder, { passive: true });
  reduceMotion.addEventListener("change", requestBorder);
}
