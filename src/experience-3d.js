import * as THREE from "three";

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const color = (hex) => new THREE.Color(hex);

function meshFrom(vertices, indices, material, colors) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  if (colors) geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function surface(columns, rows, sample, material, shade) {
  const vertices = [], indices = [], colors = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const point = sample(i / columns, j / rows);
      vertices.push(...point);
      if (shade) colors.push(...shade(point, i, j).toArray());
      if (i === columns || j === rows) continue;
      const a = j * (columns + 1) + i;
      indices.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
    }
  }
  return meshFrom(vertices, indices, material, shade ? colors : null);
}

function tube(points, radius, material, resolution = 56) {
  const route = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(new THREE.TubeGeometry(route, resolution, radius, 7, false), material);
}

function polyline(points, material) {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
}

function lights(scene, intensity = 3.2, shadowExtent = 0) {
  scene.add(new THREE.HemisphereLight(0xd1e6f3, 0x555042, 2.15));
  const key = new THREE.DirectionalLight(0xffefd7, intensity);
  key.position.set(-5, 10, 5);
  if (shadowExtent) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -shadowExtent;
    key.shadow.camera.right = shadowExtent;
    key.shadow.camera.bottom = -shadowExtent;
    key.shadow.camera.top = shadowExtent;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 31;
    key.shadow.bias = -0.0001;
    key.shadow.normalBias = 0.035;
    key.shadow.intensity = 0.69;
    key.shadow.camera.updateProjectionMatrix();
  }
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9ce4ff, 1.15);
  fill.position.set(4, 5, -8);
  scene.add(fill);
}

function mount(view, camera, scene, draw, shadows = false) {
  const canvas = document.createElement("canvas");
  canvas.className = "webgl-model";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return;
  }
  view.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.55));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.93;
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
  let visible = false;
  let frame = 0;
  let width = 0;
  let height = 0;
  let contextLost = false;

  function request() {
    if (visible && !frame && !document.hidden && !contextLost) frame = requestAnimationFrame(render);
  }

  function render(time) {
    frame = 0;
    if (!visible || !width || !height || document.hidden || contextLost) return;
    const keepDrawing = draw(time / 1000, width, height);
    renderer.render(scene, camera);
    if (!view.classList.contains("has-webgl")) view.classList.add("has-webgl");
    if (keepDrawing && !motion.matches) request();
  }

  new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    request();
  }).observe(view);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  }).observe(view);
  document.addEventListener("visibilitychange", request);
  motion.addEventListener("change", request);
  canvas.addEventListener("webglcontextlost", () => {
    contextLost = true;
    view.classList.remove("has-webgl");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    if (shadows) renderer.shadowMap.needsUpdate = true;
    request();
  });
  addEventListener("scroll", request, { passive: true });
  return request;
}

function orbit(input, change, reset) {
  let pointer = null;
  input.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    pointer = event.clientX;
    input.setPointerCapture(event.pointerId);
    input.classList.add("is-dragging");
  });
  input.addEventListener("pointermove", (event) => {
    if (pointer === null) return;
    change((event.clientX - pointer) * 0.005);
    pointer = event.clientX;
  });
  function release() {
    pointer = null;
    input.classList.remove("is-dragging");
  }
  input.addEventListener("lostpointercapture", release);
  input.addEventListener("pointercancel", release);
  input.addEventListener("keydown", (event) => {
    if (event.target !== input || !["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") reset();
    else change(event.key === "ArrowRight" ? 0.16 : -0.16);
  });
}

function moveLabel(label, point, camera, width, height, dx = 0, dy = 0) {
  const projected = point.clone().project(camera);
  label.style.transform = `translate3d(${(projected.x + 1) * width / 2 + dx}px,${(1 - projected.y) * height / 2 + dy}px,0)`;
}

