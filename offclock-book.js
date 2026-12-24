/* =====================================================
   OFF THE CLOCK — ACCORDION BOOK (concertina / leporello)

   Reads the plain <ol class="ocb-source"> list inside [data-ocb]
   and builds a nested 3D structure from it:

     scene
       leaf 0                    rotateY(+1·a)   hinge: its own left edge
         leaf 1                  rotateY(-2·a)   hinge: leaf 0's right edge
           leaf 2                rotateY(+2·a)   hinge: leaf 1's right edge
             …

   Each leaf is a CHILD of the previous one, positioned at left:100%
   with transform-origin on its left edge, so the hinges are real
   shared creases and rotations compound like paper. A leaf's absolute
   angle alternates +a, -a, +a … which yields the mountain / valley zigzag.

   The book is STATIC. The only motion not caused by the visitor is ONE short
   entrance unfold (~6% of the range, 600 ms, once, skipped for reduced
   motion). Otherwise it changes only in direct response to the visitor:

     • pointer drag / touch swipe – follows the gesture immediately (no
                       easing, no inertia, no snapping). Right = unfold.
     • trackpad two-finger horizontal scroll (wheel deltaX) – same mapping,
                       vertical scrolling (deltaY) is never touched
     • keyboard / assistive tech – a visually hidden native <input type=range>
       (arrow keys, Home/End, PageUp/PageDown, screen-reader value text)

   One scalar `u` (px) is the whole state:
     0 … F        FOLD    from P_MIN (40%) to fully flat (100% unfolded);
                          the book's width grows 1:1 with u
     F … F + ex   PAN     only when the flat book is wider than its box
                          (phones / small tablets)
   The book starts at P_DEF (60%) so its zigzag is visible, and can be
   dragged all the way to 100%.

   All photos and captions are real text/images in DOM (reading) order and
   are always visible: no hover or drag is needed to read anything.
===================================================== */

