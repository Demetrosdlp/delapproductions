/* Delap Productions — header, menu mobile, vidéos, filtres, fenêtre projet (vidéos + galerie) */
(function () {
  "use strict";

  var doc = document;
  var html = doc.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var saveData = !!(conn && conn.saveData);
  function noAutoplay() { return reduceMotion.matches || saveData; }

  /* ---------- Header : transparent sur le hero, opaque au scroll ---------- */
  var header = doc.querySelector(".site-header");
  if (header && header.classList.contains("site-header--overlay")) {
    var onScroll = function () { header.classList.toggle("is-scrolled", window.scrollY > 24); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ---------- Menu burger ---------- */
  var burger = doc.querySelector(".burger");
  var nav = doc.getElementById("nav");
  if (burger && nav) {
    var setMenu = function (open, returnFocus) {
      burger.setAttribute("aria-expanded", String(open));
      burger.setAttribute("aria-label", open ? burger.dataset.labelClose : burger.dataset.labelOpen);
      nav.classList.toggle("is-open", open);
      header.classList.toggle("is-open", open);
      html.classList.toggle("is-locked", open);
      if (!open && returnFocus) burger.focus();
    };
    burger.addEventListener("click", function () {
      setMenu(burger.getAttribute("aria-expanded") !== "true");
    });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && burger.getAttribute("aria-expanded") === "true") setMenu(false, true);
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    window.matchMedia("(min-width: 768px)").addEventListener("change", function (m) {
      if (m.matches) setMenu(false);
    });
  }

  /* ---------- Timecode du hero ---------- */
  var tc = doc.querySelector("[data-timecode]");
  if (tc && !reduceMotion.matches) {
    var start = performance.now();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var tick = function () {
      var f = Math.floor((performance.now() - start) / 40); // 25 i/s
      var ff = f % 25, s = Math.floor(f / 25);
      tc.textContent = pad(Math.floor(s / 3600) % 100) + ":" + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60) + ":" + pad(ff);
      tcRaf = requestAnimationFrame(tick);
    };
    var tcRaf = requestAnimationFrame(tick);
    reduceMotion.addEventListener("change", function (m) { if (m.matches) cancelAnimationFrame(tcRaf); });
  }

  /* ---------- Vidéo du hero ---------- */
  var heroVideo = doc.querySelector(".hero__media[data-autoplay]");
  if (heroVideo) {
    var heroSync = function () {
      if (noAutoplay()) { heroVideo.removeAttribute("autoplay"); heroVideo.pause(); }
      else { var p = heroVideo.play(); if (p && p.catch) p.catch(function () {}); }
    };
    heroSync();
    reduceMotion.addEventListener("change", heroSync);
  }

  /* ---------- Année du footer ----------
     (attribut dédié : data-year est aussi porté par les cartes projets) */
  var y = doc.querySelector("[data-current-year]");
  if (y) y.textContent = new Date().getFullYear();

  /* ---------- Vignettes : aperçus qui s'animent ---------- */
  var cardVideos = Array.prototype.slice.call(doc.querySelectorAll(".card video"));

  function safePlay(v) {
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  if (cardVideos.length) {
    var canIO = "IntersectionObserver" in window;

    // 1) préchargement à l'approche de l'écran
    var nearIO = canIO && new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && !noAutoplay()) {
          var v = en.target;
          if (v.preload !== "auto") { v.preload = "auto"; }
          nearIO.unobserve(v);
        }
      });
    }, { rootMargin: "400px 0px" });

    // 2) lecture tant que visible, pause dès que hors écran
    var visIO = canIO && new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        v._visible = en.isIntersecting;
        if (noAutoplay()) return;
        if (en.isIntersecting) safePlay(v); else v.pause();
      });
    }, { threshold: 0.2 });

    // les aperçus démarrent une fois la page chargée (et le navigateur au repos) :
    // ils ne concurrencent pas l'affichage des premières images ni la réactivité
    var startObservers = function () {
      cardVideos.forEach(function (v) { if (canIO) { nearIO.observe(v); visIO.observe(v); } });
    };
    // démarrage à la première interaction (défilement, toucher, souris, clavier) ou au bout de 6 s :
    // la page est réactive avant que les vidéos ne commencent à se décoder
    var started = false;
    var evts = ["scroll", "pointermove", "pointerdown", "touchstart", "keydown", "wheel"];
    var kick = function () {
      if (started) return;
      started = true;
      evts.forEach(function (e) { window.removeEventListener(e, kick, { passive: true }); });
      if ("requestIdleCallback" in window) window.requestIdleCallback(startObservers, { timeout: 800 });
      else setTimeout(startObservers, 50);
    };
    evts.forEach(function (e) { window.addEventListener(e, kick, { passive: true }); });
    setTimeout(kick, 6000);

    cardVideos.forEach(function (v) {
      v.muted = true;
      v.addEventListener("playing", function () { v.classList.add("is-playing"); });

      // survol / focus : lecture si l'autoplay est désactivé (mouvement réduit, économie de données)
      var card = v.closest(".card");
      var hoverOn = function () { if (noAutoplay()) { v.preload = "auto"; safePlay(v); } };
      var hoverOff = function () {
        if (noAutoplay()) { v.pause(); try { v.currentTime = 0; } catch (e) {} }
      };
      card.addEventListener("mouseenter", hoverOn);
      card.addEventListener("mouseleave", hoverOff);
      card.addEventListener("focusin", hoverOn);
      card.addEventListener("focusout", function (e) { if (!card.contains(e.relatedTarget)) hoverOff(); });
    });

    reduceMotion.addEventListener("change", function () {
      cardVideos.forEach(function (v) {
        if (noAutoplay()) v.pause(); else if (v._visible) safePlay(v);
      });
    });

    // onglet masqué : on met tout en pause
    doc.addEventListener("visibilitychange", function () {
      cardVideos.forEach(function (v) {
        if (doc.hidden) v.pause(); else if (v._visible && !noAutoplay()) safePlay(v);
      });
    });
  }

  /* ---------- Filtres (page Projets) ---------- */
  var filterBar = doc.querySelector(".filters");
  if (filterBar) {
    var buttons = filterBar.querySelectorAll(".filter");
    var cards = doc.querySelectorAll(".grid--all .card");
    var count = filterBar.querySelector(".filters__count");
    var applyFilter = function (cat) {
      var n = 0;
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.filter === cat)); });
      cards.forEach(function (c) {
        var show = cat === "ALL" || c.dataset.cat === cat;
        c.hidden = !show;
        if (show) n++;
      });
      if (count) count.textContent = n + " " + (n > 1 ? count.dataset.plural : count.dataset.singular);
    };
    buttons.forEach(function (b) {
      b.addEventListener("click", function () { applyFilter(b.dataset.filter); });
    });
  }

  /* ---------- Fenêtre projet : vidéo(s), galerie photos ---------- */
  var modal = doc.getElementById("player");
  if (!modal || typeof modal.showModal !== "function") return;

  var mMedia = modal.querySelector(".modal__media");
  var mTitle = modal.querySelector(".modal__title");
  var mInsta = modal.querySelector(".modal__insta");
  var mClose = modal.querySelector(".modal__close");
  var mFilms = modal.querySelector(".modal__films");
  var mPhotos = modal.querySelector(".modal__photos");
  var L = modal.dataset;
  var fields = ["client", "agency", "prod", "director", "role", "year", "release"];
  var opener = null;
  var state = null; // { videos, frames, photos, thumbs, poster, preview, vIndex, pIndex, mode }

  var ICON_PREV = '<svg viewBox="0 0 12 20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" d="M10 2L2 10l8 8"/></svg>';
  var ICON_NEXT = '<svg viewBox="0 0 12 20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" d="M2 2l8 8-8 8"/></svg>';

  function el(tag, attrs) {
    var n = doc.createElement(tag);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== "") n.setAttribute(k, attrs[k]);
    return n;
  }
  function list(v) { return v ? v.split("|").filter(function (x) { return x; }) : []; }

  function stopVideo() {
    var mv = mMedia.querySelector("video");
    if (mv) { mv.pause(); mv.removeAttribute("src"); mv.load(); }
  }

  /* --- lecteur vidéo --- */
  function showVideo(i, autoplay) {
    stopVideo();
    state.mode = "video";
    state.vIndex = i;
    mMedia.innerHTML = "";
    mMedia.className = "modal__media";
    var v = el("video", { controls: "", playsinline: "", preload: "auto", poster: state.frames[i] || (i === 0 ? state.poster : "") });
    v.src = state.videos[i];
    mMedia.appendChild(v);
    markCurrent(mFilms, i);
    markCurrent(mPhotos, -1);
    if (autoplay) safePlay(v);
  }

  /* --- galerie photos --- */
  function showPhoto(i, focusNav) {
    var n = state.photos.length;
    i = (i + n) % n;
    if (state.mode !== "gallery") {
      stopVideo();
      state.mode = "gallery";
      mMedia.innerHTML = "";
      mMedia.className = "modal__media modal__media--gallery";
      var g = el("div", { class: "gallery" });
      var img = el("img", { class: "gallery__img", alt: "", decoding: "async" });
      g.appendChild(img);
      if (n > 1) {
        var prev = el("button", { type: "button", class: "gallery__nav gallery__nav--prev", "aria-label": L.lPrev });
        var next = el("button", { type: "button", class: "gallery__nav gallery__nav--next", "aria-label": L.lNext });
        prev.innerHTML = ICON_PREV;
        next.innerHTML = ICON_NEXT;
        prev.addEventListener("click", function () { showPhoto(state.pIndex - 1); });
        next.addEventListener("click", function () { showPhoto(state.pIndex + 1); });
        g.appendChild(prev);
        g.appendChild(next);
      }
      var bar = el("div", { class: "gallery__bar" });
      if (state.videos.length) {
        var back = el("button", { type: "button", class: "gallery__back link-arrow" });
        back.innerHTML = '<span aria-hidden="true">←</span> ' + L.lBack;
        back.addEventListener("click", function () { showVideo(state.vIndex || 0, true); mClose.focus(); });
        bar.appendChild(back);
      }
      bar.appendChild(el("p", { class: "gallery__count", "aria-live": "polite" }));
      g.appendChild(bar);
      swipe(g);
      mMedia.appendChild(g);
    }
    state.pIndex = i;
    var im = mMedia.querySelector(".gallery__img");
    im.removeAttribute("srcset");
    im.src = state.photos[i];
    if (state.thumbs[i] && state.thumbs[i] !== state.photos[i]) {
      im.srcset = state.thumbs[i] + " 800w, " + state.photos[i] + " 1920w";
      im.sizes = "(min-width: 1000px) 1400px, 100vw";
    }
    im.alt = (state.title ? state.title + " — " : "") + L.lPhoto + " " + (i + 1) + " / " + n;
    mMedia.querySelector(".gallery__count").textContent = (i + 1) + " / " + n;
    markCurrent(mPhotos, i);
    markCurrent(mFilms, -1);
    // préchargement des voisines
    [i + 1, i - 1].forEach(function (j) { var k = (j + n) % n; if (k !== i) (new Image()).src = state.photos[k]; });
    if (focusNav) { var nb = mMedia.querySelector(".gallery__nav--next"); if (nb) nb.focus(); }
  }

  function swipe(node) {
    var x0 = null, y0 = 0;
    node.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    node.addEventListener("touchend", function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(state.pIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  /* --- vignettes sous la fenêtre (films / photos) --- */
  function fillThumbs(section, srcs, label, onPick) {
    var ul = section.querySelector(".thumbs");
    ul.innerHTML = "";
    section.hidden = !srcs.length;
    srcs.forEach(function (src, i) {
      var li = el("li");
      var b = el("button", { type: "button", class: "thumbs__btn", "aria-label": label + " " + (i + 1) + " / " + srcs.length });
      if (src) b.appendChild(el("img", { src: src, alt: "", loading: "lazy", decoding: "async" }));
      else b.appendChild(el("span", { class: "thumbs__num" })).textContent = String(i + 1);
      b.addEventListener("click", function () { onPick(i); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }
  function markCurrent(section, i) {
    if (section.hidden) return;
    Array.prototype.forEach.call(section.querySelectorAll(".thumbs__btn"), function (b, j) {
      if (j === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  }

  function openModal(data, from) {
    opener = from || doc.activeElement;
    stopVideo();
    mMedia.innerHTML = "";
    mMedia.className = "modal__media";
    state = {
      title: data.title || "",
      videos: list(data.videos), frames: list(data.frames),
      photos: list(data.photos), thumbs: list(data.thumbs),
      poster: data.poster, vIndex: 0, pIndex: 0, mode: ""
    };
    if (!state.videos.length && data.video) state.videos = [data.video];
    while (state.frames.length < state.videos.length) state.frames.push("");

    // films : liste seulement s'il y en a plusieurs ; photos : vignettes seulement s'il y a aussi une vidéo
    fillThumbs(mFilms, state.videos.length > 1 ? state.frames : [], L.lFilm, function (i) { showVideo(i, true); });
    fillThumbs(mPhotos, state.videos.length ? state.thumbs : [], L.lPhoto, function (i) {
      showPhoto(i, true);
      modal.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
    });

    var start = parseInt(data.start, 10);
    if (state.photos.length && start >= 0) {
      // ouverture depuis une photo précise (galerie de la page projet)
      showPhoto(start, false);
    } else if (state.videos.length) {
      showVideo(0, false);
    } else if (state.photos.length) {
      showPhoto(0, false);
    } else if (data.preview) {
      var pv = el("video", { controls: "", playsinline: "", loop: "", muted: "", preload: "auto", poster: data.poster });
      pv.muted = true;
      pv.src = data.preview;
      mMedia.appendChild(pv);
    } else if (data.poster) {
      mMedia.appendChild(el("img", { src: data.poster, alt: "" }));
    } else {
      var ph = el("div", { class: "modal__placeholder" });
      ph.textContent = data.title || "";
      mMedia.appendChild(ph);
    }

    mTitle.textContent = data.title || "";
    fields.forEach(function (f) {
      var row = modal.querySelector('[data-field="' + f + '"]');
      if (!row) return;
      row.hidden = !data[f];
      row.querySelector("dd").textContent = data[f] || "";
    });
    if (data.insta) { mInsta.hidden = false; mInsta.href = data.insta; }
    else { mInsta.hidden = true; }

    // on coupe les aperçus de la page pendant la lecture
    cardVideos.forEach(function (cv) { cv.pause(); });
    if (heroVideo) heroVideo.pause();

    html.classList.add("is-locked");
    modal.showModal();
    modal.scrollTop = 0;
    mClose.focus();
    var mv = mMedia.querySelector("video");
    if (mv) safePlay(mv);
  }

  function teardown() {
    stopVideo();
    mMedia.innerHTML = "";
    state = null;
    html.classList.remove("is-locked");
    if (opener && opener.focus) opener.focus();
    opener = null;
    if (heroVideo && !noAutoplay()) safePlay(heroVideo);
    cardVideos.forEach(function (cv) { if (cv._visible && !noAutoplay()) safePlay(cv); });
  }

  function closeModal() { if (modal.open) modal.close(); }

  modal.addEventListener("close", teardown);
  mClose.addEventListener("click", closeModal);
  // clic à l'extérieur des médias et des infos
  modal.addEventListener("click", function (e) {
    if (e.target === modal || e.target.classList.contains("modal__stage")) closeModal();
  });
  modal.addEventListener("keydown", function (e) {
    // galerie : flèches du clavier (sauf quand le focus est sur le lecteur vidéo)
    if (state && state.mode === "gallery" && state.photos.length > 1 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      if (e.target.tagName === "VIDEO") return;
      e.preventDefault();
      showPhoto(state.pIndex + (e.key === "ArrowRight" ? 1 : -1));
      return;
    }
    // focus piégé (en plus de l'inertie native de <dialog>)
    if (e.key !== "Tab") return;
    var f = Array.prototype.filter.call(
      modal.querySelectorAll('button, [href], video[controls], [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.hidden && n.offsetParent !== null; }
    );
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  function dataFrom(node) {
    var d = node.dataset;
    return { title: d.title, client: d.client, agency: d.agency, director: d.director, prod: d.prod, role: d.role, year: d.year,
             release: d.release, insta: d.insta, start: d.start,
             poster: d.poster, preview: d.preview, video: d.video,
             videos: d.videos, frames: d.frames, photos: d.photos, thumbs: d.thumbs };
  }

  doc.addEventListener("click", function (e) {
    var t = e.target.closest("[data-player]");
    if (!t) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // ouvrir dans un onglet reste possible
    e.preventDefault();
    openModal(dataFrom(t), t);
  });
})();