function reservoirGeometry() {
  const rock = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide, vertexColors: true });
  const strata = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide, vertexColors: true });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide, vertexColors: true });
  const low = color("#263f3d");
  const high = color("#697764");
  const exposed = color("#7f8576");
  const specimen = new THREE.Group();
  const archGroup = new THREE.Group();
  const left = -5.8, right = 5.8, far = -5.8, near = 4.35;
  const bed = -0.65;
  const crest = 2.70;
  const waterLevel = 2.29;

  function channel(z) {
    return z < 0 ? 0.24 * Math.sin(z * 1.8) - 0.08 * z : -0.46 * Math.sin(z * 0.96);
  }

  function ground(x, z) {
    const bank = Math.abs(x - channel(z));
    const pocket = 1.65 + 0.44 * Math.sin((z + 0.7) * 1.35) + 0.65 * smoothstep(-z, 0.8, 4);
    const slope = smoothstep(bank, pocket * 0.26, pocket + 1.04);
    const relief = 0.34 * Math.sin(x * 1.55 + z * 0.75) + 0.32 * Math.cos(z * 1.6 - x);
    const folds = 0.14 * Math.cos(x * 4.6 + z * 4.8) + 0.065 * Math.sin(x * 12.9 - z * 7)
      + 0.022 * Math.sin(x * 25.4 + z * 17.7);
    const ridge = Math.sin(x * 0.84 + z * 0.46) * 0.35;
    const base = z < -0.4 ? 0.8 : 0.24;
    return base + slope * (2.4 + relief + folds + ridge) + smoothstep(bank, 2.65, 5.15) * (0.62 + relief);
  }
  function rockShade([x, y, z]) {
    const coarse = Math.sin(x * 2.0 + z * 1.8) * Math.cos(z * 2.8 - x * 0.6);
    const fine = Math.sin(x * 43.5 + z * 14.2) * Math.sin(z * 35.1 - x * 8.0);
    const band = smoothstep(Math.sin(y * 21 + z * 0.65 + x * 0.8), 0.75, 0.97);
    return low.clone().lerp(high, clamp((y - 1.7) * 0.41 + 0.36 + coarse * 0.10, 0, 1))
      .lerp(exposed, band * 0.23).multiplyScalar(0.97 + fine * 0.11);
  }

  specimen.add(surface(142, 127, (u, v) => {
    const x = lerp(left, right, u), z = lerp(far, near, v);
    return [x, ground(x, z), z];
  }, rock, rockShade));

  for (const edge of [
    (u) => [lerp(left, right, u), far], (u) => [lerp(left, right, u), near],
    (u) => [left, lerp(far, near, u)], (u) => [right, lerp(far, near, u)],
  ]) {
    specimen.add(surface(112, 19, (u, v) => {
      const [x, z] = edge(u);
      return [x, lerp(bed, ground(x, z), v), z];
    }, strata, ([x, y, z]) => {
      const band = (Math.sin(y * 26 + (x + z) * 1.25 + Math.sin(z * 2.1 - x) * 2.4) + 1) * 0.5;
      return color("#243936").lerp(color("#586351"), band * 0.23 + smoothstep(y, bed, 3) * 0.35);
    }));
  }

  function arch(u, level, back = 0) {
    const span = 2 * u - 1;
    const half = 0.70 + 2.48 * level ** 0.65;
    const bow = 0.24 + 0.68 * level ** 0.8;
    const thickness = 0.11 + 0.39 * (1 - level) ** 2;
    return [half * span, lerp(0.12, crest, level), 0.14 - bow * (1 - span * span) + 0.24 * (1 - level) - thickness * back];
  }
  const stone = color("#b7b6a9");
  const joints = color("#747970");
  const damp = color("#7c8982");
  function castConcrete([x, y, z], col, row) {
    const runnel = smoothstep(Math.sin(x * 83 + Math.cos(y * 3.6) * 0.43), 0.42, 0.98);
    const weather = runnel * 0.32 * smoothstep(crest - y, 0.18, 1.7) + 0.08 * Math.sin(x * 19 + z);
    return stone.clone().lerp(damp, clamp(weather, 0, 0.4))
      .lerp(joints, (col % 10 === 0 ? 0.16 : 0) + (row % 5 === 0 ? 0.08 : 0))
      .multiplyScalar(0.91 + 0.055 * Math.sin(col * 1.6 + row * 6.2));
  }
  archGroup.add(surface(100, 50, (u, v) => arch(u, v), concrete, castConcrete));
  archGroup.add(surface(100, 50, (u, v) => arch(u, v, 1), concrete, castConcrete));
  archGroup.add(surface(100, 2, (u, v) => arch(u, 1, v), concrete, () => color("#e2dfc8")));
  for (let u of [0, 1]) archGroup.add(surface(2, 28, (v, h) => arch(u, h, v), concrete, castConcrete));
  const seam = new THREE.LineBasicMaterial({ color: 0x555e59, transparent: true, opacity: 0.52 });
  for (let portion = 1; portion < 18; portion++) {
    const points = Array.from({ length: 34 }, (_, j) => {
      const [x, y, z] = arch(portion / 18, j / 33);
      return vec(x, y, z + 0.01);
    });
    archGroup.add(polyline(points, seam));
  }
  for (let course = 2; course <= 7; course++) {
    const points = Array.from({ length: 61 }, (_, i) => {
      const [x, y, z] = arch(i / 60, course / 8);
      return vec(x, y, z + 0.008);
    });
    archGroup.add(polyline(points, new THREE.LineBasicMaterial({ color: 0x6d7467, transparent: true, opacity: 0.28 })));
  }
  const rail = new THREE.MeshStandardMaterial({ color: 0xd7d2b6, roughness: 0.72 });
  for (const v of [0.06, 0.94]) {
    const points = Array.from({ length: 43 }, (_, i) => {
      const [x, y, z] = arch(i / 42, 1, v);
      return vec(x, y + 0.036, z);
    });
    archGroup.add(tube(points, 0.012, rail));
  }
  const crestPost = new THREE.BoxGeometry(0.020, 0.072, 0.025);
  const posts = new THREE.InstancedMesh(crestPost, rail, 31);
  const transform = new THREE.Object3D();
  for (let i = 0; i < posts.count; i++) {
    const [x, y, z] = arch((i + 1) / (posts.count + 1), 1, 0.08);
    transform.position.set(x, y + 0.03, z);
    transform.updateMatrix();
    posts.setMatrixAt(i, transform.matrix);
  }
  archGroup.add(posts);
  const towerMaterial = new THREE.MeshStandardMaterial({ color: 0xb0b5a7, roughness: 0.76 });
  for (const pos of [0.20, 0.80]) {
    const [x, y, z] = arch(pos, 1, 0.76);
    const portal = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.19, 0.20), towerMaterial);
    portal.position.set(x, y + 0.066, z);
    archGroup.add(portal);
  }
  const crestGuide = polyline(Array.from({ length: 65 }, (_, i) => {
    const [x, y, z] = arch(i / 64, 1, 0.17);
    return vec(x, y + 0.060, z + 0.012);
  }), new THREE.LineBasicMaterial({ color: 0xf4ce8b, transparent: true, opacity: 0 }));
  archGroup.add(crestGuide);

  const water = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 waterPoint;
      void main() {
        waterPoint = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 waterPoint;
      void main() {
        vec2 p = waterPoint.xz;
        float a = sin(p.y * 29.0 + p.x * 9.0 + sin(p.x * 7.0) * 1.8 - time * 2.2);
        float b = sin(p.y * 51.0 - p.x * 16.0 + time * 1.6);
        float swell = sin(p.x * 3.4 + p.y * 4.6 - time * 0.85);
        float ripple = 0.36 + a * 0.042 + b * 0.022 + swell * 0.066;
        vec3 ink = mix(vec3(0.025, 0.14, 0.15), vec3(0.13, 0.43, 0.40), ripple);
        ink += smoothstep(0.96, 1.0, a * 0.7 + b * 0.3) * 0.055;
        gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  specimen.add(surface(92, 64, (u, v) => {
    const [startX, , startZ] = arch(u, (waterLevel - 0.12) / (crest - 0.12), 0.86);
    return [lerp(startX, channel(far) + (u - 0.5) * 7.5, v), waterLevel, lerp(startZ, far, v)];
  }, water));
  specimen.add(surface(24, 52, (u, v) => {
    const z = lerp(0.15, near, v);
    return [channel(z) + (u - 0.5) * (0.65 + 0.2 * Math.sin(z * 2.4)), 0.282, z];
  }, water));
  specimen.add(archGroup);
  return { specimen, water, crestGuide, anchor: vec(...arch(0.49, 1)) };
}

function flowModel() {
  const group = new THREE.Group();
  const teal = new THREE.MeshStandardMaterial({ color: 0x34766e, roughness: 0.47 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x96bbb8, roughness: 0.68, metalness: 0.25 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x92a084, roughness: 0.61, metalness: 0.42 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xda9a4c, roughness: 0.49, metalness: 0.36 });
  const dots = new THREE.MeshBasicMaterial({ color: 0x9fe0dc });
  const reservoir = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.58, 0.72), teal);
  reservoir.position.set(-4.98, 2.66, 0.95);
  group.add(reservoir);
  const waterline = new THREE.LineBasicMaterial({ color: 0x9ce0d0, transparent: true, opacity: 0.63 });
  group.add(polyline([vec(-5.68, 2.96, 1.31), vec(-4.28, 2.96, 1.31)], waterline));
  group.add(polyline([vec(-5.68, 2.82, 1.32), vec(-4.28, 2.82, 1.32)], waterline));
  const route = new THREE.CatmullRomCurve3([
    vec(-4.59, 2.61, 1.06), vec(-3.72, 2.24, 1.06), vec(-3.07, 1.74, 1.06),
    vec(-1.76, 1.59, 1.06), vec(-0.18, 1.33, 1.06), vec(1.28, 0.80, 1.06),
    vec(2.52, 0.62, 1.06), vec(3.33, 0.16, 1.06), vec(3.56, -0.74, 1.06), vec(4.78, -1.00, 1.06),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(route, 94, 0.103, 12, false), teal));

  const tunnelRib = new THREE.TorusGeometry(0.136, 0.018, 8, 26);
  const axis = vec(0, 0, 1);
  for (let i = 0; i < 19; i++) {
    const t = 0.065 + i * 0.0394;
    const rib = new THREE.Mesh(tunnelRib, edge);
    rib.position.copy(route.getPointAt(t));
    rib.quaternion.setFromUnitVectors(axis, route.getTangentAt(t));
    group.add(rib);
  }
  const particles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.057, 8, 6), dots, 34);
  particles.frustumCulled = false;
  group.add(particles);

  const machine = new THREE.Group();
  machine.position.set(3.35, 0.17, 1.06);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.074, 12, 56), metal);
  machine.add(frame);
  const flange = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.025, 8, 56), edge);
  flange.position.z = 0.032;
  machine.add(flange);
  const fasteners = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), metal, 14);
  const bolt = new THREE.Object3D();
  for (let i = 0; i < fasteners.count; i++) {
    const angle = i * Math.PI * 2 / fasteners.count;
    bolt.position.set(Math.cos(angle) * 0.72, Math.sin(angle) * 0.72, 0.075);
    bolt.updateMatrix();
    fasteners.setMatrixAt(i, bolt.matrix);
  }
  machine.add(fasteners);
  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.32, 48), teal);
  chamber.rotation.x = Math.PI / 2;
  chamber.position.z = -0.24;
  machine.add(chamber);
  const rotor = new THREE.Group();
  rotor.position.z = 0.10;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.31, 24), gold);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);
  const hubKey = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.029, 0.019), metal);
  hubKey.position.set(0.043, 0, 0.164);
  rotor.add(hubKey);
  const bladeProfile = new THREE.Shape();
  bladeProfile.moveTo(0.09, 0.16);
  bladeProfile.bezierCurveTo(0.15, 0.25, 0.17, 0.44, 0.03, 0.58);
  bladeProfile.bezierCurveTo(-0.07, 0.57, -0.18, 0.49, -0.13, 0.39);
  bladeProfile.bezierCurveTo(-0.10, 0.29, -0.06, 0.21, 0.09, 0.16);
  const bladeGeometry = new THREE.ExtrudeGeometry(bladeProfile, {
    depth: 0.075, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 2, curveSegments: 8,
  });
  for (let i = 0; i < 9; i++) {
    const blade = new THREE.Mesh(bladeGeometry, gold);
    blade.rotation.z = i * Math.PI * 2 / 9;
    rotor.add(blade);
  }
  machine.add(rotor);
  group.add(machine);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.83, 20), metal);
  shaft.position.set(3.35, 1.22, 1.06);
  group.add(shaft);
  const generator = new THREE.Group();
  generator.position.set(3.35, 1.98, 1.06);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.76, 48), metal);
  generator.add(core);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 48), metal);
  cap.position.y = 0.36;
  generator.add(cap);
  const winding = new THREE.TorusGeometry(0.422, 0.029, 8, 48);
  for (let i = 0; i < 7; i++) {
    const coil = new THREE.Mesh(winding, gold);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = -0.29 + i * 0.085;
    generator.add(coil);
  }
  group.add(generator);
  const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.052, 48), metal);
  casing.position.set(3.35, 1.59, 1.06);
  group.add(casing);

  const cable = new THREE.CatmullRomCurve3([
    vec(3.71, 2.07, 1.06), vec(4.05, 2.21, 1.06), vec(4.51, 2.39, 1.06),
    vec(5.12, 2.39, 1.06), vec(5.74, 2.39, 1.06),
  ]);
  const current = new THREE.MeshBasicMaterial({ color: 0xf4c982 });
  group.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 48, 0.025, 6, false), current));
  const currentPulse = new THREE.Mesh(new THREE.SphereGeometry(0.063, 12, 8), current);
  group.add(currentPulse);
  const waterPulse = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), dots);
  group.add(waterPulse);
  // The pylon marks the handoff to the grid in this schematic.
  const towerX = 5.74;
  const towerZ = 1.06;
  const mast = [];
  for (const side of [-1, 1]) {
    mast.push(vec(towerX + side * 0.32, -0.12, towerZ), vec(towerX + side * 0.08, 2.50, towerZ));
  }
  for (let i = 0; i <= 4; i++) {
    const y = 0.26 + i * 0.50;
    const half = lerp(0.30, 0.12, i / 4);
    mast.push(vec(towerX - half, y, towerZ), vec(towerX + half, y, towerZ));
    if (i < 4) mast.push(vec(towerX - half, y, towerZ), vec(towerX + half - 0.045, y + 0.50, towerZ));
  }
  mast.push(vec(towerX - 0.38, 2.38, towerZ), vec(towerX + 0.38, 2.38, towerZ));
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(mast),
    new THREE.LineBasicMaterial({ color: 0xb3c6af })));
  const locator = new THREE.Object3D();
  const transfer = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const primaryAxis = vec(1, 0, 0);
  return {
    group,
    anchors: [vec(-2.8, 1.9, 1.18), vec(3.35, -0.54, 1.09), vec(3.35, 2.45, 1.11)],
    update(time, cycle) {
      rotor.rotation.z = -time * 1.47;
      generator.rotation.y = time * 1.47;
      currentPulse.visible = cycle >= 7;
      cable.getPointAt(clamp((cycle - 7) / 3.5, 0, 1), currentPulse.position);
      waterPulse.visible = cycle < 7;
      route.getPointAt(clamp(cycle / 7, 0, 1) * 0.74, waterPulse.position);
      waterPulse.position.z += 0.16;
      for (let i = 0; i < particles.count; i++) {
        const t = (i / particles.count + time * 0.18) % 1;
        route.getPointAt(t, transfer);
        transfer.z += 0.14 + 0.036 * Math.sin(t * 31 + i);
        locator.position.copy(transfer);
        locator.quaternion.setFromUnitVectors(primaryAxis, route.getTangentAt(t, direction));
        locator.scale.set(1.35 + (i % 4) * 0.2, 0.59, 0.59);
        locator.updateMatrix();
        particles.setMatrixAt(i, locator.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;
    },
  };
}

function upgradeFigure(figure) {
  const view = figure.querySelector(".relief-view");
  const valley = figure.dataset.scene === "valley";
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 110);
  const model = valley ? valleyGeometry(ENGURI_TERRAIN) : reservoirGeometry();
  scene.add(model.specimen);
  model.specimen.traverse((object) => {
    if (!object.isMesh || !object.material.isMeshStandardMaterial) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  lights(scene, 2.65, valley ? 5.8 : 8.3);
  const marker = view.querySelector(".relief-label");
  const reservoirTag = view.querySelector(".reservoir-tag");
  const original = view.querySelector("canvas").getAttribute("aria-label");
  let yaw = 0;
  let renderedYaw = 0;
  let progress;

  const request = mount(view, camera, scene, (time, width, height) => {
    const bounds = view.getBoundingClientRect();
    const target = motion.matches ? 0.38 : clamp((innerHeight * 0.91 - bounds.top) / (innerHeight * 0.72 + bounds.height * 0.46), 0, 1);
    progress = progress == null || motion.matches ? target : lerp(progress, target, 0.12);
    const eased = smoothstep(progress, 0, 1);
    renderedYaw = motion.matches ? yaw : lerp(renderedYaw, yaw, 0.21);
    const aspect = width / height;

    if (valley) {
      const swing = lerp(-0.69, -0.20, eased) + renderedYaw;
      const distance = Math.max(10.25, 9.4 / aspect) * lerp(1.04, 0.99, eased);
      camera.position.set(Math.sin(swing) * distance, distance * lerp(0.67, 0.84, eased), Math.cos(swing) * distance);
      camera.lookAt(0, 0.52, 0);
      if (model.reservoir) model.reservoir.uniforms.progress.value = eased;
    } else {
      const swing = lerp(0.53, -0.19, eased) + renderedYaw;
      const distance = Math.max(17.7, 19.0 / aspect) * lerp(1.035, 0.88, eased);
      camera.position.set(Math.sin(swing) * distance, distance * lerp(0.45, 0.69, eased), Math.cos(swing) * distance);
      camera.lookAt(0, lerp(0.92, 1.20, eased), -0.59);
      model.water.uniforms.time.value = motion.matches ? 0 : time;
      model.crestGuide.material.opacity = motion.matches ? 0.8 : 0.85 * smoothstep(progress, 0.21, 0.63);
      view.classList.toggle("has-crest-guide", model.crestGuide.material.opacity > 0.37);
    }
    camera.updateMatrixWorld();
    if (marker) moveLabel(marker, model.anchor, camera, width, height);
    if (reservoirTag && model.reservoirAnchor) {
      moveLabel(reservoirTag, model.reservoirAnchor, camera, width, height, width > 600 ? 18 : 9, -4);
      view.classList.add("has-water-outline");
    }
    return !valley || Math.abs(progress - target) > 0.001 || Math.abs(renderedYaw - yaw) > 0.001;
  }, true);
  if (!request) return;

  const description = model.reservoir ? `${original} ცისფერი ზოლი წყალსაცავის კონტურს აჩვენებს.` : original;
  enableOrbit(view, description, () => { yaw = 0; request(); },
    (delta) => { yaw = clamp(yaw + delta, -0.66, 0.66); request(); });
}

function waterPath(view) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 100);
  const model = flowModel();
  const labels = [...view.querySelectorAll("[data-flow-label]")];
  scene.add(model.group);
  lights(scene, 2.7);
  let progress;
  let start;
  mount(view, camera, scene, (time, width, height) => {
    const box = view.getBoundingClientRect();
    const target = motion.matches ? 0.50 : clamp((innerHeight * 0.88 - box.top) / (innerHeight * 0.62 + box.height * 0.54), 0, 1);
    progress = progress == null || motion.matches ? target : lerp(progress, target, 0.10);
    const eased = smoothstep(progress, 0, 1);
    const fit = Math.max(7.9, 18.3 * height / width);
    const compact = width < 600;
    const focus = motion.matches || compact ? 0 : smoothstep(progress, 0.34, 0.87);
    const subject = lerp(-0.19, 0.87, focus);
    const sweep = compact ? 0.48 : 1.0;
    camera.position.set(subject + lerp(-sweep, sweep, eased), lerp(2.34, 2.78, eased), (fit + 0.85) * lerp(1, 0.83, focus));
    camera.lookAt(subject, lerp(1.18, 1.06, focus), 0.7);
    camera.updateMatrixWorld();
    start ??= time;
    const cycle = motion.matches ? 5 : (time - start) % 10.5;
    const stage = cycle < 3.5 ? 0 : cycle < 7 ? 1 : 2;
    model.update(motion.matches ? 0.8 : time, cycle);
    labels.forEach((label, i) => {
      label.classList.toggle("is-current", stage === i);
      if (stage !== i) return;
      const point = model.anchors[i].clone().project(camera);
      const inset = Math.min(width * .47, 108);
      const x = clamp((point.x + 1) * width / 2, inset, width - inset);
      const y = clamp((1 - point.y) * height / 2 + (i === 1 ? 9 : -48), 6, height - 54);
      label.style.transform = `translate3d(${x}px,${y}px,0) translateX(-50%)`;
    });
    return true;
  });
}

