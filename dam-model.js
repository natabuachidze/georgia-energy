// Interpretive geometry for the arch and reservoir. The labels use the
// operator's published measurements. This is a schematic, not a survey.
function createDamModel() {
  const vertices = [];
  const faces = [];
  const segments = 44;
  const courses = 15;
  const waterBands = 14;
  const crestHeight = 0.46;

  function patch(columns, rows, pointAt, inkAt, surface = "") {
    const start = vertices.length;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= columns; col++) {
        vertices.push(pointAt(col / columns, row / rows));
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const a = start + row * (columns + 1) + col;
        const b = a + columns + 1;
        faces.push({
          points: [a, a + 1, b + 1, b],
          ink: inkAt((col + 0.5) / columns, (row + 0.5) / rows, col, row),
          waterBand: surface === "water" ? row : undefined,
        });
      }
    }
  }

  function arch(u, level, back = 0) {
    const t = u * 2 - 1;
    const width = 0.2 + 0.34 * level ** 0.75;
    const lean = 0.09 * (1 - level) ** 2;
    const bow = 0.075 + 0.24 * level ** 0.9;
    const thickness = 0.027 + 0.08 * (1 - level) ** 2;
    return [t * width, 0.2 - bow * (1 - t * t) + lean - back * thickness, crestHeight * level];
  }

  const solid = (color) => () => color;
  const concrete = (u, level, col, row) => {
    const block = col % 11 === 10 ? -7 : 0;
    const light = 132 + 67 * Math.sin(u * Math.PI * 0.9 + 0.32) + 24 * level + block + row % 5;
    return `rgb(${light + 6}, ${light + 12}, ${light + 6})`;
  };

  patch(segments, courses, (u, level) => arch(u, level), concrete);
  patch(segments, courses, (u, level) => arch(u, level, 1), (u, level) => {
    const light = 111 + 37 * Math.sin(u * Math.PI) + 24 * level;
    return `rgb(${light}, ${light + 19}, ${light + 17})`;
  });
  patch(segments, 2, (u, back) => arch(u, 1, back), solid("#dedfca"));
  for (const end of [0, 1]) {
    patch(2, courses, (back, level) => arch(end, level, back), solid("#859e92"));
  }

  const waterLevel = 0.86;
  patch(segments, waterBands, (u, distance) => {
    const [x, y, z] = arch(u, waterLevel, 1);
    return [x * (1 + 0.1 * distance), y + (-0.63 - y) * distance, z - 0.009];
  }, solid("#429c95"), "water");
  for (const end of [0, 1]) {
    patch(14, 1, (distance, level) => {
      const [x, y, z] = arch(end, waterLevel, 1);
      return [x * (1 + 0.1 * distance), y + (-0.63 - y) * distance, z * level - 0.009];
    }, solid(end === 0 ? "#2d766e" : "#285f5b"));
  }
  patch(16, 1, (u, level) => [(u - 0.5) * 1.11, -0.63, (crestHeight * waterLevel - 0.009) * level], solid("#2b706a"));

  for (const side of [-1, 1]) {
    function bankPoint(u, v) {
      const y = -0.65 + v * 1.17;
      const shoulder = Math.sin(Math.PI * v) ** 2;
      const bankHeight = 0.07 + u * 0.3 + shoulder * (0.22 - u * 0.06);
      return [side * (0.48 + 0.23 * u), y, bankHeight];
    }
    patch(8, 18, bankPoint, (u, v, col, row) => {
      const light = (side < 0 ? 7 : 0) + 17 * u + 9 * Math.sin(v * Math.PI * 2) + (col + row) % 3 * 2;
      return `rgb(${48 + light}, ${78 + light}, ${69 + light})`;
    });
    function skirt(pointAt, color) {
      patch(18, 1, (t, height) => {
        const [x, y, z] = pointAt(t);
        return [x, y, -0.021 + (z + 0.021) * height];
      }, solid(color));
    }
    skirt((v) => bankPoint(1, v), side < 0 ? "#33544a" : "#284840");
    skirt((v) => bankPoint(0, v), "#38594f");
    skirt((u) => bankPoint(u, 1), "#315348");
    skirt((u) => bankPoint(u, 0), "#2e5046");
  }

  patch(18, 14, (u, v) => [(u - 0.5) * 1.43, -0.65 + v * 1.18, -0.02], (u) =>
    u > 0.42 && u < 0.58 ? "#347e76" : "#3e6156");
  patch(18, 1, (u, v) => [(u - 0.5) * 1.43, 0.53, -0.02 - v * 0.07], solid("#325047"));
  patch(18, 1, (u, v) => [(u - 0.5) * 1.43, -0.65, -0.02 - v * 0.07], solid("#294841"));
  for (const side of [-1, 1]) {
    patch(14, 1, (u, v) => [side * 0.715, -0.65 + u * 1.18, -0.02 - v * 0.07], solid("#294841"));
  }

  const crest = Array.from({ length: segments + 1 }, (_, i) => arch(i / segments, 1, 0.45));
  return { vertices, faces, crest, waterBands };
}
