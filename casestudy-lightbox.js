/* Reusable case-study image lightbox.
   Usage: wrap an <img> in
     <button type="button" class="case-zoomable" data-lightbox
             aria-label="View larger: …"><img …></button>
   Optional: data-lightbox-src="large.webp" for a higher-res file.
   Close: click the image, click the backdrop, Esc, or the × button. */
(function () {
  const triggers = document.querySelectorAll("[data-lightbox]");
  if (!triggers.length) return;

  let overlay, scroller, img, btnClose, opener, lastFocus;

  function build() {
    overlay = document.createElement("div");
    overlay.className = "case-lightbox";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Image viewer");
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="case-lightbox-toolbar">' +
        '<button type="button" class="case-lightbox-btn" data-act="close" aria-label="Close image viewer">×</button>' +
      "</div>" +
      '<div class="case-lightbox-scroll"><img class="case-lightbox-img" alt=""></div>';
    document.body.appendChild(overlay);

    scroller = overlay.querySelector(".case-lightbox-scroll");
    img = overlay.querySelector(".case-lightbox-img");
    btnClose = overlay.querySelector('[data-act="close"]');

    btnClose.addEventListener("click", close);

    // Click on the backdrop (not the image or toolbar) closes
    scroller.addEventListener("click", function (e) {
      if (e.target === scroller) close();
    });

    // Clicking the enlarged image closes the viewer
    img.addEventListener("click", close);

    overlay.addEventListener("keydown", onKey);
    window.addEventListener("resize", function () {
      if (!overlay.hidden) applySize();
    });
  }

  function fitWidth() {
    const ratio = img.naturalWidth && img.naturalHeight
      ? img.naturalWidth / img.naturalHeight : 1.5;
    const maxW = window.innerWidth * 0.94;
    const maxH = window.innerHeight * 0.84;
    // Tall page screenshots would shrink to a sliver if fitted to the height:
    // show them at a readable width instead and let the viewer scroll.
    if (ratio < 0.8) return Math.min(maxW, 1000, img.naturalWidth || maxW);
    return Math.min(maxW, maxH * ratio);
  }

  function applySize() {
    img.style.width = Math.round(fitWidth()) + "px";
    img.style.cursor = "zoom-out";
  }

  function onKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }

    if (e.key === "Tab") {
      const f = Array.from(overlay.querySelectorAll("button:not([disabled])"));
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  }

  function open(trigger) {
    if (!overlay) build();
    const thumb = trigger.querySelector("img");
    opener = trigger;
    lastFocus = document.activeElement;

    img.alt = thumb ? thumb.alt : "";
    img.removeAttribute("style");
    img.onload = applySize;
    img.src = trigger.getAttribute("data-lightbox-src") ||
              (thumb ? thumb.currentSrc || thumb.src : "");

    overlay.hidden = false;
    document.documentElement.classList.add("case-lightbox-open");
    scroller.scrollTop = 0;
    scroller.scrollLeft = 0;
    if (img.complete && img.naturalWidth) applySize();
    btnClose.focus();
  }

  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.documentElement.classList.remove("case-lightbox-open");
    const back = opener || lastFocus;
    if (back && back.focus) back.focus();
  }

  triggers.forEach(function (t) {
    t.addEventListener("click", function () { open(t); });
  });
})();
