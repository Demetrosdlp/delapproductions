/* Delap Productions — header, menu mobile, vidéos, filtres, fenêtre vidéo */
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

    cardVideos.forEach(function (v) {
      v.muted = true;
      if (canIO) { nearIO.observe(v); visIO.observe(v); }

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

  /* ---------- Fenêtre vidéo ---------- */
  var modal = doc.getElementById("player");
  if (!modal || typeof modal.showModal !== "function") return;

  var mMedia = modal.querySelector(".modal__media");
  var mTitle = modal.querySelector(".modal__title");
  var mInsta = modal.querySelector(".modal__insta");
  var mClose = modal.querySelector(".modal__close");
  var fields = ["client", "prod", "role", "year"];
  var opener = null;

  function el(tag, attrs) {
    var n = doc.createElement(tag);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]);
    return n;
  }

  function openModal(data, from) {
    opener = from || doc.activeElement;
    mMedia.innerHTML = "";

    if (data.video) {
      var v = el("video", { controls: "", playsinline: "", autoplay: "", preload: "auto", poster: data.poster || null });
      v.src = data.video;
      mMedia.appendChild(v);
    } else if (data.preview) {
      var pv = el("video", { controls: "", playsinline: "", autoplay: "", loop: "", muted: "", preload: "auto", poster: data.poster || null });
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
    else { mInsta.hidden = true; mInsta.removeAttribute("href"); }

    // on coupe les aperçus de la page pendant la lecture
    cardVideos.forEach(function (cv) { cv.pause(); });
    if (heroVideo) heroVideo.pause();

    html.classList.add("is-locked");
    modal.showModal();
    mClose.focus();
    var mv = mMedia.querySelector("video");
    if (mv) safePlay(mv);
  }

  function teardown() {
    var mv = mMedia.querySelector("video");
    if (mv) { mv.pause(); mv.removeAttribute("src"); mv.load(); }
    mMedia.innerHTML = "";
    html.classList.remove("is-locked");
    if (opener && opener.focus) opener.focus();
    opener = null;
    if (heroVideo && !noAutoplay()) safePlay(heroVideo);
    cardVideos.forEach(function (cv) { if (cv._visible && !noAutoplay()) safePlay(cv); });
  }

  function closeModal() { if (modal.open) modal.close(); }

  modal.addEventListener("close", teardown);
  mClose.addEventListener("click", closeModal);
  // clic à l'extérieur de la vidéo et des infos
  modal.addEventListener("click", function (e) {
    if (e.target === modal || e.target.classList.contains("modal__stage")) closeModal();
  });
  // focus piégé (en plus de l'inertie native de <dialog>)
  modal.addEventListener("keydown", function (e) {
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
    return { title: d.title, client: d.client, prod: d.prod, role: d.role, year: d.year,
             insta: d.insta, poster: d.poster, preview: d.preview, video: d.video };
  }

  doc.addEventListener("click", function (e) {
    var t = e.target.closest("[data-player]");
    if (!t) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // ouvrir dans un onglet reste possible
    e.preventDefault();
    openModal(dataFrom(t), t);
  });
})();
