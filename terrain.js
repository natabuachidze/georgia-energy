function createValleyModel(terrain) {
  const { size, widthKm, dam, min, elevations } = terrain;
  const heightOf = (meters) => (meters - min) * 2.05 / (widthKm * 1000);
  const vertices = elevations.map((meters, i) => [
    (i % size) / (size - 1) - 0.5,
    Math.floor(i / size) / (size - 1) - 0.5,
    heightOf(meters),
  ]);
  const floorVertices = new Map();
  const faces = [];
  const contourInterval = 300;

  function contoursFor(points) {
    const levels = points.map((index) => elevations[index]);
    const lowest = Math.min(...levels);
    const highest = Math.max(...levels);
    const segments = [];

    for (let level = Math.ceil(lowest / contourInterval) * contourInterval; level < highest; level += contourInterval) {
      for (const triangle of [[points[0], points[1], points[2]], [points[0], points[2], points[3]]]) {
        const crossings = [];
        for (let i = 0; i < 3; i++) {
          const from = triangle[i];
          const to = triangle[(i + 1) % 3];
          const lower = elevations[from];
          const upper = elevations[to];
          if ((lower < level) === (upper < level)) continue;
          crossings.push([from, to, (level - lower) / (upper - lower)]);
        }
        if (crossings.length === 2) segments.push(crossings);
      }
    }
    return segments;
  }

  function floorPoint(index) {
    if (!floorVertices.has(index)) {
      const [x, y] = vertices[index];
      floorVertices.set(index, vertices.length);
      vertices.push([x, y, -0.083]);
    }
    return floorVertices.get(index);
  }

  function edge(a, b, ink) {
    faces.push({ points: [a, b, floorPoint(b), floorPoint(a)], ink });
  }

  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const a = y * size + x;
      const b = a + 1;
      const c = a + size;
      const d = c + 1;
      const run = size - 1;
      const riseX = (vertices[b][2] + vertices[d][2] - vertices[a][2] - vertices[c][2]) * run * 0.5;
      const riseY = (vertices[c][2] + vertices[d][2] - vertices[a][2] - vertices[b][2]) * run * 0.5;
      const light = (0.36 * riseX + 0.47 * riseY + 0.82) / Math.hypot(riseX, riseY, 1);
      const points = [a, b, d, c];
      const altitude = (elevations[a] + elevations[b] + elevations[c] + elevations[d]) / 320;
      const lit = (base, factor) => Math.round(base + factor * light + altitude * 2);
      const ink = `rgb(${lit(33, 75)}, ${lit(79, 84)}, ${lit(77, 77)})`;
      faces.push({ points, ink, contours: contoursFor(points) });

      if (x === 0) edge(c, a, "#305d57");
      if (y === 0) edge(a, b, "#254d4a");
      if (x === size - 2) edge(b, d, "#1d4442");
      if (y === size - 2) edge(d, c, "#39706a");
    }
  }
  return { vertices, faces, marker: [dam[0], dam[1], heightOf(dam[2]) + 0.014] };
}