(() => {
  "use strict";

  const root = document.querySelector("[data-ocb]");
  if (!root) return;

  const source = root.querySelector(".ocb-source");
  const items = source ? Array.from(source.children) : [];
  if (items.length < 2) return;

  /* ---------- tunables ---------- */
  const A_CLOSED = 79;     // fold angle (deg) that 0% unfolded would have
  const P_MIN = 0.40;      // most folded the visitor can make it (40% unfolded)
  const P_DEF = 0.60;      // default, before any interaction (60%)
  const TARGET = 0.80;     // book fills ~80% of the content width at the default fold
  const PERSP = 0.974;     // measured: perspective shrinks rendered width to ~97.4% of the flat projection
  const MAX_W = 220;       // panel width cap on very wide screens
  const ENTRANCE = 0.065;  // entrance unfold: 6.5% of the full range ...
  const ENTRANCE_MS = 600; // ... over 600 ms, once
  const YAW_MAX = 0;       // slight 3/4-view yaw, scaled by (1 - p)
  const TILT_MAX = 3;      // slight top-down tilt, scaled by (1 - p)
  const SLOP = 5;          // px before a press becomes a drag

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const COS_CLOSED = Math.cos((A_CLOSED * Math.PI) / 180);
  const cosAt = (p) => COS_CLOSED + (1 - COS_CLOSED) * p;   // cos(a): linear in p

  /* ---------- build DOM ---------- */
  const stage = document.createElement("div");
  stage.className = "ocb-stage";
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", "Off the Clock: seven photographs in an accordion book");

  const ground = document.createElement("div");
  ground.className = "ocb-ground";
  ground.setAttribute("aria-hidden", "true");

  const scene = document.createElement("div");
  scene.className = "ocb-scene";

  let parent = scene;
  const leaves = items.map((item, i) => {
    const leaf = document.createElement("div");
    leaf.className = "ocb-leaf " + (i % 2 ? "is-odd" : "is-even") + (i === 0 ? " is-first" : "") + (i === items.length - 1 ? " is-last" : "");
    // leaf 0 turns by +a; every later leaf turns by ∓2a relative to its
    // parent (so absolute angles alternate +a, -a, +a …)
    leaf.style.setProperty("--k", i === 0 ? 1 : i % 2 ? -2 : 2);
    leaf.style.setProperty("--i", i);   // panel index: lets CSS map one continuous paper strip across all panels

    const front = document.createElement("div");
    front.className = "ocb-face ocb-front " + item.className;
    while (item.firstChild) front.appendChild(item.firstChild);

    const shade = document.createElement("span");
    shade.className = "ocb-shade";
    shade.setAttribute("aria-hidden", "true");
    front.appendChild(shade);

    const back = document.createElement("div");
    back.className = "ocb-face ocb-back";
    back.setAttribute("aria-hidden", "true");

    leaf.append(front, back);
    parent.appendChild(leaf);
    parent = leaf;
    return leaf;
  });
  stage.append(ground, scene);

  // Accessible control: a visually hidden native range input. It is the only
  // tab stop; its instructions are exposed via aria-describedby.
  const helpId = "ocb-help-" + Math.random().toString(36).slice(2, 8);
  const help = document.createElement("p");
  help.id = helpId;
  help.className = "ocb-sr";
  const input = document.createElement("input");
  input.type = "range";
  input.className = "ocb-sr";
  input.setAttribute("aria-describedby", helpId);

  root.style.setProperty("--ocb-n", items.length);   // panels in the paper strip
  root.append(stage, help, input);
  source.hidden = true;
  root.classList.add("is-built");

  /* ---------- metrics ---------- */
  const N = leaves.length;
  let w = 0, S = 0, F = 1, ex = 0, uMax = 1, pannable = false;
  let u = 0;   // drag scalar in px, see header

  const pOf = (x) => P_MIN + (1 - P_MIN) * clamp(x, 0, F) / F;   // unfolded fraction
  const uOfP = (p) => ((p - P_MIN) / (1 - P_MIN)) * F;

  function measure() {
    S = stage.clientWidth;
    // Panel width is chosen so the rendered book fills TARGET of the box at the
    // default fold; panels never shrink below a readable minimum. Fully
    // unfolded, the flat book is usually wider than the box and is browsed by
    // panning rather than by shrinking the panels.
    const minW = S >= 900 ? 150 : S >= 600 ? 140 : 165;
    w = clamp((TARGET * S) / (N * cosAt(P_DEF) * PERSP), minW, MAX_W);
    pannable = N * w > S + 2;
    F = N * w * (1 - cosAt(P_MIN));            // width gained from P_MIN to flat
    ex = pannable ? N * w - S : 0;             // extra width to pan across when flat
    uMax = F + ex;
    root.style.setProperty("--ocb-w", w.toFixed(3) + "px");
    stage.classList.toggle("is-pannable", pannable);

    if (pannable) {
      input.min = 0; input.max = 100; input.step = 2;
      input.setAttribute("aria-label", "Unfold and scroll the accordion book");
      help.textContent =
        "The accordion book is wider than the screen. Drag or swipe it left to unfold it and browse the panels, right to go back, or use the left and right arrow keys on this slider. This is optional: all photographs and captions are readable without it.";
    } else {
      input.min = Math.round(P_MIN * 100); input.max = 100; input.step = 1;
      input.setAttribute("aria-label", "Fold or unfold the accordion book");
      help.textContent =
        "Drag the book left to unfold it, right to fold it, or use the left and right arrow keys on this slider, from 40 percent up to fully flat. This is optional: all photographs and captions are readable without it.";
    }
  }

  /* ---------- render (synchronous: no easing, no animation loop) ---------- */
  function render() {
    const p = pOf(u);
    const c = cosAt(p);
    const a = Math.acos(clamp(c, -1, 1));
    const s = Math.sin(a);
    const W = N * w * c;                                  // current horizontal extent
    const pan = clamp(u - F, 0, ex);
    const x0 = W <= S ? (S - W) / 2 : -pan;               // centred while it fits, else pans
    const fold = 1 - p;

    scene.style.setProperty("--a", (a * 180) / Math.PI + "deg");
    scene.style.setProperty("--s", s.toFixed(4));
    scene.style.transform =
      "translate3d(" + (x0 + W / 2).toFixed(2) + "px,0,0) " +
      "rotateY(" + (YAW_MAX * fold).toFixed(3) + "deg) " +
      "rotateX(" + (TILT_MAX * fold).toFixed(3) + "deg) " +
      "translate3d(" + (-W / 2).toFixed(2) + "px,0,0)";

    ground.style.width = Math.max(40, W) + "px";
    ground.style.transform = "translate3d(" + x0.toFixed(2) + "px,0,0)";
    ground.style.opacity = (0.3 + 0.7 * s).toFixed(3);

    // keep the hidden slider and its spoken value in sync
    const pct = Math.round(p * 100);
    if (pannable) {
      input.value = Math.round((u / uMax) * 100);
      input.setAttribute(
        "aria-valuetext",
        u < F ? pct + "% unfolded" : "Fully unfolded, " + Math.round((pan / Math.max(1, ex)) * 100) + "% of the way along"
      );
    } else {
      input.value = pct;
      input.setAttribute("aria-valuetext", pct + "% unfolded");
    }
  }

  const setU = (x) => { u = clamp(x, 0, uMax); render(); };

  // Any visitor input ends the one-time entrance animation immediately.
  let anim = 0, interacted = false;
  const interact = () => {
    interacted = true;
    if (anim) { cancelAnimationFrame(anim); anim = 0; }
  };

  /* ---------- pointer drag (immediate) ---------- */
  let down = false, moved = false, startX = 0, startU = 0, pid = null;

  // Drag / swipe RIGHT = unfold (and keep browsing onward), LEFT = fold back.
  const fromDrag = (dx) => startU + dx;

  stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    interact();
    down = true; moved = false; startX = e.clientX; startU = u; pid = e.pointerId;
  });

  stage.addEventListener("pointermove", (e) => {
    if (!down || e.pointerId !== pid) return;
    const dx = e.clientX - startX;
    if (!moved) {
      if (Math.abs(dx) < SLOP) return;
      moved = true;
      try { stage.setPointerCapture(pid); } catch (_) {}
      stage.classList.add("is-dragging");
    }
    setU(fromDrag(dx));
  });

  function endDrag(e) {
    if (!down || (e && e.pointerId !== pid)) return;
    down = false;
    stage.classList.remove("is-dragging");
    try { stage.releasePointerCapture(pid); } catch (_) {}
  }
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  // NB: no "lostpointercapture" listener. For touch the browser fires it as
  // soon as we move capture to the stage, which used to end the drag after
  // the first move and made swipes appear to do nothing.
  stage.addEventListener("dragstart", (e) => e.preventDefault());

  /* ---------- trackpad: two-finger horizontal scroll (wheel deltaX) ---------- */
  // Horizontal-dominant wheel events fold/unfold the book 1:1 with the finger
  // (fingers right = unfold). Vertical-dominant events are left completely
  // alone so page scrolling is unaffected. Handling the horizontal case also
  // stops the browser from treating the swipe as back/forward navigation.
  stage.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      interact();
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientWidth : 1;
      setU(u - e.deltaX * px);
    },
    { passive: false }
  );

  /* ---------- keyboard / assistive tech via the native range ---------- */
  input.addEventListener("input", () => {
    interact();
    const val = Number(input.value);
    setU(pannable ? (val / 100) * uMax : uOfP(val / 100));
  });
  // visible focus ring on the book itself (the input is visually hidden)
  const syncFocus = () => root.classList.toggle("is-focus", input.matches(":focus-visible"));
  input.addEventListener("focus", syncFocus);
  input.addEventListener("blur", syncFocus);

  /* ---------- init ---------- */
  measure();
  // The book rests at P_DEF. Unless motion is reduced, it starts ~6.5% more
  // folded and eases up to P_DEF once, the first time it scrolls into view.
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lead = reduced || !("IntersectionObserver" in window) ? 0 : ENTRANCE * uMax;
  u = clamp(uOfP(P_DEF) - lead, 0, uMax);
  render();

  function entrance() {
    if (interacted) return;
    const from = u, to = uOfP(P_DEF), t0 = performance.now();
    const step = (t) => {
      const k = clamp((t - t0) / ENTRANCE_MS, 0, 1);
      setU(from + (to - from) * (k * k * (3 - 2 * k)));       // smoothstep: no overshoot
      anim = k < 1 ? requestAnimationFrame(step) : 0;
    };
    anim = requestAnimationFrame(step);
  }
  if (lead) {
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      seen.disconnect();                                       // once only
      entrance();
    }, { threshold: 0.4 });
    seen.observe(stage);
  }

  // On resize keep the same fold amount (and relative pan position).
  const onResize = () => {
    if (anim) { cancelAnimationFrame(anim); anim = 0; }   // geometry changed: drop the entrance
    const keepP = pOf(u), keepPan = ex > 0 ? clamp(u - F, 0, ex) / ex : 0;
    measure();
    setU(uOfP(keepP) + keepPan * ex);
  };
  if ("ResizeObserver" in window) new ResizeObserver(onResize).observe(stage);
  else window.addEventListener("resize", onResize);

  // images are lazy in the markup; clipped panels would never load, so
  // switch them to eager once the book approaches the viewport.
  const eager = () => root.querySelectorAll("img[loading=lazy]").forEach((im) => (im.loading = "eager"));
  if ("IntersectionObserver" in window) {
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      near.disconnect();
      eager();
    }, { rootMargin: "600px 0px" });
    near.observe(root);
  } else {
    eager();
  }

  // test hook (harmless in production)
  root.__ocb = {
    setP(p) { setU(uOfP(p)); },
    setU,
    info: () => ({ w, S, F, ex, uMax, u, pannable, p: pOf(u) }),
  };
})();
