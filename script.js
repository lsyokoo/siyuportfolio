
/* =========================================================
   SIYU PORTFOLIO
   SHARED SCRIPT
========================================================= */

// Site root, taken from this script's own address, so shared assets resolve from /zh/ too.
const siteRoot = new URL(".", document.currentScript.src).href;

// Pages that exist in every language: /page.html, /zh/page.html, /ja/page.html.
const translatedPages = ["index.html", "about.html", "craft.html", "remake.html"];

// Language folder ("", "zh/" or "ja/") the visitor is browsing from, kept for this tab only
// so an earlier visit never affects a later one.
const ORIGIN_KEY = "origin-language";

function readOrigin() {
  try {
    const folder = sessionStorage.getItem(ORIGIN_KEY);
    return ["zh/", "ja/"].includes(folder) ? folder : "";
  } catch (error) {
    return "";      // storage unavailable: English
  }
}

function saveOrigin(folder) {
  try {
    sessionStorage.setItem(ORIGIN_KEY, folder);
  } catch (error) { /* storage unavailable */ }
}

// Splits an address on this site into its language folder and page; null for other sites.
function parseSiteUrl(url) {
  const address = url.split(/[?#]/)[0];
  if (!address.startsWith(siteRoot)) return null;

  const [, folder = "", page] = address.slice(siteRoot.length).match(/^((?:zh|ja)\/)?(.*)$/);
  return { folder, page, translated: page === "" || translatedPages.includes(page) };
}

// Homepage language a case study's back arrow returns to.
function caseStudyOrigin() {
  const from = parseSiteUrl(document.referrer);
  let folder = "";                                  // direct visit or another site: English

  if (from && (from.folder || from.translated)) {
    folder = from.folder;                           // came from a page in a known language
  } else if (from || window.location.protocol === "file:") {
    folder = readOrigin();                          // came through another case study, or a
  }                                                 // local file, which has no referrer

  saveOrigin(folder);
  return folder;
}

// pageshow also fires when the browser's Back button restores a page.
window.addEventListener("pageshow", function () {
  const here = parseSiteUrl(window.location.href);
  if (here && here.translated) saveOrigin(here.folder);
});

document.addEventListener("DOMContentLoaded", function () {

  /* =======================================================
     LANGUAGE DROPDOWN
     Button-driven disclosure: Enter/Space/click toggles,
     Escape closes and returns focus, focus leaving closes.
  ======================================================= */

  const dropdown = document.querySelector(".language-dropdown");

  if (dropdown) {
    const toggle = dropdown.querySelector(".language-toggle");
    let langOptions = dropdown.querySelector(".language-options");

    if (!langOptions) {
      langOptions = document.createElement("div");
      langOptions.classList.add("language-options");
      langOptions.id = "language-options";
      langOptions.setAttribute("role", "group");

      const pageLang = document.documentElement.lang.slice(0, 2);
      const pageName = window.location.pathname.split("/").pop() || "index.html";

      langOptions.setAttribute(
        "aria-label",
        { zh: "选择语言", ja: "言語を選択" }[pageLang] || "Choose language"
      );

      // Untranslated languages use aria-disabled rather than disabled, so keyboard and
      // screen-reader users can still find them and hear that they are unavailable.
      langOptions.innerHTML = `
        <button type="button" data-lang="en" lang="en" class="lang-option active" aria-pressed="true">English</button>
        <button type="button" data-lang="zh" lang="zh" class="lang-option" aria-pressed="false" aria-disabled="true">中文</button>
        <button type="button" data-lang="jp" lang="ja" class="lang-option" aria-pressed="false" aria-disabled="true">日本語</button>
      `;

      // Languages this page exists in become links; the rest stay unavailable.
      if (translatedPages.includes(pageName)) {
        const versions = [["en", "en", ""], ["zh", "zh-Hans", "zh/"], ["jp", "ja", "ja/"]];

        versions.forEach(function ([key, lang, folder]) {
          const isCurrent = lang.slice(0, 2) === pageLang;
          const option = langOptions.querySelector(`[data-lang="${key}"]`);
          const link = document.createElement("a");

          link.className = "lang-option" + (isCurrent ? " active" : "");
          link.dataset.lang = key;
          link.lang = lang;
          link.hreflang = lang;
          link.href = siteRoot + folder + pageName;
          link.textContent = option.textContent;

          if (isCurrent) {
            link.setAttribute("aria-current", "true");
          }

          option.replaceWith(link);
        });
      }

      dropdown.appendChild(langOptions);
    }

    const setLanguageOpen = function (open, returnFocus) {
      dropdown.classList.toggle("active", open);

      if (toggle) {
        toggle.setAttribute("aria-expanded", String(open));

        if (!open && returnFocus) {
          toggle.focus();
        }
      }
    };

    if (toggle) {
      toggle.addEventListener("click", function (event) {
        event.stopPropagation();
        setLanguageOpen(!dropdown.classList.contains("active"), false);
      });
    }

    langOptions.addEventListener("click", function (event) {
      const option = event.target.closest(".lang-option:not([aria-disabled=\"true\"])");

      if (option) {
        // Already on this language: just close the menu.
        if (option.hasAttribute("aria-current")) {
          event.preventDefault();
        } else if (option.href) {
          // Keep the section or the selected Craft filter.
          option.hash = window.location.hash;
        }

        setLanguageOpen(false, true);
      }
    });

    // On document, because Safari does not focus a button when it is clicked.
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && dropdown.classList.contains("active")) {
        setLanguageOpen(false, true);
      }
    });

    dropdown.addEventListener("focusout", function (event) {
      if (event.relatedTarget && !dropdown.contains(event.relatedTarget)) {
        setLanguageOpen(false, false);
      }
    });

    document.addEventListener("click", function (event) {
      if (!dropdown.contains(event.target)) {
        setLanguageOpen(false, false);
      }
    });
  }


  /* =======================================================
     MOBILE HAMBURGER MENU
     Real button with aria-expanded. Opening by keyboard moves
     focus to the first link; Escape closes and restores focus.
  ======================================================= */

  const hamburger = document.querySelector(".hamburger");
  const navMenu = document.querySelector(".nav-menu");

  if (hamburger && navMenu) {
    const setMenuOpen = function (open, returnFocus) {
      navMenu.classList.toggle("active", open);
      hamburger.setAttribute("aria-expanded", String(open));

      if (!open && returnFocus) {
        hamburger.focus();
      }
    };

    hamburger.addEventListener("click", function (event) {
      const open = !navMenu.classList.contains("active");

      setMenuOpen(open, false);

      // detail === 0 means the click came from the keyboard.
      if (open && event.detail === 0) {
        const firstLink = navMenu.querySelector("a");

        if (firstLink) {
          firstLink.focus();
        }
      }
    });

    navMenu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        setMenuOpen(false, false);
      });
    });

    // The language menu opens over this one, so only one stays open at a time.
    const languageToggle = document.querySelector(".language-toggle");

    if (languageToggle) {
      languageToggle.addEventListener("click", function () {
        setMenuOpen(false, false);
      });
    }

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && navMenu.classList.contains("active")) {
        setMenuOpen(false, true);
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 768 && navMenu.classList.contains("active")) {
        setMenuOpen(false, false);
      }
    });
  }


  /* =======================================================
     AUTOPLAY VIDEO
     Videos marked data-autoplay start only while on screen and
     pause when scrolled away, so off-screen media costs no
     bandwidth or CPU. A viewer's own pause is remembered, and
     viewers who prefer reduced motion get a paused video with
     native controls instead.
     (The Craft gallery manages its own videos in craft.js.)
  ======================================================= */

  const autoVideos = document.querySelectorAll("video[data-autoplay]");

  if (autoVideos.length) {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const autoPause = function (video) {
      if (!video.paused) {
        video.dataset.autoPause = "1";
        video.pause();
      }
    };

    const autoPlay = function (video) {
      if (motionQuery.matches || video.dataset.userPaused === "1") return;

      video.dataset.autoPlay = "1";
      video.play().catch(function () {});
    };

    autoVideos.forEach(function (video) {
      video.setAttribute("controls", "");

      video.addEventListener("pause", function () {
        if (video.dataset.autoPause === "1") {
          delete video.dataset.autoPause;
        } else {
          video.dataset.userPaused = "1";
        }
      });

      video.addEventListener("play", function () {
        if (video.dataset.autoPlay === "1") {
          delete video.dataset.autoPlay;
        } else {
          delete video.dataset.userPaused;
        }
      });
    });

    if ("IntersectionObserver" in window) {
      const videoObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting && !document.hidden) {
              autoPlay(entry.target);
            } else {
              autoPause(entry.target);
            }
          });
        },
        { threshold: 0.35 }
      );

      /* data-autoplay="solo": only one of these plays at a time, the one most
         in view, or the one the viewer started while it stays on screen. */
      const soloVideos = [];
      const soloRatio = new Map();
      let soloChosen = null;

      const soloUpdate = function () {
        let best = soloChosen;

        if (!best || soloRatio.get(best) < 0.35) {
          soloChosen = null;
          best = null;
          soloVideos.forEach(function (video) {
            const ratio = soloRatio.get(video);
            if (ratio >= 0.35 && (!best || ratio > soloRatio.get(best))) best = video;
          });
        }

        soloVideos.forEach(function (video) {
          if (video !== best) autoPause(video);
        });

        if (best && best.paused && !document.hidden) autoPlay(best);
      };

      const soloObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            soloRatio.set(entry.target, entry.intersectionRatio);
          });
          soloUpdate();
        },
        { threshold: [0, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1] }
      );

      autoVideos.forEach(function (video) {
        if (video.dataset.autoplay !== "solo") {
          videoObserver.observe(video);
          return;
        }

        soloVideos.push(video);
        soloRatio.set(video, 0);
        soloObserver.observe(video);

        // Runs before the listener above clears the autoPlay mark
        video.addEventListener("play", function () {
          if (video.dataset.autoPlay === "1") return;
          soloChosen = video;
          soloVideos.forEach(function (other) {
            if (other !== video) autoPause(other);
          });
        }, true);
      });
    } else {
      autoVideos.forEach(function (video) {
        if (video.dataset.autoplay !== "solo") autoPlay(video);
      });
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        autoVideos.forEach(autoPause);
      }
    });

    if (motionQuery.addEventListener) {
      motionQuery.addEventListener("change", function () {
        if (motionQuery.matches) {
          autoVideos.forEach(autoPause);
        }
      });
    }
  }


  /* =======================================================
     AMBIENT VIDEO
     Short silent animations without native controls. All kinds pause
     off screen, and with reduced motion the poster image stays.
     Once (BNU hero): <video data-ambient data-stop-at="2" …>
       Plays when first on screen, then stays on the frame at
       data-stop-at (seconds; default: the last frame). Replays when a
       mouse enters its .case-replay button, or the button is pressed.
     Repeating (BNU card): <video data-ambient data-hold-for="3" …>
       Holds the last frame for data-hold-for seconds, then starts
       again.
     Seamless (YNYG card): <video data-ambient loop …>
       Loops natively, with no hold.
  ======================================================= */

  document.querySelectorAll("video[data-ambient]").forEach(function (video) {
    const stopAt = parseFloat(video.dataset.stopAt) || Infinity;
    const button = video.closest(".case-replay");
    const holdFor = (parseFloat(video.dataset.holdFor) || 0) * 1000;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let onScreen = !("IntersectionObserver" in window);
    let finished = false;
    let holdTimer = 0;
    let frame = 0;

    const canRun = function () {
      return onScreen && !document.hidden && !reducedMotion.matches;
    };

    const stop = function () {
      clearTimeout(holdTimer);
      holdTimer = 0;
      cancelAnimationFrame(frame);
      video.pause();
    };

    // The last frame stays visible until the first one is ready to show
    const hold = function () {
      holdTimer = setTimeout(replay, holdFor);
    };

    const watch = function () {
      if (video.currentTime >= stopAt || video.ended) {
        finished = true;
        stop();
        if (holdFor) hold();
      } else {
        frame = requestAnimationFrame(watch);
      }
    };

    const play = function () {
      cancelAnimationFrame(frame);
      video.play().catch(function () {
        // Autoplay blocked (e.g. low power mode): the poster stays
        if (video.paused) cancelAnimationFrame(frame);
      });
      if (!video.loop) frame = requestAnimationFrame(watch);
    };

    const update = function () {
      if (button) button.disabled = reducedMotion.matches;

      if (!canRun()) stop();
      else if (finished && holdFor && !holdTimer) hold();
      else if (!finished && video.paused) play();
    };

    // Ignored while playing, so entering or clicking again never cuts it short
    const replay = function () {
      if (!canRun() || !(video.paused || video.ended)) return;
      clearTimeout(holdTimer);
      holdTimer = 0;
      if (finished) video.currentTime = 0;
      finished = false;
      play();
    };

    if (button) {
      button.addEventListener("click", replay);
      button.addEventListener("pointerenter", function (event) {
        if (event.pointerType !== "touch") replay();
      });
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entries) {
          onScreen = entries[entries.length - 1].intersectionRatio >= 0.35;
          update();
        },
        { threshold: 0.35 }
      ).observe(video);
    }

    update();
    document.addEventListener("visibilitychange", update);

    if (reducedMotion.addEventListener) {
      reducedMotion.addEventListener("change", function () {
        finished = false;
        update();
        if (reducedMotion.matches) video.load(); // back to the poster image
      });
    }
  });


  /* =======================================================
     HOMEPAGE SUBTITLE DELAY
  ======================================================= */

  const subtitle = document.getElementById("subtitle");

  if (subtitle) {
    setTimeout(function () {
      subtitle.classList.add("visible");
    }, 800);
  }


  /* =======================================================
     HOMEPAGE SCROLL DOWN ARROW
  ======================================================= */

  const scrollDownArrow = document.getElementById("scrollDownArrow");
  const firstProject = document.querySelector(".project-preview");

  if (scrollDownArrow && firstProject) {
    scrollDownArrow.addEventListener("click", function () {
      firstProject.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }


  /* =======================================================
     SMART CASE STUDY BACK NAVIGATION

     Automatically return to the matching project
     preview on the homepage.
  ======================================================= */

  const backLink = document.querySelector(".case-sidebar-back");

  if (backLink) {
    const projectDestinations = {
      "abg.html": {
        id: "project-ynyg",
        name: "YNYG Post-Purchase"
      },

      "abg2b.html": {
        id: "project-wholesale",
        name: "YNYG Wholesale"
      },

      "bnu.html": {
        id: "project-bnu",
        name: "BNU"
      },

      "stylist.html": {
        id: "project-stylist",
        name: "Virtual Stylist"
      }
    };

    const currentPage = window.location.pathname
      .split("/")
      .pop()
      .toLowerCase();

    // Case studies are in English only, so return to the homepage in the language
    // the visitor came from.
    const homepage = siteRoot + caseStudyOrigin() + "index.html";

    if (["mosquito.html", "explorear.html"].includes(currentPage)) {
      backLink.href = homepage + "#creative-tech";
    }

    const destination = projectDestinations[currentPage];

    if (destination) {
      backLink.href = homepage + "#" + destination.id;

      backLink.setAttribute(
        "aria-label",
        "Back to " + destination.name + " project preview"
      );
    }
  }


  /* =======================================================
     SCROLL REVEAL
  ======================================================= */

  const revealElements = document.querySelectorAll(
    ".hidden-left, .hidden-up"
  );

  /* Reveals are released once the hero's entrance is well under way, not when it has fully
     finished: waiting for the last frames of a 0.9s fade left already-visible project content
     empty. "Under way" is read from the animation itself (its real progress), not a timer. */
  const HERO_RELEASE = 0.35;           // fraction of the hero's own fadeIn that must be played

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  const heroReady = new Promise(function (resolve) {
    const hero = document.getElementById("home");

    if (!hero || reducedMotion || !hero.getAnimations) {
      resolve();
      return;
    }

    const running = hero.getAnimations().filter(function (animation) {
      return animation.playState !== "finished";
    });

    if (!running.length) {
      resolve();
      return;
    }

    const animation = running[0];

    animation.finished.then(resolve, resolve);        // safety net: always released at the end

    (function check() {
      const progress = animation.effect
        ? animation.effect.getComputedTiming().progress
        : 1;

      if (animation.playState === "finished" || (progress !== null && progress >= HERO_RELEASE)) {
        resolve();
      } else {
        requestAnimationFrame(check);
      }
    })();
  });

  function showWhenHeroDone(element) {
    heroReady.then(function () {
      element.classList.add("show");

      // The filter bar and the first project reveal as one sequence (bar first, project
      // after the short CSS stagger), so the first project is not left waiting for its own
      // intersection while the bar is already on screen.
      if (element.classList.contains("work-filter-bar")) {
        let first = element.nextElementSibling;
        if (first && first.classList.contains("project-grid")) first = first.firstElementChild;
        if (first && first.classList.contains("project-preview")) {
          first
            .querySelectorAll(".hidden-left, .hidden-up")
            .forEach(function (item) {
              item.classList.add("show");
            });
        }
      }
    });
  }

  if (revealElements.length > 0) {
    if (!("IntersectionObserver" in window) || reducedMotion) {
      revealElements.forEach(function (element) {
        element.classList.add("show");
      });
    } else {
      const revealObserver = new IntersectionObserver(
        function (entries, observer) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              showWhenHeroDone(entry.target);
              observer.unobserve(entry.target);   // once only: switching filters never replays it
            }
          });
        },
        {
          root: null,
          rootMargin: "0px 0px 25% 0px",   // start revealing while the section is still approaching
          threshold: 0
        }
      );

      revealElements.forEach(function (element) {
        revealObserver.observe(element);
      });
    }
  }


  /* =======================================================
     SCROLL TO TOP
  ======================================================= */

  const scrollTopArrow = document.getElementById("scrollTopArrow");

  if (scrollTopArrow) {
    scrollTopArrow.addEventListener("click", function () {
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  }


  /* =======================================================
     CASE STUDY SIDEBAR
     Automatically generated from section headings.
  ======================================================= */

  const sidebar = document.querySelector(".case-sidebar");
  const linkHost = document.getElementById("caseSidebarLinks");
  const caseStudy = document.querySelector("main.case-study");

  // Homepage and non-case-study pages are unaffected.
  if (!sidebar || !linkHost || !caseStudy) {
    return;
  }

  const sections = Array.from(
    caseStudy.querySelectorAll(".case-hero, .case-section")
  ).filter(function (section) {
    return (
      section.classList.contains("case-hero") ||
      section.querySelector("h2.case-section-title")
    );
  });


  /* =======================================================
     GENERATE UNIQUE SECTION IDS
  ======================================================= */

  const usedIds = new Set(
    Array.from(document.querySelectorAll("[id]"), function (el) {
      return el.id;
    })
  );

  const navItems = sections.map(function (section, index) {
    const heading = section.querySelector("h2.case-section-title");

    let label = section.dataset.navLabel;

    if (!label) {
      label = heading
        ? heading.textContent.trim()
        : "Overview";
    }

    if (!section.id) {
      const slug =
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") ||
        "section-" + (index + 1);

      let candidate = slug;
      let suffix = 2;

      while (usedIds.has(candidate)) {
        candidate = slug + "-" + suffix;
        suffix++;
      }

      section.id = candidate;
      usedIds.add(candidate);
    }

    const link = document.createElement("a");

    link.className = "case-sidebar-link";
    link.href = "#" + section.id;
    link.textContent = label;

    linkHost.appendChild(link);

    return {
      section: section,
      link: link
    };
  });


  /* =======================================================
     SCROLL ALIGNMENT + ACTIVE SECTION HIGHLIGHT
     One reference line drives both: a section is "reached" when its heading
     sits on the line, and clicking a link scrolls its heading exactly onto
     that line. (Previously the CSS anchor offset landed sections at 206px
     while the highlight switched at 155px, so the previous link stayed lit.)
  ======================================================= */

  const navReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const siteHeader = document.querySelector("header");
  const GAP = 28;                       // breathing room between the fixed header and the heading
  const TOLERANCE = 4;                  // px of slack so a section scrolled to the line counts as reached

  function lineY() {
    const h = siteHeader ? siteHeader.getBoundingClientRect().bottom : 0;
    return Math.max(0, h) + GAP;
  }

  // Document-space y of the element that must sit on the line: the section's heading
  // (the hero has none, so its own top).
  function anchorY(item) {
    const el = item.section.querySelector("h2.case-section-title") || item.section;
    return el.getBoundingClientRect().top + window.scrollY;
  }

  function maxScroll() {
    return document.documentElement.scrollHeight - window.innerHeight;
  }

  function targetScroll(item, index) {
    if (index === 0) return 0;
    return Math.max(0, Math.min(maxScroll(), Math.round(anchorY(item) - lineY())));
  }

  let ticking = false;
  let lockedIndex = -1;                 // set by a click until the user scrolls manually
  let lockTarget = 0;
  let idleTimer = 0;

  function setCurrent(currentIndex) {
    navItems.forEach(function (item, index) {
      if (index === currentIndex) {
        item.link.setAttribute("aria-current", "location");
      } else {
        item.link.removeAttribute("aria-current");
      }
    });
  }

  function updateActiveSection() {
    ticking = false;
    if (!navItems.length) return;

    if (lockedIndex >= 0) {
      setCurrent(lockedIndex);
      return;
    }

    const line = window.scrollY + lineY() + TOLERANCE;
    let currentIndex = 0;

    navItems.forEach(function (item, index) {
      if (index > 0 && anchorY(item) <= line) currentIndex = index;
    });

    if (window.scrollY >= maxScroll() - 8) {
      currentIndex = navItems.length - 1;
    }

    setCurrent(currentIndex);
  }

  function requestActiveUpdate() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(updateActiveSection);
    }
  }

  function unlock() {
    if (lockedIndex < 0) return;
    lockedIndex = -1;
    requestActiveUpdate();
  }

  function goTo(index, smooth) {
    lockedIndex = index;
    lockTarget = targetScroll(navItems[index], index);
    setCurrent(index);                  // highlight immediately, before the scroll starts
    window.scrollTo({
      top: lockTarget,
      behavior: smooth && !navReducedMotion.matches ? "smooth" : "auto"
    });
  }

  // The click lock ends when the user takes over scrolling (wheel, touch, keys)...
  ["wheel", "touchstart", "keydown"].forEach(function (type) {
    window.addEventListener(type, unlock, { passive: true });
  });

  // ...or when the programmatic scroll has arrived (then the line already agrees with the click).
  window.addEventListener("scroll", function () {
    requestActiveUpdate();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (lockedIndex >= 0 && Math.abs(window.scrollY - lockTarget) <= 2) unlock();
    }, 140);
  }, { passive: true });

  window.addEventListener("resize", requestActiveUpdate);

  navItems.forEach(function (item, index) {
    item.link.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      goTo(index, true);
      if (history.pushState) history.pushState(null, "", "#" + item.section.id);
    });
  });

  updateActiveSection();


  /* =======================================================
     DIRECT ANCHOR LINKS (same alignment as a sidebar click, applied instantly)
  ======================================================= */

  if (window.location.hash) {
    let hash = window.location.hash.slice(1);

    try {
      hash = decodeURIComponent(hash);
    } catch (error) {
      // Keep original hash if decoding fails.
    }

    const hashIndex = navItems.findIndex(function (item) {
      return item.section.id === hash;
    });
    const target = document.getElementById(hash);

    if (hashIndex >= 0) {
      window.requestAnimationFrame(function () {
        goTo(hashIndex, false);
      });
    } else if (target) {
      window.requestAnimationFrame(function () {
        target.scrollIntoView({
          block: "start"
        });

        updateActiveSection();
      });
    }
  }

});



