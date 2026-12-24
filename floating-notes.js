/* =====================================================
   OFF THE CLOCK — FLOATING PHOTO NOTES (memories on water)

   Two layers of behaviour, both pointer-driven and both optional:

   1. WATER. Two stacked canvases inside .fn-water:
        base   – a calm, almost-white water surface drawn once (pale cool-grey
                 tonal variation, faint sky-reflection patches, thin surface
                 glints). It is the complete static look.
        ripple – the homepage's water-refraction effect (hero-ripple.js), adapted:
                 same wave model, same constants, same throttling. Expanding
                 Gaussian-enveloped rings displace the pixels of the base texture
                 (cos(delta·0.28) · envelope · strength · fade); the displaced
                 pixels are drawn over the base with alpha ∝ displacement.
                 The homepage refracts a photograph; here there is nothing to
                 refract unless the water has structure, hence the glints.

   2. NOTES. The same waves (position, age, intensity) nudge each paper note
        a few pixels. Per frame the target offset is recomputed from the CURRENT
        waves only (nothing is accumulated), clamped to MAX_PUSH, and eased toward
        with a first-order low-pass (no spring, no overshoot). When the last
        wave has gone the notes ease back to exactly 0 and the loop stops.
        Only `transform` is written; layout is never touched.

   Nothing runs for touch / coarse pointers or when prefers-reduced-motion is
   set: the static water and the complete layout remain.
===================================================== */