function valleyGeometry(data) {
  const { size, dam, min, max, widthKm, elevations } = data;
  const lift = (h) => (h - min) * 13.7 / (widthKm * 1000);
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const specimen = new THREE.Group();
  const dark = color("#315d55"), light = color("#79a594");
  const gridPoint = (i, j) => vec((i / (size - 1) - 0.5) * 7, lift(elevations[j * size + i]), (j / (size - 1) - 0.5) * 7);
  specimen.add(surface(size - 1, size - 1, (u, v) => gridPoint(Math.round(u * (size - 1)), Math.round(v * (size - 1))).toArray(), rock, ([x, y, z]) => {
    const slope = smoothstep(y, 0.15, 2.4);
    return dark.clone().lerp(light, slope).multiplyScalar(0.92 + 0.08 * Math.cos(x * 7 + z * 5));
  }));

  const outline = [];
  for (let i = 0; i < size - 1; i++) outline.push(gridPoint(i, 0));
  for (let i = 0; i < size - 1; i++) outline.push(gridPoint(size - 1, i));
  for (let i = size - 1; i > 0; i--) outline.push(gridPoint(i, size - 1));
  for (let i = size - 1; i >= 0; i--) outline.push(gridPoint(0, i));
  const edge = [], faces = [], shades = [];
  const edgeTop = color("#416f61"), edgeBottom = color("#23473f");
  outline.forEach((p, i) => {
    edge.push(p.x, p.y, p.z, p.x, -0.43, p.z);
    shades.push(...edgeTop.toArray(), ...edgeBottom.toArray());
    if (i + 1 === outline.length) return;
    faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  specimen.add(meshFrom(edge, faces, rock, shades));

  const traces = [];
  for (let j = 0; j < size - 1; j++) {
    for (let i = 0; i < size - 1; i++) {
      const a = gridPoint(i, j), b = gridPoint(i + 1, j);
      const c = gridPoint(i, j + 1), d = gridPoint(i + 1, j + 1);
      for (let altitude = Math.ceil(min / 300) * 300; altitude < max; altitude += 300) {
        const y = lift(altitude);
        for (const tri of [[a, c, b], [b, c, d]]) {
          const crossings = [];
          for (let k = 0; k < 3; k++) {
            const p = tri[k], q = tri[(k + 1) % 3];
            if ((p.y < y) === (q.y < y)) continue;
            const cross = p.clone().lerp(q, (y - p.y) / (q.y - p.y));
            cross.y += 0.011;
            crossings.push(cross);
          }
          if (crossings.length === 2) traces.push(...crossings);
        }
      }
    }
  }
  specimen.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(traces),
    new THREE.LineBasicMaterial({ color: 0xafcdbc, transparent: true, opacity: 0.49 })));
  const reservoirData = window.ENGURI_WATER;
  let reservoir;
  if (reservoirData) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(reservoirData.positions, 3));
    reservoir = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { progress: { value: 0 } },
      vertexShader: `
        varying vec2 onSurface;
        void main() {
          onSurface = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float progress;
        varying vec2 onSurface;
        void main() {
          float lines = sin(onSurface.y * 88.0 + onSurface.x * 21.0 + sin(onSurface.x * 9.0) * 1.3 - progress * 5.0);
          vec3 water = mix(vec3(0.032, 0.24, 0.27), vec3(0.25, 0.58, 0.53), 0.40 + lines * 0.06);
          gl_FragColor = vec4(water, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    specimen.add(new THREE.Mesh(geometry, reservoir));
  }
  const anchor = vec(dam[0] * 7, lift(dam[2]) + 0.09, dam[1] * 7);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf4ce8b }));
  marker.position.copy(anchor);
  specimen.add(marker);
  return { specimen, anchor, reservoir, reservoirAnchor: reservoirData ? vec(...reservoirData.anchor) : null };
}

function enableOrbit(view, name, reset, change) {
  view.tabIndex = 0;
  view.setAttribute("role", "group");
  view.setAttribute("aria-label", name);
  view.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight Home");
  view.title = "ხედის მოსატრიალებლად გადაათრიე ან გამოიყენე ისრები";
  orbit(view, change, reset);
}

function terrainScene() {
  const figure = document.querySelector(".station-map");
  const fallback = figure.querySelector("img");
  const list = document.querySelector(".station-key");
  const data = window.GEORGIA_RELIEF;
  if (!data) return;

  const view = document.createElement("div");
  view.className = "station-viewport";
  fallback.before(view);
  view.append(fallback);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  const positions = [], colors = [];
  const coast = color("#91ad9c"), uplands = color("#749785"), snow = color("#e2e7d8");
  for (const [x, y, z, h] of data.vertices) {
    positions.push(x, y, z);
    const base = coast.clone().lerp(uplands, smoothstep(h, 70, 2200)).lerp(snow, smoothstep(h, 1930, 4100));
    const layer = smoothstep(Math.cos(h * 0.056), 0.85, 1) * 0.12;
    colors.push(...base.multiplyScalar(1 - layer).toArray());
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  scene.add(meshFrom(positions, data.triangles.flat(), material, colors));
  const borderMaterial = new THREE.LineBasicMaterial({ color: 0x507568, transparent: true, opacity: 0.75 });
  const baseMaterial = new THREE.MeshStandardMaterial({ color: 0x547d6d, side: THREE.DoubleSide, roughness: 1.0 });
  for (const border of data.borders) {
    scene.add(polyline(border.map(([x, y, z]) => vec(x, y + 0.012, z)), borderMaterial));
    const edge = [], triangles = [];
    for (let i = 0; i < border.length; i++) {
      const [x, y, z] = border[i];
      edge.push(x, y, z, x, -0.12, z);
      if (i < border.length - 1) {
        const a = 2 * i;
        triangles.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    scene.add(meshFrom(edge, triangles, baseMaterial));
  }
  lights(scene, 2.5);

  const rows = [...list.querySelectorAll("li")];
  const stationPoints = data.stations.map(([x, y, z]) => vec(x, y + 0.13, z));
  const generation = [3428.8, 2072.0, 760.0, 660.7, 478.9, 79.4];
  const markerGroups = stationPoints.map((point, i) => {
    const radius = Math.sqrt(generation[i] / generation[0]) * 0.28;
    const marker = new THREE.Mesh(new THREE.CircleGeometry(radius, 28),
      new THREE.MeshBasicMaterial({color: i === 1 ? 0x9a452c : i === 5 ? 0x85612d : 0x245c48, side: THREE.DoubleSide, transparent: true, opacity: 0.86}));
    marker.rotation.x = -Math.PI / 2;
    marker.position.copy(point);
    scene.add(marker);
    return marker;
  });
  const pins = rows.map((row, i) => {
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "terrain-pin";
    pin.textContent = i + 1;
    pin.setAttribute("aria-label", row.querySelector("span:nth-child(2)").textContent);
    pin.setAttribute("aria-pressed", "false");
    view.append(pin);
    return pin;
  });
  let turn = 0;
  let current = 0;
  let selected = -1;
  let progress;
  const offset = [[4, -15], [8, 7], [-16, 4], [-22, 5], [2, -16], [10, 5]];
  const aim = vec(0, 0.06, 0);
  const request = mount(view, camera, scene, (_, width, height) => {
    const mix = motion.matches ? 1 : 0.18;
    current = lerp(current, turn, mix);
    const aimX = selected < 0 ? 0 : stationPoints[selected].x * 0.07;
    aim.x = lerp(aim.x, aimX, mix);
    const top = view.getBoundingClientRect().top;
    const target = motion.matches ? 0.48 : clamp((innerHeight * 0.85 - top) / (innerHeight * 0.72 + height * 0.50), 0, 1);
    progress = progress == null || motion.matches ? target : lerp(progress, target, 0.12);
    const tight = width < 550;
    const radius = Math.max(tight ? 10.45 : 9.85, 17.3 * height / width);
    const heading = lerp(-0.24, tight ? 0 : -0.08, smoothstep(progress, 0, 1)) + current;
    camera.position.set(radius * Math.sin(heading), tight ? 10.4 : 9.3, radius * Math.cos(heading));
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    pins.forEach((pin, i) => moveLabel(pin, stationPoints[i], camera, width, height, ...offset[i]));
    return Math.abs(progress - target) > 0.001 || Math.abs(current - turn) > 0.001 || Math.abs(aim.x - aimX) > 0.001;
  });
  if (!request) return;

  const controls = rows.map((row) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "station-select";
    button.setAttribute("aria-pressed", "false");
    button.append(...row.children);
    row.append(button);
    return button;
  });
  function select(index) {
    selected = selected === index ? -1 : index;
    controls.forEach((item, i) => item.setAttribute("aria-pressed", String(i === selected)));
    pins.forEach((item, i) => item.setAttribute("aria-pressed", String(i === selected)));
    markerGroups.forEach((marker, i) => marker.scale.setScalar(selected === i ? 1.25 : 1));
    request();
  }
  pins.forEach((pin, i) => pin.addEventListener("click", () => select(i)));
  controls.forEach((control, i) => control.addEventListener("click", () => select(i)));
  enableOrbit(view, "საქართველოს სამგანზომილებიანი რელიეფი", () => { turn = 0; request(); },
    (delta) => { turn = clamp(turn + delta, -0.62, 0.62); request(); });
}

function startModel(target, create) {
  if (!target) return;
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    try {
      create();
    } catch (error) {
      console.warn("The static view is available.", error);
    }
  }, { rootMargin: "220px" });
  observer.observe(target);
}

document.querySelectorAll(".relief[data-scene]").forEach((figure) => startModel(figure, () => upgradeFigure(figure)));
startModel(document.querySelector(".station-map"), terrainScene);
const flowView = document.querySelector(".flow-viewport");
startModel(flowView, () => waterPath(flowView));

const gridView = document.querySelector(".grid-viewport");
startModel(gridView, () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  const structure = new THREE.MeshStandardMaterial({ color: 0x49675f, roughness: 0.93 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x688079, roughness: 0.86 });
  const gold = new THREE.MeshBasicMaterial({ color: 0xf2c57f });
  const water = new THREE.MeshStandardMaterial({ color: 0x398882, roughness: 0.62 });
  const boxes = new THREE.BoxGeometry(1, 1, 1);
  function block(x, y, z, w, h, d, material) {
    const mesh = new THREE.Mesh(boxes, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    scene.add(mesh);
  }
  const land = new THREE.MeshStandardMaterial({ color: 0x203b33, roughness: 1 });
  block(0, -0.24, 0, 13.1, .42, 5.4, land);
  block(-5.2, -.015, 0, 1.65, .07, 5.2, water);
  block(-4.52, .48, 0, 1.33, .95, 1.7, structure);
  block(-4.52, 1, 0, 1.46, .1, 1.85, roof);
  for (let i = 0; i < 4; i++) block(-4.95 + i * .28, .52, .86, .13, .39, .035, gold);

  const heights = [1.05, 1.65, 1.26, 2.05, 1.5, 1.8, .88, 1.2, 2.36, 1.5, 1.82, 1.05];
  const windows = [];
  heights.forEach((h, i) => {
    const x = 1.65 + i % 4 * 1.35;
    const z = .18 - Math.floor(i / 4) * 1.25;
    block(x, h / 2, z, .86, h, .79, structure);
    block(x, h, z, .92, .075, .85, roof);
    for (let y = .22; y < h - .12; y += .25) {
      for (let c = 0; c < 3; c++) {
        if ((i * 3 + Math.round(y * 100) + c) % 7 > 1) {
          windows.push([x - .27 + c * .27, y, z + .399, .12, .10, .016]);
          windows.push([x + .435, y, z - .23 + c * .23, .016, .10, .10]);
        }
      }
    }
  });
  const windowMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lamps = new THREE.InstancedMesh(boxes, windowMaterial, windows.length);
  const instance = new THREE.Object3D();
  const copper = color("#f5d39a");
  const amber = color("#e4aa5f");
  windows.forEach(([x, y, z, w, h, d], i) => {
    instance.position.set(x, y, z);
    instance.scale.set(w, h, d);
    instance.updateMatrix();
    lamps.setMatrixAt(i, instance.matrix);
    lamps.setColorAt(i, i % 3 ? copper : amber);
  });
  scene.add(lamps);
  const cable = new THREE.CatmullRomCurve3([
    vec(-3.95, .96, .07), vec(-2.93, 1.51, .07), vec(-1.64, 1.61, .07),
    vec(-.33, 1.6, .07), vec(.9, 1.52, .07), vec(1.64, .56, .07),
  ]);
  const steel = new THREE.LineBasicMaterial({ color: 0xa4bdb0 });
  for (const x of [-2.93, -.33]) {
    const legs = [vec(x - .18, 0, .07), vec(x, 1.58, .07), vec(x + .18, 0, .07)];
    scene.add(polyline(legs, steel));
    scene.add(polyline([vec(x - .3, 1.47, .07), vec(x + .3, 1.47, .07)], steel));
  }
  scene.add(polyline(cable.getPoints(45), new THREE.LineBasicMaterial({ color: 0xcfa775 })));
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(.057, 10, 8), gold);
  scene.add(pulse);
  lights(scene, 2.20);
  let progress;
  mount(gridView, camera, scene, (time, width, height) => {
    const target = motion.matches ? .66 : clamp((innerHeight * .89 - gridView.getBoundingClientRect().top) / (innerHeight * .65 + height * .4), 0, 1);
    progress = progress == null || motion.matches ? target : lerp(progress, target, .13);
    const eased = smoothstep(progress, 0, 1);
    const distance = Math.max(12.4, 24.7 * height / width);
    camera.position.set(lerp(-2.4, 2.2, eased), lerp(6.8, 5.4, eased), distance);
    camera.lookAt(lerp(-.44, .49, eased), .46, -.18);
    cable.getPointAt(motion.matches ? .74 : (time * .51) % 1, pulse.position);
    windowMaterial.color.setScalar(lerp(.44, 1.16, smoothstep(progress, .18, .65)));
    return true;
  });
});