/* =========================================================
   NAVBAR — AUTOMATIC ACTIVE TAB
========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  const currentPage =
    window.location.pathname.split("/").pop() || "index.html";

  const workPages = [
    "index.html",
    "stylist.html",
    "abg.html",
    "abg2b.html",
    "bnu.html",
    "bytedance.html"
  ];

  let activePage = currentPage;

  if (workPages.includes(currentPage)) {
    activePage = "index.html";
  }

  document.querySelectorAll(".nav-menu a").forEach(link => {
    const linkPage =
      new URL(link.href, window.location.href)
        .pathname.split("/").pop();

    const isActive = linkPage === activePage;

    link.classList.toggle("active", isActive);

    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
});


/* ==========================================
   MERIENDA HOVER — AVATAR CURSOR
========================================== */

document.addEventListener("DOMContentLoaded", () => {
  const hoverTargets = document.querySelectorAll(".rock-hover-target");

  if (!hoverTargets.length) return;

  const avatarCursor = document.createElement("img");
  avatarCursor.src = siteRoot + "assets/avatar-160.png";
  avatarCursor.alt = "";
  avatarCursor.className = "rock-avatar-cursor";
  avatarCursor.setAttribute("aria-hidden", "true");

  document.body.appendChild(avatarCursor);

  const moveCursor = (event) => {
    avatarCursor.style.left = `${event.clientX}px`;
    avatarCursor.style.top = `${event.clientY}px`;
  };

  hoverTargets.forEach((target) => {
    target.addEventListener("mouseenter", (event) => {
      avatarCursor.classList.add("is-visible");
      moveCursor(event);
    });

    target.addEventListener("mousemove", moveCursor);

    target.addEventListener("mouseleave", () => {
      avatarCursor.classList.remove("is-visible");
    });
  });

  document.addEventListener("mouseleave", () => {
    avatarCursor.classList.remove("is-visible");
  });

  window.addEventListener("blur", () => {
    avatarCursor.classList.remove("is-visible");
  });
});