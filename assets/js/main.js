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
  var refreshPreviews = function () {};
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
    refreshPreviews = function () {
      if (!started || !canIO) return;
      cardVideos.forEach(function (v) { visIO.unobserve(v); visIO.observe(v); });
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

  /* ---------- Son des vidéos (showreel, vidéos de projet) ----------
     Bouton « Son activé / Son coupé » sur les vidéos qui ont une piste audio.
     Le choix est mémorisé pendant la visite (et dans localStorage si disponible).
     Si le navigateur refuse la lecture sonore (iOS sans geste, règles d'autoplay),
     la vidéo démarre en muet et le bouton passe en « Activer le son ». */
  var SOUND_KEY = "dlp-sound";
  var soundOn = true;
  try { if (window.localStorage.getItem(SOUND_KEY) === "off") soundOn = false; } catch (e) {}
  var LBL = html.lang === "en"
    ? { on: "Sound on", off: "Sound off", enable: "Turn sound on" }
    : { on: "Son activé", off: "Son coupé", enable: "Activer le son" };
  var ICON_SOUND_ON = '<svg viewBox="0 0 24 24" width="20" height="20" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>';
  var ICON_SOUND_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

  function saveSound() { try { window.localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off"); } catch (e) {} }

  function renderSound(s) {
    var on = !s.video.muted;
    var text = s.forced ? LBL.enable : on ? LBL.on : LBL.off;
    s.btn.setAttribute("aria-pressed", String(on));
    s.btn.setAttribute("aria-label", text);
    s.icon.innerHTML = on ? ICON_SOUND_ON : ICON_SOUND_OFF;
    s.text.textContent = text;
    s.btn.classList.toggle("is-on", on);
    s.btn.classList.toggle("is-attention", !!s.forced);
  }

  // bouton son pour une vidéo, placé dans le conteneur (le cadre orange)
  function attachSound(video, container) {
    var btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "sound-toggle";
    btn.innerHTML = '<span class="sound-toggle__icon" aria-hidden="true"></span><span class="sound-toggle__text"></span><span class="sound-toggle__dot" aria-hidden="true"></span>';
    var s = { btn: btn, video: video, icon: btn.firstChild, text: btn.children[1], forced: false };
    btn.addEventListener("click", function () { toggleSound(s); });
    // synchronisé aussi avec le bouton muet des contrôles natifs
    video.addEventListener("volumechange", function () {
      if (s.forced && video.muted) { renderSound(s); return; } // muet imposé par le navigateur : pas un choix
      s.forced = false;
      soundOn = !video.muted;
      saveSound();
      renderSound(s);
    });
    video._sound = s;
    container.appendChild(btn);
    renderSound(s);
    return s;
  }

  function toggleSound(s) {
    var on = s.forced ? true : s.video.muted;
    s.forced = false;
    soundOn = on;
    saveSound();
    // uniquement « muted » : la lecture continue (ou reste en pause) et l'audio reprend à l'endroit exact
    s.video.muted = !on;
    renderSound(s);
  }

  // lecture avec le son choisi ; repli muet si le navigateur bloque la lecture sonore
  function playWithSound(v) {
    var s = v._sound;
    if (!s) { safePlay(v); return; }
    s.forced = false;
    v.muted = !soundOn;
    renderSound(s);
    var p = v.play();
    if (p && p.catch) p.catch(function () {
      if (v.muted) return;
      s.forced = true;
      v.muted = true;
      renderSound(s);
      var p2 = v.play();
      if (p2 && p2.catch) p2.catch(function () {});
    });
  }

  /* ---------- Lecteur maison (showreel, vidéos de projet) ----------
     Clic / tap sur l'image = lecture / pause ; boutons lecture-pause et son indépendants
     (couper le son ne met jamais en pause) ; barre de progression cliquable et glissable ;
     temps écoulé / total ; plein écran ; contrôles masqués après 2,5 s d'inactivité en lecture. */
  var PL = html.lang === "en"
    ? { play: "Play", pause: "Pause", seek: "Seek", fs: "Full screen", exitFs: "Exit full screen", of: "of" }
    : { play: "Lire", pause: "Mettre en pause", seek: "Position de lecture", fs: "Plein écran", exitFs: "Quitter le plein écran", of: "sur" };
  var SVG = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" focusable="false" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' + d + "</svg>"; };
  var I_PLAY = SVG('<path d="M7 4.5v15l12-7.5z"/>');
  var I_PAUSE = SVG('<path d="M8 5v14M16 5v14"/>');
  var I_FS = SVG('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
  var I_FS_EXIT = SVG('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>');
  var fmtTime = function (t) {
    if (!isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    return Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60);
  };

  function buildPlayer(video, hasSound) {
    video.removeAttribute("controls");
    video.controls = false;
    var box = doc.createElement("div");
    box.className = "vp-box";
    video.parentNode.insertBefore(box, video);
    box.appendChild(video);
    var bar = doc.createElement("div");
    bar.className = "vp";
    bar.innerHTML =
      '<div class="vp-progress" role="slider" tabindex="0" aria-label="' + PL.seek + '" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span class="vp-progress__fill"></span></div>' +
      '<div class="vp-row"><button type="button" class="vp-btn vp-play"></button><span class="vp-sound"></span>' +
      '<span class="vp-time" aria-hidden="true">0:00 / 0:00</span>' +
      '<button type="button" class="vp-btn vp-fs" aria-label="' + PL.fs + '">' + I_FS + "</button></div>";
    box.appendChild(bar);
    var bPlay = bar.querySelector(".vp-play"), prog = bar.querySelector(".vp-progress"),
        fill = bar.querySelector(".vp-progress__fill"), time = bar.querySelector(".vp-time"), bFs = bar.querySelector(".vp-fs");
    if (hasSound) attachSound(video, bar.querySelector(".vp-sound"));
    else bar.querySelector(".vp-sound").remove();

    var renderPlay = function () {
      var paused = video.paused;
      bPlay.innerHTML = paused ? I_PLAY : I_PAUSE;
      bPlay.setAttribute("aria-label", paused ? PL.play : PL.pause);
      box.classList.toggle("is-paused", paused);
      if (paused) showControls(); else armIdle();
    };
    var renderTime = function () {
      var d = video.duration || 0, c = video.currentTime || 0;
      fill.style.transform = "scaleX(" + (d ? c / d : 0) + ")";
      time.textContent = fmtTime(c) + " / " + fmtTime(d);
      prog.setAttribute("aria-valuemax", String(Math.round(d)));
      prog.setAttribute("aria-valuenow", String(Math.round(c)));
      prog.setAttribute("aria-valuetext", fmtTime(c) + " " + PL.of + " " + fmtTime(d));
    };
    var toggle = function () { if (video.paused) safePlay(video); else video.pause(); };
    var seekBy = function (s) {
      if (!video.duration) return;
      video.currentTime = Math.min(Math.max(0, video.currentTime + s), video.duration - 0.05);
      renderTime();
      showControls();
    };

    // masquage des contrôles après 2,5 s sans mouvement pendant la lecture
    var idleTimer = null;
    function showControls() {
      box.classList.remove("is-idle");
      armIdle();
    }
    function armIdle() {
      clearTimeout(idleTimer);
      if (video.paused) return;
      idleTimer = setTimeout(function () {
        if (!video.paused && !box.contains(doc.activeElement === video ? null : doc.activeElement)) box.classList.add("is-idle");
      }, 2500);
    }
    ["pointermove", "pointerdown", "touchstart", "focusin"].forEach(function (e) { box.addEventListener(e, showControls, { passive: true }); });

    video.addEventListener("click", function () { toggle(); showControls(); });
    bPlay.addEventListener("click", toggle);
    ["play", "pause", "ended"].forEach(function (e) { video.addEventListener(e, renderPlay); });
    ["timeupdate", "durationchange", "loadedmetadata", "seeked"].forEach(function (e) { video.addEventListener(e, renderTime); });

    // barre de progression : clic et glisser
    var seekTo = function (clientX) {
      var r = prog.getBoundingClientRect();
      var k = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
      if (video.duration) { video.currentTime = k * video.duration; renderTime(); }
    };
    var dragging = false;
    prog.addEventListener("pointerdown", function (e) { dragging = true; prog.setPointerCapture(e.pointerId); seekTo(e.clientX); });
    prog.addEventListener("pointermove", function (e) { if (dragging) seekTo(e.clientX); });
    prog.addEventListener("pointerup", function () { dragging = false; });
    prog.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); seekBy(e.key === "ArrowRight" ? 5 : -5); }
    });

    // plein écran : sur le cadre (contrôles maison conservés) ; iOS : plein écran natif de la vidéo
    var fsEl = function () { return doc.fullscreenElement || doc.webkitFullscreenElement; };
    bFs.addEventListener("click", function () {
      if (fsEl()) { (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); return; }
      if (box.requestFullscreen) box.requestFullscreen().catch(function () {});
      else if (box.webkitRequestFullscreen) box.webkitRequestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    });
    var renderFs = function () {
      var on = fsEl() === box;
      bFs.innerHTML = on ? I_FS_EXIT : I_FS;
      bFs.setAttribute("aria-label", on ? PL.exitFs : PL.fs);
    };
    doc.addEventListener("fullscreenchange", renderFs);
    doc.addEventListener("webkitfullscreenchange", renderFs);

    // raccourcis quand le focus est dans le lecteur (pages projet ; la fenêtre a les siens)
    box.addEventListener("keydown", function (e) {
      if (e.target.closest(".vp-progress") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
      if (e.key === " " && !e.target.closest(".vp-btn, .sound-toggle")) { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); seekBy(e.key === "ArrowRight" ? 5 : -5); }
      else if ((e.key === "m" || e.key === "M") && video._sound) { e.preventDefault(); toggleSound(video._sound); }
      else return;
      e.stopPropagation();
    });

    renderPlay();
    renderTime();
    var api = { box: box, toggle: toggle, seekBy: seekBy, show: showControls };
    video._player = api;
    return api;
  }

  // pages projet : lecteur principal
  Array.prototype.forEach.call(doc.querySelectorAll(".project__player video"), function (v) {
    var hasSound = v.hasAttribute("data-sound");
    buildPlayer(v, hasSound);
    if (hasSound) {
      v.muted = !soundOn;
      renderSound(v._sound);
      v.addEventListener("play", function () {
        if (!v._sound.forced && v.muted !== !soundOn) v.muted = !soundOn;
      });
    }
  });

  /* ---------- Page Réalisations : filtres + tri (combinés, reflétés dans l'URL) ----------
     Le HTML statique est trié du plus récent au plus ancien (09/12) ; le JS ne fait que réordonner les cartes. */
  var filterBar = doc.querySelector(".filters");
  var grid = doc.querySelector(".grid--all");
  if (filterBar && grid) {
    var buttons = filterBar.querySelectorAll(".filter");
    var select = doc.getElementById("sort-select");
    var count = filterBar.querySelector(".filters__count");
    var cards = Array.prototype.slice.call(grid.querySelectorAll(".card"));
    var heads = Array.prototype.slice.call(grid.querySelectorAll(".grid__group"));
    var lang = html.lang === "en" ? "en" : "fr";
    var coll = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
    var SORTS = ["poste", "recent", "ancien", "az", "client"];
    var CATS = { ALL: "", PUB: "pub", WEB: "web", CLIP: "clip", TV: "tv" };
    var DEFAUT = "recent";
    var cur = { sort: DEFAUT, cat: "ALL" };
    var d = function (c, k) { return c.dataset[k] || ""; };
    // date de réalisation « 2026-09 » (sinon « 2026-00 ») → nombre comparable ; inconnue → 0
    var yr = function (c) { var k = d(c, "date") || (d(c, "year") ? d(c, "year") + "-00" : ""); return parseInt(k.replace("-", ""), 10) || 0; };
    var byTitle = function (a, b) { return coll.compare(d(a, "title"), d(b, "title")); };
    var CMP = {
      poste: function (a, b) { return d(a, "rank") - d(b, "rank") || yr(b) - yr(a) || byTitle(a, b); },
      recent: function (a, b) { return yr(b) - yr(a) || byTitle(a, b); },
      // année inconnue : en fin de liste
      ancien: function (a, b) { return (yr(a) || 999999) - (yr(b) || 999999) || byTitle(a, b); },
      az: byTitle,
      client: function (a, b) { return coll.compare(d(a, "client"), d(b, "client")) || yr(b) - yr(a) || byTitle(a, b); }
    };
    var upFirst = function (cmp) { return function (a, b) { return (d(b, "upcoming") ? 1 : 0) - (d(a, "upcoming") ? 1 : 0) || cmp(a, b); }; };

    var apply = function (announce) {
      var sorted = cards.slice().sort(upFirst(CMP[cur.sort]));
      var frag = doc.createDocumentFragment();
      var shown = 0;
      grid.setAttribute("data-sort", cur.sort);
      if (cur.sort === "poste") {
        // intertitres de groupe : « à venir » puis un groupe par rang de poste
        sorted.forEach(function (c) {
          var key = d(c, "upcoming") ? "upcoming" : d(c, "rank");
          var h = heads.filter(function (x) { return x.dataset.group === key; })[0];
          if (h && h.parentNode !== frag) frag.appendChild(h);
          frag.appendChild(c);
        });
      } else {
        heads.forEach(function (h) { frag.appendChild(h); });
        sorted.forEach(function (c) { frag.appendChild(c); });
      }
      grid.appendChild(frag);
      // filtre par catégorie + compteurs des groupes
      cards.forEach(function (c) {
        var show = cur.cat === "ALL" || c.dataset.cat === cur.cat;
        c.hidden = !show;
        if (show) shown++;
      });
      heads.forEach(function (h) {
        var key = h.dataset.group;
        var n = cards.filter(function (c) { return !c.hidden && (key === "upcoming" ? d(c, "upcoming") : !d(c, "upcoming") && d(c, "rank") === key); }).length;
        h.hidden = cur.sort !== "poste" || n === 0;
        h.querySelector(".grid__group-count").textContent = n + " " + (n > 1 ? count.dataset.plural : count.dataset.singular);
      });
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.filter === cur.cat)); });
      if (select) select.value = cur.sort;
      var label = shown + " " + (shown > 1 ? count.dataset.plural : count.dataset.singular);
      // annonce aux lecteurs d'écran : « 20 projets, triés par poste » (seulement après une action)
      count.textContent = announce ? label + ", " + count.getAttribute("data-sorted-" + cur.sort) : label;
      refreshPreviews();
    };

    var writeUrl = function () {
      var q = new URLSearchParams(location.search);
      if (cur.sort === DEFAUT) q.delete("tri"); else q.set("tri", cur.sort);
      if (cur.cat === "ALL") q.delete("cat"); else q.set("cat", CATS[cur.cat]);
      var s = q.toString();
      history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
    };

    // restauration depuis l'URL (?tri=poste&cat=pub)
    var q0 = new URLSearchParams(location.search);
    if (SORTS.indexOf(q0.get("tri")) >= 0) cur.sort = q0.get("tri");
    var c0 = (q0.get("cat") || "").toLowerCase();
    Object.keys(CATS).forEach(function (k) { if (CATS[k] && CATS[k] === c0) cur.cat = k; });
    if (cur.sort !== DEFAUT || cur.cat !== "ALL") apply(false);

    buttons.forEach(function (b) {
      b.addEventListener("click", function () { cur.cat = b.dataset.filter; apply(true); writeUrl(); });
    });
    if (select) select.addEventListener("change", function () {
      if (SORTS.indexOf(select.value) < 0) return;
      // la position de la page ne bouge pas : on garde le haut de la grille au même endroit
      var top = grid.getBoundingClientRect().top;
      cur.sort = select.value;
      apply(true);
      writeUrl();
      window.scrollBy(0, grid.getBoundingClientRect().top - top);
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

  var mViewer = modal.querySelector(".modal__viewer");
  function stopVideo() {
    var mv = mMedia.querySelector("video");
    if (mv) { mv.pause(); mv.removeAttribute("src"); mv.load(); }
    mMedia.innerHTML = "";
  }
  function currentSound() {
    var mv = mMedia.querySelector("video");
    return mv && mv._sound;
  }
  function currentPlayer() {
    var mv = mMedia.querySelector("video");
    return mv && mv._player ? { v: mv, p: mv._player } : null;
  }

  /* --- lecteur vidéo --- */
  function showVideo(i, autoplay) {
    stopVideo();
    state.mode = "video";
    state.vIndex = i;
    mMedia.innerHTML = "";
    mMedia.className = "modal__media";
    var v = el("video", { playsinline: "", preload: "auto", poster: state.frames[i] || (i === 0 ? state.poster : "") });
    v.src = state.videos[i];
    mMedia.appendChild(v);
    buildPlayer(v, state.audios[i] === "1");
    markCurrent(mFilms, i);
    markCurrent(mPhotos, -1);
    if (autoplay) playWithSound(v);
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
      videos: list(data.videos), frames: list(data.frames), audios: list(data.audios),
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
    } else if (data.embed && (data.embed.indexOf("https://www.youtube-nocookie.com/embed/") === 0 || data.embed.indexOf("https://player.vimeo.com/video/") === 0)) {
      // clip hébergé sur YouTube / Vimeo : lecteur intégré, lancé au clic (09/12)
      mMedia.className = "modal__media modal__media--embed";
      mMedia.appendChild(el("iframe", {
        src: data.embed + (data.embed.indexOf("?") < 0 ? "?" : "&") + "autoplay=1",
        title: data.title || "", allow: "autoplay; fullscreen; picture-in-picture; encrypted-media",
        allowfullscreen: "true", referrerpolicy: "strict-origin-when-cross-origin"
      }));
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
    if (mv) playWithSound(mv);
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
    // lecteur : Espace = lecture/pause, ← / → = ±5 s, M = son (Échap ferme la fenêtre, comportement natif)
    var cp = state && state.mode === "video" ? currentPlayer() : null;
    if (cp && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var inPlayer = e.target.closest && e.target.closest(".vp");
      if (e.key === " " && !inPlayer) { e.preventDefault(); cp.p.toggle(); cp.p.show(); return; }
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !inPlayer) { e.preventDefault(); cp.p.seekBy(e.key === "ArrowRight" ? 5 : -5); return; }
      if ((e.key === "m" || e.key === "M") && cp.v._sound && !inPlayer) { e.preventDefault(); toggleSound(cp.v._sound); return; }
    }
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
             release: d.release, insta: d.insta, start: d.start, audios: d.audios,
             poster: d.poster, preview: d.preview, video: d.video, embed: d.embed,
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
