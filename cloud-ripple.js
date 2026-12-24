/* =====================================================
   OFF THE CLOUD SECTION — CLOUD BACKGROUND + CURSOR RIPPLES

   Two stacked canvases inside .es-bg (behind the editorial panel):

     base   – soft, airy clouds painted once: white and pale cool-grey on the
              page's off-white, with a hint of grey on the undersides (the
              language of the cloud avatar). It is the complete static look.
     ripple – the homepage's water-refraction effect (hero-ripple.js), adapted:
              same wave model, same constants, same throttling. Expanding
              Gaussian-enveloped rings displace the pixels of the cloud texture
              (cos(delta·0.28) · envelope · strength · fade); the displaced
              pixels are drawn over the base with alpha ∝ displacement. The
              homepage refracts a portrait; here the clouds are what bends.

   Only the .es-bg canvases are ever touched. The panel, photographs and text
   are never transformed, moved or filtered, and the canvases (and .es-bg) have
   pointer-events: none, so links, text selection, focus and scrolling are
   unaffected. The loop runs only while a ripple is alive.

   Nothing animates for touch / coarse pointers or with prefers-reduced-motion:
   the static clouds and the complete layout remain.
===================================================== */

(() => {
  "use strict";

  const section = document.querySelector(".about-offclock");
  const bg = section && section.querySelector(".es-bg");
  const baseCanvas = bg && bg.querySelector(".es-bg-base");
  const rippleCanvas = bg && bg.querySelector(".es-bg-ripple");
  if (!section || !bg || !baseCanvas || !rippleCanvas) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* ---------- settings ---------- */

  // Identical to hero-ripple.js except `resolution` (soft clouds: a lower canvas
  // resolution is indistinguishable and keeps a section-sized canvas cheap).
  const WATER = {
    resolution: 0.5,
    strength: 5.5,
    speed: 0.115,          // CSS px per ms
    waveWidth: 19,         // CSS px
    duration: 2400,        // ms
    maxWaves: 5,
    spawnInterval: 85,     // ms between ripples
    moveThreshold: 5,      // px of pointer travel before a new ripple
    frameInterval: 1000 / 30
  };
  const SHADE = 17;         // levels of cool-grey light/shade per canvas px of displacement

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const ac = new AbortController();
  const { signal } = ac;

  const baseCtx = baseCanvas.getContext("2d");
  const rippleCtx = rippleCanvas.getContext("2d", { willReadFrequently: true });
  if (!baseCtx || !rippleCtx) return;

  let w = 0, h = 0;
  let pixels = null;               // cloud texture, sampled by the refraction
  let frame = null;
  let waves = [];
  let raf = null;
  let lastDraw = -Infinity, lastSpawn = -Infinity;
  let lastX = null, lastY = null;

  const interactive = () => finePointer.matches && !reduced.matches;

  /* =====================================================
     CLOUD TEXTURE
  ===================================================== */

  function hash(ix, iy) {
    let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function vnoise(x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0), b = hash(x0 + 1, y0), c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  const fbm = (x, y) =>
    vnoise(x, y) * 0.52 + vnoise(x * 2.03 + 17, y * 2.03 + 5) * 0.27 +
    vnoise(x * 4.1 + 31, y * 4.1 + 11) * 0.14 + vnoise(x * 8.3 + 7, y * 8.3 + 23) * 0.07;

  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  // A pale blue-grey sky (tone on BOTH sides of white, so clouds read as bright shapes and ripples
  // can lighten as well as darken), bright white billowy cumulus, and cool blue-grey shadows.
  const SKY_LO = [199, 213, 230], SKY_HI = [229, 237, 247], WHITE = [255, 255, 255], UNDER = [146, 167, 195];

  // The cloud bodies are assets/cloud.png (a transparent cut-out of cumulus). It is fitted to the
  // section like background-size: cover and anchored to the bottom, then faded to nothing at the
  // top and bottom edges. Nothing is painted under it, so no colour is added to the image.
  const CLOUD_TONE = { lift: 0.3, keepColour: 0.5, solid: 1.5 };   // whiten / neutralise / opacity curve
  const cloudImg = new Image();
  let cloudReady = false;
  cloudImg.decoding = "async";
  cloudImg.onload = () => { cloudReady = true; pixels = null; paintClouds(); };
  cloudImg.src = new URL("assets/cloud.png", document.currentScript.src).href;

  function paintClouds() {
    if (!cloudReady) return;
    const rect = bg.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width * WATER.resolution));
    const nextH = Math.max(1, Math.round(rect.height * WATER.resolution));
    if (pixels && nextW === w && nextH === h) return;

    clearRipples();                  // keep live waves: they are stored in CSS px and re-projected
    w = nextW; h = nextH;
    baseCanvas.width = rippleCanvas.width = w;
    baseCanvas.height = rippleCanvas.height = h;

    // (no sky tint: the page's own background shows through the image's transparent areas)
    baseCtx.clearRect(0, 0, w, h);
    const smoothstep = smooth;

    // -- the cloud image: cover-fit, bottom-anchored, vertically faded
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    const t = tmp.getContext("2d");
    const sc = Math.max(w / cloudImg.naturalWidth, h / cloudImg.naturalHeight);
    const dw = cloudImg.naturalWidth * sc, dh = cloudImg.naturalHeight * sc;
    t.imageSmoothingQuality = "high";
    t.drawImage(cloudImg, (w - dw) / 2, h - dh, dw, dh);
    // brighter, whiter, slightly more solid: lift the greys towards white (and drop the cool cast),
    // and raise alpha a little with a curve that leaves the soft edges soft.
    try {
      const cd = t.getImageData(0, 0, w, h), p = cd.data;
      for (let i = 0; i < p.length; i += 4) {
        const a = p[i + 3];
        if (!a) continue;
        const g = (p[i] + p[i + 1] + p[i + 2]) / 3;
        for (let c = 0; c < 3; c++) {
          const v = g + (p[i + c] - g) * CLOUD_TONE.keepColour;
          p[i + c] = v + (255 - v) * CLOUD_TONE.lift;
        }
        p[i + 3] = 255 * (1 - Math.pow(1 - a / 255, CLOUD_TONE.solid));
      }
      t.putImageData(cd, 0, 0);
    } catch (e) { /* tainted canvas (file:// preview): leave the image as is */ }

    const fade = t.createLinearGradient(0, 0, 0, h);
    for (let s = 0; s <= 40; s++) {
      const v = s / 40, e = Math.min(v, 1 - v);
      fade.addColorStop(v, `rgba(0,0,0,${smoothstep(0, 0.15, e) * smoothstep(0, 0.025, v) * smoothstep(0, 0.025, 1 - v)})`);
    }
    t.globalCompositeOperation = "destination-in";
    t.fillStyle = fade;
    t.fillRect(0, 0, w, h);
    baseCtx.drawImage(tmp, 0, 0);

    try {
      pixels = baseCtx.getImageData(0, 0, w, h).data;   // ripples refract these pixels
    } catch (e) {
      pixels = null;                                    // tainted canvas (file:// preview): static clouds only
      return;
    }
    frame = rippleCtx.createImageData(w, h);
  }

  /* =====================================================
     RIPPLES  (adapted from hero-ripple.js: same model and constants)
  ===================================================== */

  function clearRipples() {
    if (w && h) rippleCtx.clearRect(0, 0, w, h);
  }

  function stop() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    waves = [];
    lastDraw = -Infinity;
    clearRipples();
  }

  function draw(time) {
    const out = frame.data;
    out.fill(0);

    const scale = WATER.resolution;
    const spread = WATER.waveWidth * scale;
    const strength = WATER.strength * scale;
    const speed = WATER.speed * scale;

    for (const wv of waves) {
      const age = time - wv.born;
      if (age < 0 || age >= WATER.duration) continue;
      // CSS px -> current canvas px (recomputed every frame, so a resize mid-ripple stays correct)
      const wave = { x: clamp(wv.ox * scale, 0, w - 1), y: clamp(wv.oy * scale, 0, h - 1), intensity: wv.intensity };

      const radius = age * speed;
      const fade = Math.pow(1 - age / WATER.duration, 1.5);
      const power = strength * wave.intensity;
      const area = radius + spread * 2.5 + power;

      const minX = clamp(Math.floor(wave.x - area), 0, w - 1);
      const maxX = clamp(Math.ceil(wave.x + area), 0, w - 1);
      const minY = clamp(Math.floor(wave.y - area), 0, h - 1);
      const maxY = clamp(Math.ceil(wave.y + area), 0, h - 1);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - wave.x, dy = y - wave.y;
          const distance = Math.hypot(dx, dy);
          if (distance < 0.001) continue;

          const delta = distance - radius;
          const envelope = Math.exp(-(delta * delta) / (2 * spread * spread));
          if (envelope < 0.012) continue;

          const displacement = Math.cos(delta * 0.28) * envelope * power * fade;
          if (Math.abs(displacement) < 0.08) continue;

          const sx = clamp(Math.round(x + (dx / distance) * displacement), 0, w - 1);
          const sy = clamp(Math.round(y + (dy / distance) * displacement), 0, h - 1);
          const from = (sy * w + sx) * 4;
          const to = (y * w + x) * 4;

          // Same refraction as the homepage, plus a faint cool-grey light/shade along
          // the ring (the clouds are nearly white, so shifted pixels alone are too
          // quiet): crests dip a few levels darker and bluer, troughs lift slightly.
          const shade = -displacement * SHADE;
          out[to] = clamp(pixels[from] + shade, 0, 255);
          out[to + 1] = clamp(pixels[from + 1] + shade * 0.82, 0, 255);
          out[to + 2] = clamp(pixels[from + 2] + shade * 0.62, 0, 255);
          out[to + 3] = pixels[from + 3] * Math.min(1, Math.abs(displacement) / 0.9);   // homepage uses /1.8: its photo detail carries the effect, here the ring's light/shade must
        }
      }
    }

    rippleCtx.clearRect(0, 0, w, h);
    rippleCtx.putImageData(frame, 0, 0);
  }

  function addWave(clientX, clientY, intensity = 1) {
    if (!pixels || document.hidden || !interactive()) return;
    const r = bg.getBoundingClientRect();
    waves.push({
      ox: clientX - r.left,           // CSS px inside .es-bg: independent of canvas size and DPR
      oy: clientY - r.top,
      intensity,
      born: performance.now()
    });
    if (waves.length > WATER.maxWaves) waves.shift();
    if (raf === null) raf = requestAnimationFrame(tick);
  }

  function tick(time) {
    raf = null;
    if (document.hidden || !interactive() || !pixels) { stop(); return; }

    waves = waves.filter((wv) => time - wv.born < WATER.duration);
    if (!waves.length) { clearRipples(); lastDraw = -Infinity; return; }

    if (time - lastDraw >= WATER.frameInterval) { lastDraw = time; draw(time); }
    raf = requestAnimationFrame(tick);
  }

  /* =====================================================
     POINTER: ripples form wherever the cursor passes anywhere over the section, including
     over the translucent band (the canvases sit BEHIND it, so the rings show through it and
     never touch the photographs or text). An earlier version skipped the band; once the band
     covered ~80% of the section that left most of the cursor travel without any response.
  ===================================================== */

  function onPointer(event, immediate) {
    if (!interactive() || (event.pointerType !== "mouse" && event.pointerType !== "pen")) return;
    const now = performance.now();
    if (!immediate) {
      if (now - lastSpawn < WATER.spawnInterval) return;
      if (lastX !== null && Math.hypot(event.clientX - lastX, event.clientY - lastY) < WATER.moveThreshold) return;
    }
    lastSpawn = now; lastX = event.clientX; lastY = event.clientY;
    addWave(event.clientX, event.clientY);
  }

  section.addEventListener("pointerenter", (e) => onPointer(e, true), { signal });
  section.addEventListener("pointermove", (e) => onPointer(e, false), { signal, passive: true });
  section.addEventListener("pointerleave", () => { lastSpawn = -Infinity; lastX = lastY = null; }, { signal });

  /* =====================================================
     LIFECYCLE
  ===================================================== */

  let resizeTimer = 0;
  const repaintSoon = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(paintClouds, 160); };
  const ro = "ResizeObserver" in window ? new ResizeObserver(repaintSoon) : null;
  if (ro) ro.observe(bg);
  else window.addEventListener("resize", repaintSoon, { signal });

  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, { signal });

  const onMotionPref = () => { if (reduced.matches || !finePointer.matches) stop(); };
  reduced.addEventListener && reduced.addEventListener("change", onMotionPref, { signal });
  finePointer.addEventListener && finePointer.addEventListener("change", onMotionPref, { signal });

  function destroy() {
    ac.abort();
    ro && ro.disconnect();
    clearTimeout(resizeTimer);
    stop();
  }
  window.addEventListener("pagehide", destroy, { once: true });

  setTimeout(paintClouds, 0);   // decoration: never block first paint

  // test hook (harmless in production)
  section.__es = {
    ripple(x, y, intensity) { addWave(x, y, intensity); },
    info: () => ({ w, h, waves: waves.length, running: raf !== null }),
    repaint: paintClouds,
    destroy
  };
})();
