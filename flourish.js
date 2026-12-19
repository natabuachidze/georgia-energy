const flourishOrigin = "https://public.flourish.studio";
const flourishEmbedOrigin = "https://flo.uri.sh";

async function loadFlourish(chart) {
  const publicUrl = `${flourishOrigin}/visualisation/${chart.dataset.flourish}/`;
  try {
    const calendarOrder = chart.hasAttribute("data-calendar-order");
    const response = await fetch(`${publicUrl}visualisation.json?ref=embed-script`, {
      method: calendarOrder ? "GET" : "HEAD",
      signal: AbortSignal.timeout(5500),
    });
    if (!response.ok) return;
    if (calendarOrder) {
      const { state } = await response.json();
      if (state?.sort_mode && state.sort_mode !== "data") return;
    }
  } catch {
    return;
  }

  const frame = document.createElement("iframe");
  const view = chart.querySelector(".chart-view");
  frame.className = "flourish-frame";
  frame.title = chart.querySelector("h3").textContent;
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.src = `${publicUrl}embed?auto=1`;

  function onResize(event) {
    if (event.source !== frame.contentWindow) return;
    if (event.origin !== flourishOrigin && event.origin !== flourishEmbedOrigin) return;
    let message;
    try {
      message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }
    if (message?.sender !== "Flourish" || message.method !== "resize") return;
    const height = parseFloat(message.height);
    if (!Number.isFinite(height) || height < 140 || height > 1400) return;

    frame.style.height = `${height}px`;
    clearTimeout(timeout);
    frame.removeAttribute("aria-hidden");
    frame.removeAttribute("tabindex");
    chart.classList.add("has-live-chart");
    view.querySelector(".offline-chart").hidden = true;
  }

  const timeout = setTimeout(() => {
    window.removeEventListener("message", onResize);
    frame.remove();
  }, 8500);
  window.addEventListener("message", onResize);
  view.append(frame);
}

const flourishCharts = document.querySelectorAll("[data-flourish]");
if ("IntersectionObserver" in window) {
  const flourishObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      flourishObserver.unobserve(entry.target);
      loadFlourish(entry.target);
    }
  }, { rootMargin: "800px" });
  flourishCharts.forEach((chart) => flourishObserver.observe(chart));
} else {
  flourishCharts.forEach(loadFlourish);
}
