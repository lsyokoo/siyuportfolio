/* Work filter — sticky pill bar on the homepage.
   Items declare data-work-categories (space-separated).
   Items with an empty list (Creative Tech) show only under "All". */
(function () {
  const bar = document.getElementById("work-filter-bar");
  if (!bar) return;

  const buttons = Array.from(bar.querySelectorAll(".work-filter[data-filter]"));   // filter tabs only
  const items = Array.from(document.querySelectorAll("[data-work-categories]"));
  const header = document.querySelector("header");
  const home = document.getElementById("home");
  let current = "all";

  // Use the exact (fractional) header height. offsetHeight rounds it,
  // which leaves a sub-pixel gap where page content shows through.
  function headerHeight() {
    return header ? header.getBoundingClientRect().height : 0;
  }

  function setHeaderOffset() {
    document.documentElement.style.setProperty(
      "--header-h", headerHeight() + "px"
    );
  }
  setHeaderOffset();
  window.addEventListener("resize", setHeaderOffset);
  window.addEventListener("load", setHeaderOffset);
  if (header && "ResizeObserver" in window) {
    new ResizeObserver(setHeaderOffset).observe(header);
  }

  function matches(item, filter) {
    if (filter === "all") return true;
    return item.dataset.workCategories.split(/\s+/).includes(filter);
  }

  function apply(filter) {
    const root = document.documentElement;

    // Entrance transitions are switched off while the new set is shown, so cards that were
    // still waiting for their scroll reveal are visible at once, never animating in.
    root.classList.add("work-switching");

    items.forEach(function (item) {
      item.hidden = !matches(item, filter);
      item.classList.remove("is-filtering");

      if (!item.hidden) {
        item.querySelectorAll(".hidden-left, .hidden-up").forEach(function (el) {
          el.classList.add("show");
        });
      }
    });
    markFirst();

    void document.documentElement.offsetWidth;   // commit the final state while transitions are off
    root.classList.remove("work-switching");
  }

  function markFirst() {
    let found = false;
    items.forEach(function (item) {
      const first = !found && !item.hidden && item.classList.contains("project-preview");
      if (first) found = true;
      item.classList.toggle("work-first", first);
    });
  }
  markFirst();

  /* The Creative Tech section has a page-load fade-up (mediaart.css) that would replay every time the
     section is hidden and shown again by a filter change. Once it has played, pin it to its final
     state so showing the section again is instant. */
  function lockIntro() {
    const els = document.querySelectorAll("#creative-tech .ma-hero-description, #project-creative-tech .ma-card");
    const pending = [];
    els.forEach(function (el) {
      el.getAnimations().forEach(function (a) {
        if (a.playState !== "finished") pending.push(a.finished.catch(function () {}));
      });
    });
    Promise.all(pending).then(function () {
      document.documentElement.classList.add("ma-intro-played");
    });
  }

  function select(filter, keepScroll) {
    if (filter === current) return;
    current = filter;
    lockIntro();

    buttons.forEach(function (b) {
      const on = b.dataset.filter === filter;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });

    // Keep the viewer at the top of Work if the bar is stuck
    const workTop = home
      ? home.getBoundingClientRect().bottom + window.scrollY - headerHeight()
      : 0;

    // Switching tabs is instant: no fade, no slide, no stagger, no replayed entrance.
    apply(filter);

    if (!keepScroll && window.scrollY > workTop) {
      window.scrollTo({ top: workTop, behavior: "auto" });
    }
  }

  /* "Creative Tech" is navigation, not a filter: it scrolls to the existing section. That section
     belongs to the "All" view, so if another filter is active it is switched back to All first
     (instantly, like any tab change) so the target exists. */
  const navLink = bar.querySelector("[data-scroll-target]");
  const navTarget = navLink && document.getElementById(navLink.dataset.scrollTarget);

  if (navLink && navTarget) {
    navLink.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;   // let "open in new tab" work
      e.preventDefault();

      lockIntro();
      if (current !== "all") select("all", true);

      // Cards the page scrolls past must not play their scroll-reveal during the jump:
      // mark them revealed now, with transitions off (same mechanism as a filter switch).
      const root = document.documentElement;
      root.classList.add("work-switching");
      document.querySelectorAll(".project-preview .hidden-left, .project-preview .hidden-up").forEach(function (el) {
        el.classList.add("show");
      });
      void root.offsetWidth;
      root.classList.remove("work-switching");

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const anchor = navTarget.querySelector(".ma-hero-inner") || navTarget;   // first content, not the section's top padding
      const top =
        anchor.getBoundingClientRect().top + window.scrollY -
        headerHeight() - bar.getBoundingClientRect().height - 16;

      window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" });
      navTarget.focus({ preventScroll: true });
    });
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      select(b.dataset.filter);
    });
  });

  /* Whole-card links are pure CSS now (a stretched title link, see index.css), so there
     is one tab stop per card and no click handler. */
})();
