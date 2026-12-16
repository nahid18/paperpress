/**
 * Inline scripts for the responsive Table of Contents rail:
 * - Wide (>= 1120px): docked left rail (open by default >= 1400px).
 * - Medium (900px < width < 1120px): slide-over drawer from a 28px edge strip.
 * - Narrow (<= 900px): compact sticky top bar with current-section indicator.
 */

export const TOC_BREAKPOINTS = {
  dock: "screen and (width >= 1120px)",
  wide: "screen and (width >= 1400px)",
  drawer: "screen and (900px < width < 1120px)",
  bar: "screen and (width <= 900px)",
  keyPrefix: "paperpress-toc:",
} as const;

export function getContentsHeadScript(): string {
  const opts = JSON.stringify({
    dock: TOC_BREAKPOINTS.dock,
    wide: TOC_BREAKPOINTS.wide,
    keyPrefix: TOC_BREAKPOINTS.keyPrefix,
  });
  return `(function tocHead(o) {
  var root = document.documentElement;
  root.setAttribute("data-pp-toc-js", "");
  if (!matchMedia(o.dock).matches) return;
  var stored = null;
  try {
    stored = localStorage.getItem(o.keyPrefix + location.pathname.replace(/\\/index\\.html$/, "/"));
  } catch (e) {}
  if (stored ? stored === "open" : matchMedia(o.wide).matches) {
    root.setAttribute("data-pp-toc-open", "");
  }
})(${opts});`;
}