(() => {
  "use strict";

  const root = document.querySelector("[data-fn]");
  if (!root) return;

  const water = root.querySelector(".fn-water");
  const baseCanvas = root.querySelector(".fn-water-base");
  const rippleCanvas = root.querySelector(".fn-water-ripple");
  const grid = root.querySelector(".fn-grid");
  const notes = Array.from(root.querySelectorAll(".fn-note"));
  if (!water || !baseCanvas || !rippleCanvas || !grid || !notes.length) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* ---------- settings ---------- */

  // Water: identical to hero-ripple.js except `resolution` (the water is a soft,
  // large surface, so a lower canvas resolution is indistinguishable and cheaper).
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

  // Notes: deliberately small. Notes sit >= 22px apart, so two neighbours moving
  // towards each other by MAX_PUSH (+ rotation) can never touch.
  const PUSH = {
    max: 7,                // px, hard cap on the combined offset
    rot: 0.9,              // degrees, hard cap
    ring: 26,              // px: how close the wavefront must be to the paper edge
    decay: 340,            // px: influence falls off with distance from the origin
    ease: 110              // ms: first-order smoothing, no spring
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const SHADE = 7.5;     // levels of cool-grey light/shade per canvas px of displacement

  /* ---------- state ---------- */

  const ac = new AbortController();
  const { signal } = ac;

  const baseCtx = baseCanvas.getContext("2d");
  const rippleCtx = rippleCanvas.getContext("2d", { willReadFrequently: true });
  if (!baseCtx || !rippleCtx) return;

  let w = 0, h = 0;               // canvas size (device-independent "water pixels")
  let pixels = null;              // base texture, sampled by the refraction
  let frame = null;               // output ImageData for the ripple layer
  let waves = [];                 // { x, y (canvas px), ox, oy (CSS px in .fn), intensity, born }
  let raf = null;
  let lastDraw = -Infinity, lastSpawn = -Infinity, lastTick = 0;
  let lastX = null, lastY = null;

  let layout = [];                // per note: { l, t, w, h, cx, cy }
  const motion = notes.map(() => ({ x: 0, y: 0, r: 0 }));

  const interactive = () => finePointer.matches && !reduced.matches;

  /* =====================================================
     BASE WATER TEXTURE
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
    const a = hash(x0, y0), b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  const fbm = (x, y) =>
    vnoise(x, y) * 0.56 + vnoise(x * 2.03 + 17, y * 2.03 + 5) * 0.28 + vnoise(x * 4.1 + 31, y * 4.1 + 11) * 0.16;

  // page background #FAFAF9, a pale cool grey-blue, and white
  const BG = [248, 249, 249], COOL = [229, 237, 244], WHITE = [255, 255, 255], GLINT = [150, 175, 196];
  const mix = (a, b, t) => a + (b - a) * t;

  function paintWater() {
    const rect = water.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width * WATER.resolution));
    const nextH = Math.max(1, Math.round(rect.height * WATER.resolution));
    if (pixels && nextW === w && nextH === h) return;

    stop();
    w = nextW; h = nextH;
    baseCanvas.width = rippleCanvas.width = w;
    baseCanvas.height = rippleCanvas.height = h;

    const img = baseCtx.createImageData(w, h);
    const d = img.data;
    const k = 1 / WATER.resolution;           // canvas px -> CSS px

    for (let y = 0; y < h; y++) {
      const cy = y * k;
      for (let x = 0; x < w; x++) {
        const cx = x * k;

        // broad, soft tonal variation: barely-there cool grey-blue
        const s = fbm(cx / 300, cy / 240);
        const cool = clamp((s - 0.36) * 1.7, 0, 1) * 0.55;

        // faint sky-reflection patches (the cloud reference): soft white, never a shape
        const c = fbm(cx / 420 + 9, cy / 280 + 4);
        const cloud = clamp((c - 0.56) * 3.0, 0, 1) * 0.75;

        // thin surface glints; their wobble gives the refraction something to bend
        const wob = fbm(cx / 200 + 40, cy / 70 + 13) * 1.4;
        const line = Math.pow(Math.max(0, Math.sin((cy / 15 + wob) * Math.PI * 2)), 16);
        // glints appear in drifting patches (light catching small wavelets), never as full-width rules
        const patch = clamp((fbm(cx / 120 + 70, cy / 50 + 21) - 0.44) * 3.4, 0, 1);
        const glint = line * 0.15 * patch;

        let r = mix(BG[0], COOL[0], cool), g = mix(BG[1], COOL[1], cool), b = mix(BG[2], COOL[2], cool);
        r = mix(r, WHITE[0], cloud); g = mix(g, WHITE[1], cloud); b = mix(b, WHITE[2], cloud);
        r = mix(r, GLINT[0], glint); g = mix(g, GLINT[1], glint); b = mix(b, GLINT[2], glint);

        const i = (y * w + x) * 4;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
    }

    baseCtx.putImageData(img, 0, 0);
    pixels = d;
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

    for (const wave of waves) {
      const age = time - wave.born;
      if (age < 0 || age >= WATER.duration) continue;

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
          // the ring (the water is nearly white, so shifted pixels alone are too quiet):
          // crests dip a few levels darker and bluer, troughs lift a few levels, never harsh.
          const shade = -displacement * SHADE;
          out[to] = clamp(pixels[from] + shade * 1.0, 0, 255);
          out[to + 1] = clamp(pixels[from + 1] + shade * 0.82, 0, 255);
          out[to + 2] = clamp(pixels[from + 2] + shade * 0.62, 0, 255);
          out[to + 3] = pixels[from + 3] * Math.min(1, Math.abs(displacement) / 1.8);
        }
      }
    }

    rippleCtx.clearRect(0, 0, w, h);
    rippleCtx.putImageData(frame, 0, 0);
  }

  function addWave(clientX, clientY, intensity = 1) {
    if (!pixels || document.hidden || !interactive()) return;
    const wr = water.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    waves.push({
      x: clamp(((clientX - wr.left) / wr.width) * w, 0, w - 1),
      y: clamp(((clientY - wr.top) / wr.height) * h, 0, h - 1),
      ox: clientX - rr.left,
      oy: clientY - rr.top,
      intensity,
      born: performance.now()
    });
    if (waves.length > WATER.maxWaves) waves.shift();
    wake();
  }


  /* =====================================================
     PAPER EDGES: a barely-there organic contour (about 1px of wobble), one per
     note, as a clip-path polygon (sub-pixel smooth; SVG displacement filters
     round to whole pixels and produce stair-steps at this amplitude).
  ===================================================== */

  function shapeNotes() {
    notes.forEach((el, i) => {
      const paper = el.querySelector(".fn-paper");
      if (!paper) return;
      const W = paper.offsetWidth, H = paper.offsetHeight;
      if (W < 20 || H < 20) return;

      const seed = i * 13.7 + 3.1;
      // low-frequency drift + a little fibre-scale roughness, always inset (>= 0)
      const edge = (t, side) => {
        const s = seed + side * 41.3;
        return (vnoise(t * 0.045 + s, s * 0.7) - 0.5) * 2.2 + (vnoise(t * 0.28 + s * 1.9, s) - 0.5) * 0.7 + 0.9;
      };
      const step = 6, pts = [];
      for (let x = 0; x <= W; x += step) pts.push([x, edge(x, 0)]);                       // top
      for (let y = 0; y <= H; y += step) pts.push([W - edge(y, 1), y]);                  // right
      for (let x = W; x >= 0; x -= step) pts.push([x, H - edge(x, 2)]);                   // bottom
      for (let y = H; y >= 0; y -= step) pts.push([edge(y, 3), y]);                       // left
      paper.style.clipPath = "polygon(" + pts.map((p) => p[0].toFixed(2) + "px " + p[1].toFixed(2) + "px").join(",") + ")";
    });
  }

  /* =====================================================
     NOTES: nudged by the wavefront, always anchored to their layout slot
  ===================================================== */

  function measureNotes() {
    // offset* ignores transforms, so this is the true layout slot even mid-nudge
    layout = notes.map((n) => {
      const l = n.offsetLeft + grid.offsetLeft, t = n.offsetTop + grid.offsetTop;
      return { l, t, w: n.offsetWidth, h: n.offsetHeight, cx: l + n.offsetWidth / 2, cy: t + n.offsetHeight / 2 };
    });
  }

  function targetFor(i, now) {
    const n = layout[i];
    let tx = 0, ty = 0;

    for (const wave of waves) {
      const age = now - wave.born;
      if (age < 0 || age >= WATER.duration) continue;

      const radius = age * WATER.speed;                           // CSS px, same front as the canvas
      const nx = clamp(wave.ox, n.l, n.l + n.w);                  // nearest point of the paper
      const ny = clamp(wave.oy, n.t, n.t + n.h);
      const dist = Math.hypot(wave.ox - nx, wave.oy - ny);

      const env = Math.exp(-((dist - radius) ** 2) / (2 * PUSH.ring * PUSH.ring));
      if (env < 0.01) continue;

      const fade = Math.pow(1 - age / WATER.duration, 1.5);
      const near = Math.exp(-dist / PUSH.decay);                  // closer notes respond more
      const under = dist === 0 ? 0.6 : 1;                         // cursor over the paper itself: gentler
      const mag = PUSH.max * wave.intensity * env * fade * near * under;

      const dx = n.cx - wave.ox, dy = n.cy - wave.oy;
      const len = Math.hypot(dx, dy) || 1;
      tx += (dx / len) * mag;
      ty += (dy / len) * mag;
    }

    const m = Math.hypot(tx, ty);
    if (m > PUSH.max) { tx *= PUSH.max / m; ty *= PUSH.max / m; }
    return { x: tx, y: ty, r: clamp((tx / PUSH.max) * PUSH.rot, -PUSH.rot, PUSH.rot) };
  }

  /** @returns {boolean} true while any note is still away from rest */
  function stepNotes(now, dt) {
    const k = 1 - Math.exp(-dt / PUSH.ease);
    let moving = false;

    notes.forEach((el, i) => {
      const s = motion[i];
      const t = waves.length ? targetFor(i, now) : { x: 0, y: 0, r: 0 };
      s.x += (t.x - s.x) * k;
      s.y += (t.y - s.y) * k;
      s.r += (t.r - s.r) * k;

      if (!waves.length && Math.abs(s.x) < 0.02 && Math.abs(s.y) < 0.02 && Math.abs(s.r) < 0.005) {
        s.x = s.y = s.r = 0;
        if (el.style.transform) el.style.transform = "";   // back to the pure layout slot
        return;
      }
      moving = true;
      el.style.transform = "translate3d(" + s.x.toFixed(3) + "px," + s.y.toFixed(3) + "px,0) rotate(" + s.r.toFixed(4) + "deg)";
    });

    return moving;
  }

  function resetNotes() {
    notes.forEach((el, i) => { motion[i].x = motion[i].y = motion[i].r = 0; el.style.transform = ""; });
  }

  /* =====================================================
     ANIMATION LOOP: runs only while a wave is alive or a note is settling
  ===================================================== */

  function tick(time) {
    raf = null;
    if (document.hidden || !interactive() || !pixels) { stop(); resetNotes(); return; }

    const dt = Math.min(64, time - lastTick || 16);
    lastTick = time;

    waves = waves.filter((wv) => time - wv.born < WATER.duration);
    const moving = stepNotes(time, dt);

    if (waves.length) {
      if (time - lastDraw >= WATER.frameInterval) { lastDraw = time; draw(time); }
    } else if (lastDraw !== -Infinity) {
      clearRipples();
      lastDraw = -Infinity;
    }

    if (waves.length || moving) raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (raf === null) { lastTick = performance.now(); raf = requestAnimationFrame(tick); }
  }

  /* =====================================================
     POINTER: the water listens on the whole .fn area, so the cursor still
     makes ripples while passing over (or just beside) the paper notes. The
     canvases and .fn-water never capture events, so text stays selectable and
     scrolling, focus and clicks are untouched.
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

  root.addEventListener("pointerenter", (e) => onPointer(e, true), { signal });
  root.addEventListener("pointermove", (e) => onPointer(e, false), { signal, passive: true });
  root.addEventListener("pointerleave", () => { lastSpawn = -Infinity; lastX = lastY = null; }, { signal });

  /* =====================================================
     LIFECYCLE
  ===================================================== */

  let resizeTimer = 0;
  const ro = "ResizeObserver" in window ? new ResizeObserver(() => {
    measureNotes();
    shapeNotes();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(paintWater, 140);   // regenerate only once resizing settles
  }) : null;
  if (ro) { ro.observe(root); }
  else window.addEventListener("resize", () => { measureNotes(); shapeNotes(); clearTimeout(resizeTimer); resizeTimer = setTimeout(paintWater, 140); }, { signal });

  document.addEventListener("visibilitychange", () => { if (document.hidden) { stop(); resetNotes(); } }, { signal });

  const onMotionPref = () => { if (reduced.matches || !finePointer.matches) { stop(); resetNotes(); } };
  reduced.addEventListener && reduced.addEventListener("change", onMotionPref, { signal });
  finePointer.addEventListener && finePointer.addEventListener("change", onMotionPref, { signal });

  function destroy() {
    ac.abort();
    ro && ro.disconnect();
    clearTimeout(resizeTimer);
    stop();
    resetNotes();
  }
  window.addEventListener("pagehide", destroy, { once: true });

  measureNotes();
  shapeNotes();
  setTimeout(paintWater, 0);   // water is decoration: never block first paint

  // test hook (harmless in production)
  root.__fn = {
    ripple(x, y, intensity) { addWave(x, y, intensity); },
    info: () => ({ w, h, waves: waves.length, running: raf !== null, offsets: motion.map((m) => ({ x: +m.x.toFixed(3), y: +m.y.toFixed(3), r: +m.r.toFixed(4) })) }),
    repaint: paintWater,
    destroy
  };
})();
