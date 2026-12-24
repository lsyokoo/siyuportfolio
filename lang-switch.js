/* =========================================================
   SEAMLESS LANGUAGE SWITCHING
   Loaded in <head>, before first paint, on pages that exist
   in more than one language. The switcher links work without it.

   Leaving:  remembers the reading position, homepage filter,
             video and looping-animation state for one switch.
   Arriving: stays hidden while that state is restored and entrance
             animations are skipped, then appears in one cut. Where
             cross-document view transitions exist, a still of the
             previous page covers the wait, so nothing flashes.

   Positions are stored as "this block, this far through it".
   All language versions therefore need the same blocks in the
   same order; if the counts differ, the scroll ratio is used.
========================================================= */

(() => {
  "use strict";

  const KEY = "lang-switch";
  const BLOCKS = "main :is(h1, h2, h3, p, li, figure, img, video)";
  const MAX_AGE = 15000;       // ms: ignore state from an abandoned switch
  const CAN_HOLD = "onpagereveal" in window;   // can keep the previous page on screen
  const MEDIA_WAIT = CAN_HOLD ? 600 : 150;     // ms: longest wait for fonts and visible images
  const FAILSAFE = 3000;       // ms: reveal no matter what

  const root = document.documentElement;
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const pagePath = (path) => path.replace(/\/$/, "/index.html");
  const maxScroll = () => root.scrollHeight - window.innerHeight;
  const readingLine = () => window.innerHeight * 0.4;

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Takes effect only when both pages opt in, and pages opt in only around a
  // language switch, so other links and the Back button are unaffected.
  const optIn = document.createElement("style");
  optIn.textContent = "@view-transition { navigation: auto; }";

  function holdPreviousPage() {
    if (!optIn.isConnected) document.head.appendChild(optIn);
  }

  // Restored by Back: opt out again, once the browser has finished the old switch.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) setTimeout(() => optIn.remove(), 1000);
  });

  const loops = () =>
    (document.getAnimations ? document.getAnimations() : [])
      .filter((a) => a.effect && a.effect.getComputedTiming().endTime === Infinity);


  /* ---------- Reading position ---------- */

  function capturePosition() {
    const y = window.scrollY;
    const max = maxScroll();

    if (y < 4) return { edge: "top" };
    if (y > max - 4) return { edge: "bottom" };

    const line = readingLine();
    const blocks = all(BLOCKS);
    let best = null;

    blocks.forEach((el, index) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;

      const gap = Math.max(r.top - line, line - r.bottom, 0);

      if (!best || gap < best.gap || (gap === best.gap && r.height < best.height)) {
        best = {
          index,
          gap,
          height: r.height,
          part: Math.min(1, Math.max(0, (line - r.top) / r.height)),
          offset: line < r.top ? line - r.top : Math.max(0, line - r.bottom)
        };
      }
    });

    return { ...best, count: blocks.length, ratio: y / max };
  }

  function targetScroll(position) {
    if (position.edge === "top") return 0;
    if (position.edge === "bottom") return maxScroll();

    const blocks = all(BLOCKS);
    const el = blocks.length === position.count && blocks[position.index];
    const r = el && el.getBoundingClientRect();

    if (!r || !r.height) return position.ratio * maxScroll();

    return window.scrollY + r.top + r.height * position.part + position.offset - readingLine();
  }

  function scrollToPosition(position) {
    const top = Math.min(maxScroll(), Math.max(0, targetScroll(position)));

    if (Math.abs(top - window.scrollY) > 1) {
      window.scrollTo({ top, behavior: "instant" });
    }
  }


  /* ---------- Leaving ---------- */

  const twinLinks = () => all(".lang-option[href]:not([aria-current])");

  // script.js handles the same click first (closes the menu, copies the hash).
  document.addEventListener("click", (event) => {
    const link = event.target.closest && event.target.closest(".lang-option[href]");

    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const filter = document.querySelector(".work-filter.is-active");

    // A hash that names a section would pull the new page to that section.
    const hash = document.getElementById(link.hash.slice(1)) ? link.hash : "";

    try {
      sessionStorage.setItem(KEY, JSON.stringify({
        path: pagePath(link.pathname),
        time: Date.now(),
        position: capturePosition(),
        filter: filter && filter.dataset.filter,
        videos: all("main video").map((v) => ({
          at: v.currentTime,
          muted: v.muted,
          userPaused: v.dataset.userPaused === "1"
        })),
        loops: loops().map((a) => a.currentTime),
        hash,
        keyboard: event.detail === 0
      }));

      if (hash) link.hash = "";      // put back on arrival
    } catch (error) {
      return;      // storage unavailable: a normal page load
    }

    if (!CAN_HOLD) return;

    // The browser registers the opt-in with its next frame, so follow the link just after.
    event.preventDefault();
    holdPreviousPage();

    let left = false;
    const leave = () => {
      if (!left) location.assign(link.href);
      left = true;
    };

    requestAnimationFrame(() => requestAnimationFrame(leave));
    setTimeout(leave, 100);
  });


  /* ---------- Prefetch, once the visitor approaches the switcher ---------- */

  function addPrefetch(href, as) {
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.as = as;
    link.href = href;
    document.head.appendChild(link);
  }

  let prefetched = false;

  function prefetchTwins(event) {
    if (prefetched || !(event.target.closest && event.target.closest(".language-dropdown"))) return;

    const links = twinLinks().filter((link) => link.protocol.startsWith("http"));
    const connection = navigator.connection || {};

    if (!links.length) return;
    prefetched = true;
    if (connection.saveData || /2g/.test(connection.effectiveType || "")) return;

    links.forEach((link) => prefetchPage(link.href.split("#")[0]));
  }

  // Fills the HTTP cache, then does the same for stylesheets this page does not use.
  function prefetchPage(url) {
    fetch(url)
      .then((response) => (response.ok ? response.text() : ""))
      .then((html) => {
        const used = new Set(all('link[rel="stylesheet"]').map((el) => el.href));

        new DOMParser().parseFromString(html, "text/html")
          .querySelectorAll('link[rel="stylesheet"]')
          .forEach((el) => {
            const href = new URL(el.getAttribute("href"), url).href;
            if (!used.has(href)) addPrefetch(href, "style");
          });
      })
      .catch(() => {});
  }

  ["pointerover", "focusin", "touchstart"].forEach((type) => {
    document.addEventListener(type, prefetchTwins, { passive: true });
  });


  /* ---------- Arriving ---------- */

  let state = null;

  try {
    state = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
  } catch (error) { /* nothing to restore */ }

  if (!state || state.path !== pagePath(location.pathname) || Date.now() - state.time > MAX_AGE) return;

  root.classList.add("lang-switching");   // hidden, transitions off: see style1.css

  holdPreviousPage();

  let revealed = false;
  let transition = null;

  function reveal() {
    revealed = true;
    root.classList.remove("lang-switching");
    if (transition) transition.skipTransition();   // drop the still: a cut, not a fade
    optIn.remove();
  }

  window.addEventListener("pagereveal", (event) => {
    transition = event.viewTransition;
    if (!transition) return;

    transition.ready.catch(() => {});      // skipping it early is expected
    if (revealed) reveal();
  });

  setTimeout(reveal, FAILSAFE);

  function restoreState() {
    const filter = state.filter && state.filter !== "all" &&
      document.querySelector(`.work-filter[data-filter="${state.filter}"]`);

    if (filter) filter.click();

    // Scroll reveals count as already seen.
    all("main .hidden-left, main .hidden-up").forEach((el) => el.classList.add("show"));

    all("main video").forEach((video, i) => {
      const saved = (state.videos || [])[i];
      if (!saved) return;

      video.muted = saved.muted;
      if (saved.userPaused) video.dataset.userPaused = "1";
      if (saved.at) video.currentTime = saved.at;
    });
  }

  function skipEntrances() {
    if (!document.getAnimations) return;

    const running = loops();

    running.forEach((a, i) => {
      if (state.loops && state.loops[i] != null) a.currentTime = state.loops[i];
    });

    document.getAnimations().forEach((a) => {
      if (!running.includes(a)) a.finish();
    });
  }

  function visibleImagesReady() {
    return Promise.all(
      all("main img")
        .filter((img) => {
          const r = img.getBoundingClientRect();
          return r.width && r.bottom > 0 && r.top < window.innerHeight;
        })
        .map((img) => {
          img.loading = "eager";
          return img.decode().catch(() => {});
        })
    );
  }

  // On window, so every DOMContentLoaded handler on document has already run.
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      restoreState();
      scrollToPosition(state.position);

      await Promise.race([
        Promise.all([document.fonts && document.fonts.ready, visibleImagesReady()]),
        pause(MEDIA_WAIT)
      ]);

      skipEntrances();
      scrollToPosition(state.position);
    } finally {
      reveal();
    }

    if (state.hash) history.replaceState(history.state, "", state.hash);

    // Keyboard users stay on the switcher.
    const toggle = state.keyboard && document.querySelector(".language-toggle");
    if (toggle) toggle.focus({ preventScroll: true });

    // Late fonts can still change heights: hold the position until the page has
    // loaded, unless the visitor has started to move.
    let moved = false;
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
    const stop = () => { moved = true; };
    const hold = () => { if (!moved) scrollToPosition(state.position); };

    inputs.forEach((type) => window.addEventListener(type, stop, { passive: true, once: true }));

    if (document.readyState !== "complete") {
      await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
    }

    if (document.fonts) await document.fonts.ready;
    hold();
    inputs.forEach((type) => window.removeEventListener(type, stop));
  });
})();