export function getContentsClientScript(): string {
  const opts = JSON.stringify(TOC_BREAKPOINTS);
  return `(function tocClient(o) {
  var root = document.documentElement;
  var nav = document.getElementById("pp-toc");
  var list = document.getElementById("pp-toc-list");
  var toggle = nav && nav.querySelector(".pp-toc-toggle");
  var barBtn = nav && nav.querySelector(".pp-toc-bar");
  var ticksBox = nav && nav.querySelector(".pp-toc-ticks");
  if (!nav || !list || !toggle) return;

  var mqDock = matchMedia(o.dock);
  var mqWide = matchMedia(o.wide);
  var mqBar = matchMedia(o.bar);
  var storeKey = o.keyPrefix + location.pathname.replace(/\\/index\\.html$/, "/");

  var items = [];
  var byLink = new Map();
  list.querySelectorAll("a.pp-toc-link").forEach(function (a) {
    var href = a.getAttribute("href") || "";
    if (!href.startsWith("#")) return;
    var id = href.slice(1);
    var el = id === "top" ? document.body : document.getElementById(id);
    if (!el) return;
    var li = a.closest("li");
    var tick = ticksBox ? ticksBox.querySelector('a[href="' + href + '"]') : null;
    var it = { a: a, li: li, el: el, id: id, tick: tick, depth: Number(li && li.dataset.depth || 1) };
    items.push(it);
    byLink.set(a, it);
  });

  function isOpen() { return root.hasAttribute("data-pp-toc-open"); }
  function transient() { return !mqDock.matches; }
  function setOpen(open, persist) {
    if (open) root.setAttribute("data-pp-toc-open", "");
    else root.removeAttribute("data-pp-toc-open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("title", open ? "Hide contents" : "Show contents");
    if (barBtn) barBtn.setAttribute("aria-expanded", String(open));
    if (persist && mqDock.matches) {
      try { localStorage.setItem(storeKey, open ? "open" : "closed"); } catch (e) {}
    }
  }
  function settled() {
    if (!mqDock.matches) return false;
    var stored = null;
    try { stored = localStorage.getItem(storeKey); } catch (e) {}
    return stored ? stored === "open" : mqWide.matches;
  }

  toggle.addEventListener("click", function () { setOpen(!isOpen(), true); });
  if (barBtn) barBtn.addEventListener("click", function () { setOpen(!isOpen(), false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen() && transient()) setOpen(false, false);
  });
  document.addEventListener("click", function (e) {
    if (isOpen() && transient() && !nav.contains(e.target)) setOpen(false, false);
  });

  var current = null;
  var pinned = null;
  var settleTimer = 0;
  var raf = 0;

  var barNum = nav.querySelector(".pp-toc-bar-num");
  var barTitle = nav.querySelector(".pp-toc-bar-title");
  var reading = nav.querySelector(".pp-toc-reading");

  function pick() {
    if (!items.length) return null;
    var threshold = Math.max(96, window.innerHeight * 0.28);
    var best = items[0];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.id === "top") {
        if (window.scrollY < 120) best = it;
        continue;
      }
      if (it.el.getBoundingClientRect().top <= threshold) best = it;
      else break;
    }
    return best;
  }

  function apply(it) {
    if (it === current) return;
    current = it;
    items.forEach(function (x) {
      var active = x === it;
      x.a.classList.toggle("is-current", active);
      x.a.setAttribute("aria-current", active ? "location" : "false");
      if (x.tick) x.tick.classList.toggle("is-current", active);
      if (x.li) x.li.classList.remove("is-branch");
    });
    if (it && it.li) {
      var p = it.li;
      while (p && p !== list) {
        if (p.tagName === "LI") p.classList.add("is-branch");
        p = p.parentElement;
      }
    }
    if (it && barNum && barTitle && barBtn) {
      var numEl = it.a.querySelector(".pp-toc-num");
      var textEl = it.a.querySelector(".pp-toc-text");
      barNum.textContent = numEl ? numEl.textContent : "";
      barTitle.textContent = textEl ? textEl.textContent : "";
      barBtn.setAttribute("aria-label", "Contents: " + (it.a.dataset.label || ""));
      if (reading) reading.classList.toggle("is-top", it.id === "top");
    }
    if (it && isOpen() && list.clientHeight) {
      var b = list.getBoundingClientRect();
      var t = it.a.getBoundingClientRect();
      if (t.top < b.top + 24) list.scrollTop -= b.top + 24 - t.top;
      else if (t.bottom > b.bottom - 24) list.scrollTop += t.bottom - (b.bottom - 24);
    }
  }

  function syncBar() {
    if (!mqBar.matches) {
      root.removeAttribute("data-pp-toc-scrolled");
      return;
    }
    if (window.scrollY > 180) root.setAttribute("data-pp-toc-scrolled", "");
    else root.removeAttribute("data-pp-toc-scrolled");
  }

  function schedule() {
    syncBar();
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      if (!pinned) apply(pick());
    });
  }

  function unpin() {
    if (!pinned) return;
    var it = pinned;
    pinned = null;
    clearTimeout(settleTimer);
    var top = it.el.getBoundingClientRect().top;
    apply(top >= 0 && top < window.innerHeight ? it : pick());
  }

  function settleSoon() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(unpin, 160);
  }

  nav.addEventListener("click", function (e) {
    var a = e.target.closest("a.pp-toc-link");
    var it = a ? byLink.get(a) : null;
    if (!it) return;
    pinned = it;
    apply(it);
    settleSoon();
    if (transient() && !it.li.querySelector(":scope > ol")) setOpen(false, false);
  });

  window.addEventListener("scroll", function () {
    if (pinned) settleSoon();
    else schedule();
  }, { passive: true });
  ["wheel", "touchstart", "keydown"].forEach(function (ev) {
    window.addEventListener(ev, unpin, { passive: true });
  });
  window.addEventListener("resize", function () {
    setOpen(settled(), false);
    schedule();
  }, { passive: true });

  var paper = document.querySelector(".pp-paper");
  if (paper && "ResizeObserver" in window) {
    new ResizeObserver(schedule).observe(paper);
  }

  var ready = function () {
    schedule();
    requestAnimationFrame(function () { root.setAttribute("data-pp-toc-ready", ""); });
  };
  if (document.readyState === "complete") ready();
  else window.addEventListener("load", ready);

  setOpen(settled(), false);
  apply(pick());
  syncBar();
})(${opts});`;
}
