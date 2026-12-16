/**
 * Inline scripts for the responsive Contents rail:
 * - Wide (>= 1120px): docked left rail (open by default >= 1400px), re-centres the paper smoothly.
 * - Medium (900px < width < 1120px): slide-over drawer from a 28px tick-mark edge strip.
 * - Narrow (<= 900px): compact top bar with animated rolling section indicator & dropdown list.
 * - No-JS fallback: tick strip and anchor links still work cleanly.
 */

export const CONTENTS_BREAKPOINTS = {
  dock: "screen and (width >= 1120px)",
  wide: "screen and (width >= 1400px)",
  drawer: "screen and (900px < width < 1120px)",
  bar: "screen and (width <= 900px)",
  keyPrefix: "paperpress-contents:",
} as const;

export function getContentsHeadScript(): string {
  const opts = JSON.stringify({
    dock: CONTENTS_BREAKPOINTS.dock,
    wide: CONTENTS_BREAKPOINTS.wide,
    keyPrefix: CONTENTS_BREAKPOINTS.keyPrefix,
  });
  return `(function contentsHead(o) {
  var root = document.documentElement;
  root.setAttribute("data-press-contents-js", "");
  if (!matchMedia(o.dock).matches) return;
  var stored = null;
  try {
    stored = localStorage.getItem(o.keyPrefix + location.pathname.replace(/\\/index\\.html$/, "/"));
  } catch (e) {}
  if (stored ? stored === "open" : matchMedia(o.wide).matches) {
    root.setAttribute("data-press-contents-open", "");
  }
})(${opts});`;
}

export function getContentsClientScript(): string {
  const opts = JSON.stringify(CONTENTS_BREAKPOINTS);
  return `(function contentsClient(o) {
  var root = document.documentElement;
  var nav = document.getElementById("press-contents");
  var list = document.getElementById("press-contents-list");
  var toggle = nav && nav.querySelector(".press-contents-toggle");
  var barBtn = nav && nav.querySelector(".press-contents-bar");
  var ticksBox = nav && nav.querySelector(".press-contents-ticks");
  if (!nav || !list || !toggle) return;

  var mqDock = matchMedia(o.dock);
  var mqWide = matchMedia(o.wide);
  var mqBar = matchMedia(o.bar);
  var storeKey = o.keyPrefix + location.pathname.replace(/\\/index\\.html$/, "/");

  var items = [];
  var byLink = new Map();
  list.querySelectorAll("a.press-contents-link").forEach(function (a) {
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

  function isOpen() {
    return root.hasAttribute("data-press-contents-open");
  }
  function transient() {
    return !mqDock.matches;
  }
  function setOpen(open, persist) {
    if (open) root.setAttribute("data-press-contents-open", "");
    else root.removeAttribute("data-press-contents-open");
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

  toggle.addEventListener("click", function () {
    setOpen(!isOpen(), true);
  });
  if (barBtn) {
    barBtn.addEventListener("click", function () {
      setOpen(!isOpen(), false);
    });
  }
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

  var barNum = nav.querySelector(".press-contents-bar-num");
  var barTitle = nav.querySelector(".press-contents-bar-title");
  var reading = nav.querySelector(".press-contents-reading");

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
      var top = it.el.getBoundingClientRect().top;
      if (top <= threshold) best = it;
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
      if (x.a) x.a.setAttribute("aria-current", active ? "location" : "false");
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
      var numEl = it.a.querySelector(".press-contents-num");
      var textEl = it.a.querySelector(".press-contents-text");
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
      root.removeAttribute("data-press-contents-scrolled");
      return;
    }
    if (window.scrollY > 180) root.setAttribute("data-press-contents-scrolled", "");
    else root.removeAttribute("data-press-contents-scrolled");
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
    var a = e.target.closest("a.press-contents-link");
    var it = a ? byLink.get(a) : null;
    if (!it) return;
    pinned = it;
    apply(it);
    settleSoon();
    if (transient() && !it.li.querySelector(":scope > ol")) {
      setOpen(false, false);
    }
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

  var paper = document.querySelector(".press-paper");
  if (paper && "ResizeObserver" in window) {
    new ResizeObserver(schedule).observe(paper);
  }

  var ready = function () {
    schedule();
    requestAnimationFrame(function () {
      root.setAttribute("data-press-contents-ready", "");
    });
  };
  if (document.readyState === "complete") ready();
  else window.addEventListener("load", ready);

  setOpen(settled(), false);
  apply(pick());
  syncBar();
})(${opts});`;
}