function createScrollScene(figure, model) {
  const view = figure.querySelector(".relief-view");
  const canvas = view.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const label = model.marker ? view.querySelector(".relief-label") : null;
  const isDam = figure.dataset.scene === "dam";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const pointLabel = "#f4ce8b";
  let width = 0;
  let height = 0;
  let previousProgress;

  function draw(progress, showFullCrest) {
    const angle = isDam ? -0.87 + progress * 0.85 : -0.94 + progress * 0.81;
    const pitch = isDam ? 0.66 + progress * 0.27 : 0.58 + progress * 0.15;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const rotate = ([x, y, z]) => {
      const depth = x * sin + y * cos;
      return [x * cos - y * sin, depth * sinPitch - z * cosPitch, depth * cosPitch + z * sinPitch];
    };

    const rotated = model.vertices.map(rotate);
    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (const [x, y] of rotated) {
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    const scale = Math.min(width * 0.95 / (right - left), height * 0.92 / (bottom - top));
    const centerX = (width - (left + right) * scale) * 0.5;
    const centerY = (height - (top + bottom) * scale) * 0.5;
    const project = ([x, y, z]) => [centerX + x * scale, centerY + y * scale, z];
    const projected = rotated.map(project);

    model.faces.forEach((face) => {
      face.depth = face.points.reduce((depth, index) => depth + projected[index][2], 0);
    });
    model.faces.sort((a, b) => a.depth - b.depth);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";
    ctx.lineWidth = 0.55;
    const waterLight = Array.from({ length: model.waterBands ?? 0 }, (_, row) => {
      const sheen = ((1 + Math.sin(row * 1.52 - progress * 9)) * 0.5) ** 4;
      return `rgb(${Math.round(58 + 21 * sheen)}, ${Math.round(146 + 25 * sheen)}, ${Math.round(138 + 23 * sheen)})`;
    });
    for (const { points, ink, contours, waterBand } of model.faces) {
      ctx.beginPath();
      const a = projected[points[0]];
      const b = projected[points[1]];
      const c = projected[points[2]];
      const d = projected[points[3]];
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.closePath();
      const color = waterLight[waterBand] ?? ink;
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.fill();
      ctx.stroke();

      if (contours?.length) {
        ctx.beginPath();
        for (const [start, end] of contours) {
          const [aIndex, bIndex, from] = start;
          const [cIndex, dIndex, to] = end;
          const a = projected[aIndex];
          const b = projected[bIndex];
          const c = projected[cIndex];
          const d = projected[dIndex];
          ctx.moveTo(a[0] + (b[0] - a[0]) * from, a[1] + (b[1] - a[1]) * from);
          ctx.lineTo(c[0] + (d[0] - c[0]) * to, c[1] + (d[1] - c[1]) * to);
        }
        ctx.strokeStyle = "rgba(205, 234, 218, .48)";
        ctx.stroke();
      }
    }

    ctx.strokeStyle = pointLabel;
    if (model.crest) {
      const crest = model.crest.map((point) => project(rotate(point)));
      const length = (showFullCrest ? 1 : clamp((progress - 0.12) / 0.38)) * (crest.length - 1);
      const whole = Math.floor(length);
      const last = crest[whole];
      ctx.beginPath();
      ctx.moveTo(crest[0][0], crest[0][1]);
      for (let i = 1; i <= whole; i++) ctx.lineTo(crest[i][0], crest[i][1]);
      if (crest[whole + 1]) {
        const next = crest[whole + 1];
        ctx.lineTo(last[0] + (next[0] - last[0]) * (length - whole),
          last[1] + (next[1] - last[1]) * (length - whole));
      }
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    if (label) {
      const [x, y] = project(rotate(model.marker));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 23);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, 2 * Math.PI);
      ctx.fillStyle = pointLabel;
      ctx.fill();
      label.style.transform = `translate3d(${x}px, ${y - 26}px, 0) translate(-50%, -100%)`;
    }
  }

  function render(force = false) {
    if (!width || !height || view.classList.contains("has-webgl")) return;
    const rect = view.getBoundingClientRect();
    if (!force && (rect.bottom < 0 || rect.top > innerHeight)) return;
    const progress = reducedMotion.matches
      ? 0.56
      : clamp((innerHeight - rect.top) / (innerHeight + rect.height));
    if (!force && progress === previousProgress) return;
    previousProgress = progress;
    draw(progress, reducedMotion.matches);
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    width = view.clientWidth;
    height = view.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    render(true);
  }

  figure.hidden = false;
  figure.classList.add("is-rendered");
  canvas.hidden = false;
  if (label) label.hidden = false;
  const fallback = view.querySelector(".relief-fallback");
  if (fallback) fallback.hidden = true;

  resize();
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(view);
  else window.addEventListener("resize", resize);
  reducedMotion.addEventListener("change", () => render(true));
  return render;
}

if (typeof ENGURI_TERRAIN !== "undefined" && typeof createDamModel === "function") {
  const scenes = [
    createScrollScene(document.querySelector('[data-scene="valley"]'), createValleyModel(ENGURI_TERRAIN)),
    createScrollScene(document.querySelector('[data-scene="dam"]'), createDamModel()),
  ].filter(Boolean);
  let pending = false;
  if (scenes.length) {
    window.addEventListener("scroll", () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        for (const render of scenes) render();
      });
    }, { passive: true });
  }
}
