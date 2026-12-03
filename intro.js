// 3D intro: the magazine stands on a marble pedestal under spotlights and turns slowly.
// Clicking zooms the camera in until the 3D cover lines up with the real (flippable) cover, then fades over.
// window.returnToStage() does the opposite: fade the room back in around the cover and pull the camera out.
(() => {
  const intro = document.getElementById("intro");
  const canvas = document.getElementById("introCanvas");
  let running = true;
  let mode = "loading"; // loading | idle | zoom | inside | return

  function finish(fast) {
    if (mode === "inside") return;
    mode = "inside";
    intro.classList.add("fade");
    document.body.classList.remove("intro");
    setTimeout(() => {
      if (mode !== "inside") return;
      running = false; // pause rendering while the visitor reads
      dispatchEvent(new Event("intro-done"));
    }, fast ? 450 : 950);
  }
  document.getElementById("introSkip").addEventListener("click", (e) => { e.stopPropagation(); finish(true); });

  const T = window.THREE;
  const gl = T && (() => { try { return !!document.createElement("canvas").getContext("webgl"); } catch (e) { return false; } })();
  if (!gl) { intro.remove(); finish(true); return; }

  // ---------- Renderer, scene, camera ----------
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const ROOM = 0x0b0b0c;
  const scene = new T.Scene();
  scene.background = new T.Color(ROOM);
  scene.fog = new T.Fog(ROOM, 11, 26);
  const camera = new T.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100);

  // Book size matches the flip book's page ratio (720 x 810)
  const BW = 1.6, BH = 1.8, BD = 0.11, TOP = 1.74, TILT = -0.11;

  // ---------- Helpers ----------
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const canvasOf = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); return c; };
  const texOf = (c, srgb = true) => {
    const t = new T.CanvasTexture(c);
    if (srgb) t.encoding = T.sRGBEncoding;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const makeTex = (w, h, draw) => texOf(canvasOf(w, h, draw));

  // Value noise for marble and concrete
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  const fbm = (x, y) => { let v = 0, a = 0.5; for (let i = 0; i < 5; i++) { v += a * noise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return v; };
  // Wraps seamlessly left-to-right (the texture goes all the way round the pedestal)
  const fbmWrap = (x, y, W) => { const k = x / W; return fbm(x, y) * (1 - k) + fbm(x - W, y) * k; };

  function drawMarble(ctx, W, H) {
    const img = ctx.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = fbmWrap(x / 47, y / 47, W / 47);
        const t = Math.abs(Math.sin((x / W) * Math.PI * 2 * 2 + y / 60 + n * 7.5));
        // Thin grey veins + wide soft clouding, never darker than light grey
        const vein = Math.pow(1 - t, 22) * 0.3 + Math.pow(1 - t, 5) * 0.08;
        const cloud = (fbmWrap(x / 27, y / 27, W / 27) - 0.5) * 0.09;
        const v = Math.min(1, Math.max(0.68, 0.97 - vein - cloud));
        const i = (y * W + x) * 4;
        d[i] = 240 * v; d[i + 1] = 237 * v; d[i + 2] = 231 * v; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  function drawConcrete(ctx, W, H) {
    ctx.fillStyle = "#8a8682"; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) { // soft blotches, drawn wrapped so the tile repeats cleanly
      const x = Math.random() * W, y = Math.random() * H, r = 4 + Math.random() * 40;
      const l = 110 + Math.random() * 50;
      ctx.fillStyle = `rgba(${l},${l - 3},${l - 6},${0.04 + Math.random() * 0.05})`;
      for (const [dx, dy] of [[0, 0], [W, 0], [-W, 0], [0, H], [0, -H]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill(); }
    }
    for (let i = 0; i < 9000; i++) { // fine grit
      const l = Math.random() < 0.5 ? 60 : 190;
      ctx.fillStyle = `rgba(${l},${l},${l},${Math.random() * 0.18})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1);
    }
  }
  function drawSoftShadow(ctx, W, H, strength) {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.55, `rgba(0,0,0,${strength * 0.6})`); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  const coverFit = (ctx, img, W, H, px = 0.5, py = 0.5) => {
    const s = Math.max(W / img.width, H / img.height);
    const w = img.width * s, h = img.height * s;
    ctx.drawImage(img, (W - w) * px, (H - h) * py, w, h);
  };
  const barcode = (ctx, x, y, w, h, label, fs) => {
    ctx.fillStyle = "#fff"; ctx.fillRect(x, y, w, h);
    const pattern = [2, 1, 1, 3, 3, 1, 1, 3, 1, 2, 3, 1];
    let bx = x + w * 0.07, on = true, i = 0;
    const unit = w / 120;
    while (bx < x + w * 0.93) {
      const bw = pattern[i++ % pattern.length] * unit;
      if (on) { ctx.fillStyle = "#000"; ctx.fillRect(bx, y + h * 0.12, bw, h * 0.6); }
      bx += bw; on = !on;
    }
    ctx.fillStyle = "#000"; ctx.font = `500 ${fs}px Inter`; ctx.textAlign = "center";
    ctx.fillText(label, x + w / 2, y + h * 0.92);
  };

  // Same layout as the HTML cover (percentages of the page)
  function drawCover(ctx, W, H, img) {
    coverFit(ctx, img, W, H, 0.5, 0.3);
    let g = ctx.createLinearGradient(0, 0, 0, H * 0.3);
    g.addColorStop(0, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.3);
    g = ctx.createLinearGradient(0, H, 0, H * 0.62);
    g.addColorStop(0, "rgba(0,0,0,.65)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.62, W, H * 0.38);

    const cq = H / 100, cw = W / 100;
    ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic";
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${0.25 * 1.55 * cq}px`;
    ctx.font = `600 ${1.55 * cq}px Inter`;
    ctx.textAlign = "left"; ctx.fillText("PORTFOLIO", 5 * cw, 3.2 * cq + 1.55 * cq);
    ctx.textAlign = "right"; ctx.fillText("NR 01 · 2026", W - 5 * cw, 3.2 * cq + 1.55 * cq);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";

    ctx.textAlign = "center"; ctx.font = `${31 * cw}px Anton`;
    ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 2 * cq; ctx.shadowOffsetY = 0.4 * cq;
    ctx.fillText("SVÄRD", W / 2, 31.5 * cq);
    ctx.shadowColor = "transparent";

    ctx.textAlign = "left";
    let y = 44 * cq;
    for (const [big, small] of [["Från idé", "till färdigt innehåll"], ["Foto & film", "Content för sociala medier"]]) {
      ctx.font = `${5.6 * cq}px Anton`; y += 5.6 * cq * 0.85; ctx.fillText(big, 5 * cw, y);
      ctx.font = `italic ${2.5 * cq}px "Instrument Serif"`; y += 2.5 * cq * 1.1; ctx.fillText(small, 5 * cw, y);
      y += 3.2 * cq;
    }
    ctx.font = `${6.5 * cq}px Anton`; ctx.fillText("Tilda Svärd", 5 * cw, H - 3.5 * cq - 3.2 * cq);
    ctx.font = `italic ${2.6 * cq}px "Instrument Serif"`; ctx.fillText("Kommunikation, content & foto", 5 * cw, H - 3.5 * cq - 0.4 * cq);
    barcode(ctx, W - 5 * cw - 20.8 * cq, H - 3.5 * cq - 8.4 * cq, 20.8 * cq, 8.4 * cq, "tilda.svard@gmail.com", 1.1 * cq);
  }

  function drawBack(ctx, W, H, img) {
    ctx.fillStyle = "#111"; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.55; coverFit(ctx, img, W, H, 0.38, 0.5); ctx.globalAlpha = 1;
    const cq = H / 100, cw = W / 100;
    ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.font = `${13 * cq}px Anton`;
    ctx.fillText("LÅT OSS", 7 * cw, 64 * cq); ctx.fillText("HÖRAS", 7 * cw, 76 * cq);
    ctx.font = `italic ${3.4 * cq}px "Instrument Serif"`;
    ctx.fillText("tilda.svard@gmail.com", 7 * cw, 83 * cq);
    ctx.fillText("@svard.foto", 7 * cw, 88 * cq);
  }

  function drawSpine(ctx, W, H) {
    ctx.fillStyle = "#121212"; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#ece8e1"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `${W * 0.5}px Anton`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${W * 0.08}px`;
    ctx.fillText("TILDA SVÄRD  ·  PORTFOLIO  ·  NR 01", 0, 0);
    ctx.restore();
  }

  function drawEdge(ctx, W, H, vertical) {
    ctx.fillStyle = "#f3f0e8"; ctx.fillRect(0, 0, W, H);
    const n = vertical ? W : H;
    for (let i = 0; i < n; i += 3) {
      ctx.fillStyle = `rgba(120,110,95,${0.12 + Math.random() * 0.16})`;
      if (vertical) ctx.fillRect(i, 0, 1, H); else ctx.fillRect(0, i, W, 1);
    }
  }

  // Soft reflections: a dark studio with a few softboxes, used as the environment light
  function studioEnvironment() {
    const env = new T.Scene();
    env.add(new T.Mesh(new T.BoxGeometry(40, 40, 40), new T.MeshBasicMaterial({ color: 0x0c0c0c, side: T.BackSide })));
    const panel = (w, h, pos, color) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
      m.position.set(...pos); m.lookAt(0, 2, 0); env.add(m);
    };
    panel(8, 3, [0, 14, 5], 0xffffff);
    panel(3, 7, [-12, 7, -3], 0xffd7ad);
    panel(3, 7, [12, 7, -2], 0xc4d6ff);
    panel(10, 1.2, [0, 4, 16], 0x777777);
    const pmrem = new T.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(env, 0.04).texture;
    pmrem.dispose();
    return tex;
  }

  // ---------- Build the room ----------
  function build(coverImg, backImg) {
    scene.environment = studioEnvironment();

    const edgeV = makeTex(128, 32, (c, w, h) => drawEdge(c, w, h, true));
    const edgeH = makeTex(32, 128, (c, w, h) => drawEdge(c, w, h, false));
    const front = makeTex(1024, 1152, (c, w, h) => drawCover(c, w, h, coverImg));
    const back = makeTex(1024, 1152, (c, w, h) => drawBack(c, w, h, backImg));
    const spine = makeTex(64, 1152, drawSpine);

    const mat = (map, rough, env) => new T.MeshStandardMaterial({ map, roughness: rough, metalness: 0, envMapIntensity: env });
    // Box faces: +x (fore edge), -x (spine), +y (top), -y (bottom), +z (front), -z (back)
    const bookMesh = new T.Mesh(new T.BoxGeometry(BW, BH, BD),
      [mat(edgeV, 0.9, 0.1), mat(spine, 0.5, 0.3), mat(edgeH, 0.9, 0.1), mat(edgeH, 0.9, 0.1), mat(front, 0.42, 0.25), mat(back, 0.45, 0.25)]);
    bookMesh.position.y = BH / 2;
    bookMesh.castShadow = true;

    const tilt = new T.Group(); // leans the book back a little
    tilt.position.y = TOP;
    tilt.rotation.x = TILT;
    tilt.add(bookMesh);

    // Small brushed-metal stand under and behind the book
    const standMat = new T.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.35, metalness: 0.85, envMapIntensity: 1 });
    const plate = new T.Mesh(new T.BoxGeometry(1.0, 0.025, 0.42), standMat);
    plate.position.set(0, TOP + 0.0125, -0.02); plate.castShadow = true; plate.receiveShadow = true;
    const rod = new T.Mesh(new T.BoxGeometry(0.05, 1.0, 0.035), standMat);
    rod.position.set(0, TOP + 0.48, -0.17); rod.rotation.x = -0.25; rod.castShadow = true;
    const standShadow = new T.Mesh(new T.PlaneGeometry(1.5, 0.8),
      new T.MeshBasicMaterial({ map: texOf(canvasOf(128, 128, (c, w, h) => drawSoftShadow(c, w, h, 0.5))), transparent: true, depthWrite: false }));
    standShadow.rotation.x = -Math.PI / 2; standShadow.position.set(0, TOP + 0.002, -0.02);

    const turn = new T.Group(); // turntable: shows the book from the side and the front
    turn.add(tilt, plate, rod, standShadow);
    scene.add(turn);

    // Pedestal: one turned profile (base step, moulding, slightly tapered shaft, capital) in polished marble
    const profile = [
      [0, 0], [1.2, 0], [1.2, 0.1], [1.16, 0.13], [1.16, 0.17], [1.08, 0.2], [1.0, 0.24], [0.97, 0.29],
      [0.9, 0.33], [0.84, 0.36], [0.82, 0.42], [0.8, 1.0], [0.78, 1.44], [0.82, 1.47], [0.9, 1.5],
      [0.98, 1.53], [1.04, 1.57], [1.09, 1.6], [1.14, 1.63], [1.14, 1.73], [1.12, TOP], [0, TOP],
    ].map(([r, y]) => new T.Vector2(r, y));
    const marbleTex = texOf(canvasOf(512, 256, drawMarble));
    marbleTex.wrapS = T.RepeatWrapping;
    const marble = new T.MeshPhysicalMaterial({
      map: marbleTex, roughness: 0.3, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.2, envMapIntensity: 0.8,
    });
    const pedestal = new T.Mesh(new T.LatheGeometry(profile, 128), marble);
    pedestal.castShadow = true; pedestal.receiveShadow = true;
    scene.add(pedestal);

    // Concrete floor + a soft contact shadow where the pedestal stands
    const concrete = texOf(canvasOf(512, 512, drawConcrete));
    concrete.wrapS = concrete.wrapT = T.RepeatWrapping;
    concrete.repeat.set(14, 14);
    const floor = new T.Mesh(new T.PlaneGeometry(80, 80),
      new T.MeshStandardMaterial({ color: 0x5c5955, map: concrete, roughness: 0.62, metalness: 0, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    scene.add(floor);
    const contact = new T.Mesh(new T.PlaneGeometry(4.4, 4.4),
      new T.MeshBasicMaterial({ map: texOf(canvasOf(256, 256, (c, w, h) => drawSoftShadow(c, w, h, 0.75))), transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2; contact.position.y = 0.003;
    scene.add(contact);

    // Lights
    const hemi = new T.HemisphereLight(0x50505c, 0x0a0a0a, 0.3);
    scene.add(hemi);
    const target = new T.Object3D(); target.position.set(0, TOP + BH * 0.5, 0); scene.add(target);
    const beams = [];
    const spot = (color, intensity, pos, angle, beamStrength, shadow) => {
      const l = new T.SpotLight(color, intensity, 30, angle, 0.55, 1);
      l.position.set(...pos); l.target = target;
      if (shadow) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0003; l.shadow.radius = 5; }
      scene.add(l);
      beams.push(beam(l, color, angle, beamStrength));
      return l;
    };
    spot(0xfff1dc, 3.0, [0.4, 7.6, 3.2], 0.34, 0.2, true);
    spot(0xffd2a8, 1.6, [-4.6, 6.6, -1.6], 0.27, 0.13, false);
    spot(0xbfd2ff, 1.3, [4.6, 6.6, -1.2], 0.27, 0.12, false);
    const fill = new T.SpotLight(0xffeedd, 0.35, 30, 0.5, 1, 1); // low front fill, no visible beam
    fill.position.set(0, 1.2, 7); fill.target = target;
    scene.add(fill);

    // Dust floating in the light
    const N = 260, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 3.6;
      pos[i * 3 + 1] = 1.9 + Math.random() * 5.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 3 + 0.8;
    }
    const dustGeo = new T.BufferGeometry();
    dustGeo.setAttribute("position", new T.BufferAttribute(pos, 3));
    const dust = new T.Points(dustGeo, new T.PointsMaterial({
      color: 0xfff4e0, size: 0.022, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending,
    }));
    scene.add(dust);

    return { turn, tilt, hemi, beams, dust, dustPos: pos };
  }

  // A soft visible light cone from a lamp down to the book
  function beam(light, color, angle, strength) {
    const from = light.position.clone(), to = light.target.position.clone();
    const len = from.distanceTo(to) * 1.25;
    const radius = Math.tan(angle) * len;
    const geo = new T.ConeGeometry(radius, len, 64, 1, true);
    const mat = new T.ShaderMaterial({
      uniforms: { uColor: { value: new T.Color(color) }, uLen: { value: len }, uStrength: { value: strength } },
      vertexShader: `
        uniform float uLen; varying float vT; varying vec3 vN; varying vec3 vV;
        void main() {
          vT = position.y / uLen + 0.5;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uStrength; varying float vT; varying vec3 vN; varying vec3 vV;
        void main() {
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
          float a = pow(vT, 1.7) * edge * uStrength;
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    });
    mat.userData.base = strength;
    const cone = new T.Mesh(geo, mat);
    const dir = from.clone().sub(to).normalize();
    cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    cone.position.copy(from).addScaledVector(dir, -len / 2);
    scene.add(cone);
    const lamp = new T.Mesh(new T.CylinderGeometry(0.16, 0.22, 0.4, 32),
      new T.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.7 }));
    lamp.position.copy(from).addScaledVector(dir, 0.12);
    lamp.quaternion.copy(cone.quaternion);
    scene.add(lamp);
    return mat;
  }

  // ---------- Camera ----------
  const mouse = { x: 0, y: 0 };
  addEventListener("pointermove", (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  });
  const look = new T.Vector3(0, 2.05, 0);
  const idleCam = () => {
    // Keep the pedestal (about 3 m wide) in view on narrow screens
    const tanHalf = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(8.6, 1.75 / (tanHalf * camera.aspect));
    return new T.Vector3(mouse.x * 0.6, 2.9 - mouse.y * 0.3, dist);
  };
  const idleRot = (t) => Math.sin(t * 0.38) * 0.8 + mouse.x * 0.15;

  // Camera position where the 3D cover covers exactly the same pixels as the real cover
  function matchedCamera() {
    const r = window.coverRect ? window.coverRect() : null;
    const vw = innerWidth, vh = innerHeight;
    const tanHalf = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const coverH = r && r.height > 10 ? r.height : vh * 0.7;
    const cx = r ? r.left + r.width / 2 : vw / 2;
    const cy = r ? r.top + r.height / 2 : vh / 2;
    const d = (BH * vh) / (2 * coverH * tanHalf);
    const perPx = (2 * d * tanHalf) / vh;
    const camX = -(cx - vw / 2) * perPx;
    const camY = TOP + BH / 2 + (cy - vh / 2) * perPx;
    return { pos: new T.Vector3(camX, camY, BD / 2 + d), look: new T.Vector3(camX, camY, 0) };
  }

  let world = null;
  let anim = null;
  const curLook = look.clone();
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const setBeams = (k) => world.beams.forEach((m) => { m.uniforms.uStrength.value = m.userData.base * k; });

  function startZoom() {
    if (!world || mode !== "idle") return;
    mode = "zoom";
    intro.classList.add("zooming");
    const m = matchedCamera();
    anim = {
      t0: performance.now(), dur: 2100,
      fromPos: camera.position.clone(), toPos: m.pos,
      fromLook: curLook.clone(), toLook: m.look,
      fromRot: world.turn.rotation.y,
    };
  }

  // Called from the "Tillbaka till piedestalen" button next to the closed cover
  window.returnToStage = () => {
    if (!world || mode !== "inside") return;
    const m = matchedCamera();
    camera.position.copy(m.pos);
    curLook.copy(m.look);
    camera.lookAt(curLook);
    world.turn.rotation.y = 0;
    world.tilt.rotation.x = 0;
    world.hemi.intensity = 1.2;
    setBeams(0);
    mode = "return";
    anim = { t0: performance.now() + 700, dur: 2400, fromPos: m.pos.clone(), fromLook: m.look.clone() };
    intro.classList.remove("zooming");
    intro.classList.add("returning");
    document.body.classList.add("intro");
    intro.classList.remove("fade"); // the room fades in around the cover
    if (!running) { running = true; frame(); }
  };

  let down = null;
  intro.addEventListener("pointerdown", (e) => {
    down = e.target.closest(".intro-skip") ? null : { x: e.clientX, y: e.clientY };
  });
  intro.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) startZoom();
    down = null;
  });
  addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") startZoom(); });

  addEventListener("resize", () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  });

  const clock = new T.Clock();
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const t = clock.getElapsedTime();
    if (mode === "idle") {
      world.turn.rotation.y = idleRot(t);
      camera.position.lerp(idleCam(), 0.04);
      curLook.lerp(look, 0.05);
      camera.lookAt(curLook);
    } else if (mode === "zoom") {
      const p = Math.min(1, (performance.now() - anim.t0) / anim.dur);
      const e = easeInOut(p);
      camera.position.lerpVectors(anim.fromPos, anim.toPos, e);
      curLook.lerpVectors(anim.fromLook, anim.toLook, e);
      camera.lookAt(curLook);
      world.turn.rotation.y = anim.fromRot * (1 - e);
      world.tilt.rotation.x = TILT * (1 - e);
      world.hemi.intensity = 0.3 + 0.9 * e; // even out the light so it matches the flat page
      setBeams(1 - e);
      if (p >= 1) finish(false);
    } else if (mode === "return") {
      const p = Math.min(1, Math.max(0, (performance.now() - anim.t0) / anim.dur));
      const e = easeInOut(p);
      camera.position.lerpVectors(anim.fromPos, idleCam(), e);
      curLook.lerpVectors(anim.fromLook, look, e);
      camera.lookAt(curLook);
      world.turn.rotation.y = idleRot(t) * e;
      world.tilt.rotation.x = TILT * e;
      world.hemi.intensity = 1.2 - 0.9 * e;
      setBeams(e);
      if (p >= 1) { mode = "idle"; intro.classList.remove("returning"); }
    }
    // Dust drifts slowly upwards
    const P = world.dustPos;
    for (let i = 0; i < P.length; i += 3) {
      P[i + 1] += 0.0016; P[i] += Math.sin(t * 0.5 + i) * 0.0006;
      if (P[i + 1] > 7.6) P[i + 1] = 1.9;
    }
    world.dust.geometry.attributes.position.needsUpdate = true;
    renderer.render(scene, camera);
  }

  // ---------- Start ----------
  (async () => {
    try {
      const [coverImg, backImg] = await Promise.all([
        loadImg("assets/photos/contact3.jpeg"), loadImg("assets/photos/cover.jpeg"),
        document.fonts.load("100px Anton"), document.fonts.load('italic 40px "Instrument Serif"'),
        document.fonts.load("600 20px Inter"), document.fonts.load("500 20px Inter"),
      ]);
      world = build(coverImg, backImg);
      camera.position.copy(idleCam());
      camera.position.z += 3; // start a bit further away and glide in
      camera.lookAt(look);
      if (mode === "loading") { mode = "idle"; frame(); } // (unless the visitor already skipped ahead)
      intro.classList.add("ready");
    } catch (err) {
      console.error(err);
      finish(true);
    }
  })();
})();
