/*
 * Données des projets : SOURCE UNIQUE.
 * Après modification, relancer le build :  node scripts/build.mjs
 *
 * cat : "PUB" (publicité), "WEB" (créateurs de contenu), "CLIP" (clips musicaux)
 * client / agency (agence) / prod (boîte de production) / insta (post Instagram) :
 *   champ vide = ligne non affichée (carte, fenêtre, page projet).
 *
 * media : { videos: [...], photos: [...] } : noms des fichiers préparés (sans extension).
 *   videos : sources  _sources/projets/<id>/videos/<nom>.mp4|.mov   (la 1re = vidéo principale)
 *            site     /assets/video/<nom>.mp4  +  /assets/img/projets/<nom>-frame.webp
 *   photos : sources  _sources/projets/<id>/photos/<nom>.jpg
 *            site     /assets/img/projets/photos/<nom>.webp (1920 px) + <nom>-800.webp
 *   Vignette et aperçu animé (générés depuis la 1re vidéo, ou depuis 2 à 4 photos sinon) :
 *            /assets/img/projets/<id>.webp  +  /assets/video/<id>-preview.mp4
 * upcoming / release / teaser : projet « à venir » (vignette fixe tirée du teaser, étiquette de date).
 * Préparation : py scripts/prepare_videos.py  puis  py scripts/prepare_images.py
 * Le build vérifie que chaque fichier existe : un fichier absent n'est simplement pas utilisé.
 * Champs vides ("") = non affichés.
 */
(function (root) {
  var P = function (id) {
    return {
      poster: "/assets/img/projets/" + id + ".webp",
      preview: "/assets/video/" + id + "-preview.mp4",
      video: "/assets/video/" + id + ".mp4"
    };
  };

  var projects = [
    {
      id: "kurzawa-phoenix",
      cat: "PUB",
      title: { fr: "Kurzawa — Phoenix", en: "Kurzawa — Phoenix" },
      client: "Layvin Kurzawa",
      agency: "",
      prod: "Pavlov Global",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: true,
      insta: "https://www.instagram.com/p/Df4-Kdjjge0/",
      media: { videos: ["kurzawa-phoenix"], photos: [] }
    },
    {
      id: "nike-nfl",
      cat: "PUB",
      title: { fr: "Nike x NFL — Paris, attrape ça !", en: "Nike x NFL — Paris Exhibition Match teaser" },
      client: "Nike x NFL",
      agency: "",
      prod: "Pavlov Global",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: true,
      insta: "https://www.instagram.com/p/DfDC0U3DkQv/",
      media: { videos: ["nike-nfl"], photos: [] }
    },
    {
      id: "mcdonalds-grimace",
      cat: "PUB",
      title: { fr: "Le retour de Grimace", en: "The Return of Grimace" },
      client: "McDonald's",
      agency: "",
      prod: "Cream Paris",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: true,
      insta: "https://www.instagram.com/p/DceAZshjXy4/",
      media: { videos: ["mcdonalds-grimace"], photos: [] }
    },
    {
      id: "flamby-elian-leboncoin",
      cat: "WEB",
      title: {
        fr: "Flamby x Elian — On a vendu des gâteaux sur Leboncoin",
        en: "Flamby x Elian — We sold cakes on Leboncoin"
      },
      client: "Leboncoin",
      agency: "",
      prod: "Wake Up Production",
      role: { fr: "Directeur de production", en: "Line Producer" },
      year: 2026,
      featured: true,
      insta: "https://www.instagram.com/p/DfW7YGNDgEb/",
      media: { videos: ["flamby-elian-leboncoin"], photos: [] }
    },
    {
      id: "sleeq-jhag",
      cat: "PUB",
      title: { fr: "Juliette Has A Gun — 20 ans", en: "Juliette Has A Gun — 20 Years" },
      client: "Juliette Has A Gun",
      agency: "Sleeq",
      prod: "Pavlov Global",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: false,
      insta: "https://www.instagram.com/p/DfAlaN3jhBe/",
      media: { videos: ["sleeq-jhag", "sleeq-jhag-2", "sleeq-jhag-3", "sleeq-jhag-4"], photos: [] }
    },
    {
      id: "asics-zalando",
      cat: "PUB",
      title: { fr: "Asics x Zalando", en: "Asics x Zalando" },
      client: "Asics · Zalando",
      agency: "",
      prod: "Highsnobiety",
      role: { fr: "Directeur de production", en: "Line Producer" },
      year: 2026,
      featured: false,
      insta: "https://www.instagram.com/p/Dd_RhZMjk4M/",
      media: {
        videos: ["asics-zalando"],
        // photos « UTMB » : rattachement à confirmer
        photos: ["asics-zalando-01", "asics-zalando-02", "asics-zalando-03", "asics-zalando-04", "asics-zalando-05", "asics-zalando-06"]
      }
    },
    {
      id: "inoxtag-echecs-2",
      cat: "WEB",
      title: { fr: "Échecs 2 · Inoxtag x Wembanyama", en: "Chess 2 · Inoxtag x Wembanyama" },
      client: "Inoxtag",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/DcjbJOGjtsR/",
      media: { videos: ["inoxtag-echecs-2"], photos: [] }
    },
    {
      id: "joyca-trouve-le-cadavre-2",
      cat: "WEB",
      title: { fr: "Trouve le cadavre 2", en: "Find the Body 2" },
      client: "Joyca",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/DcgMpF9DglI/",
      media: { videos: ["joyca-trouve-le-cadavre-2"], photos: [] }
    },
    {
      id: "psg",
      cat: "PUB",
      title: { fr: "Paris Saint-Germain", en: "Paris Saint-Germain" },
      client: "PSG",
      agency: "",
      prod: "Dix-Huit Productions",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: false,
      insta: "",
      media: { videos: ["psg"], photos: [] }
    },
    {
      id: "redbull-tour-de-rance",
      cat: "PUB",
      title: { fr: "Red Bull — Tour de Rance", en: "Red Bull — Tour de Rance" },
      client: "Red Bull x Le Vrai Bouseuh",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/DcgLNGcDvLg/",
      media: { videos: ["redbull-tour-de-rance"], photos: [] }
    },
    {
      id: "warner-superman",
      cat: "PUB",
      title: { fr: "Superman — Warner Bros", en: "Superman — Warner Bros" },
      client: "Warner Bros",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "",
      media: { videos: ["warner-superman"], photos: [] }
    },
    {
      id: "fc-versailles-kappa",
      cat: "PUB",
      title: { fr: "FC Versailles x Kappa", en: "FC Versailles x Kappa" },
      client: "FC Versailles x Kappa",
      agency: "",
      prod: "Pavlov Global",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: false,
      insta: "https://www.instagram.com/p/DeCefwEjltv/",
      media: { videos: [], photos: ["fc-versailles-kappa-01", "fc-versailles-kappa-02", "fc-versailles-kappa-03", "fc-versailles-kappa-04", "fc-versailles-kappa-05", "fc-versailles-kappa-06", "fc-versailles-kappa-07", "fc-versailles-kappa-08", "fc-versailles-kappa-09", "fc-versailles-kappa-10", "fc-versailles-kappa-11"] }
    },
    {
      id: "david-lafarge-30-ans",
      cat: "PUB",
      title: { fr: "David Lafarge, 30 ans — L'Immortel", en: "David Lafarge, 30 — L'Immortel" },
      client: "David Lafarge",
      agency: "",
      director: "@la_.debrouille",
      prod: "Swap Production",
      role: { fr: "Directeur de production", en: "Line Producer" },
      year: 2026,
      featured: false,
      insta: "",
      media: { videos: [], photos: ["david-lafarge-30-ans-01", "david-lafarge-30-ans-02", "david-lafarge-30-ans-03", "david-lafarge-30-ans-04", "david-lafarge-30-ans-05", "david-lafarge-30-ans-06"] }
    },
    {
      id: "domingo-popcorn",
      cat: "WEB",
      title: { fr: "Domingo — Popcorn", en: "Domingo — Popcorn" },
      client: "Domingo",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/DcwAq1ZDjBM/",
      media: { videos: ["domingo-popcorn"], photos: [] }
    },
    {
      id: "vico-batzhair",
      cat: "WEB",
      title: { fr: "Vico x Batzhair — La Battle des saveurs", en: "Vico x Batzhair — The Flavour Battle" },
      client: "Vico x Batzhair",
      agency: "",
      prod: "IDZ",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "",
      media: { videos: ["vico-batzhair"], photos: [] }
    },
    {
      id: "qui-est-avec-qui-charlie-haid",
      cat: "WEB",
      title: { fr: "Qui est avec qui", en: "Qui est avec qui (Who's With Who)" },
      client: "Charlie Haid",
      agency: "",
      prod: "Mothaiba",
      role: { fr: "Régisseur", en: "Location Manager" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/Dcd-KNIja1M/",
      media: { videos: ["qui-est-avec-qui-charlie-haid-extrait"], photos: [] }  // extrait de 45-60 s (scripts/videos.json), jamais l'épisode
    },
    {
      id: "kronomuzik",
      cat: "CLIP",
      title: { fr: "Kronomuzik", en: "Kronomuzik" },
      client: "Kronomuzik",
      agency: "",
      prod: "Orsoie",
      role: { fr: "Régisseur général", en: "Unit Manager" },
      year: 2026,
      featured: false,
      insta: "",
      // À venir : vignette fixe tirée du teaser, étiquette « Sortie le … », pas de lecture.
      // Quand le clip sort : déposer _sources/projets/kronomuzik/videos/kronomuzik.mp4,
      // mettre upcoming: false et media.videos: ["kronomuzik"], puis prepare_videos.py kronomuzik.
      upcoming: true,
      release: "2026-12-04",
      teaser: "kronomuzik-teaser",
      media: { videos: [], photos: [] }
    },
    {
      id: "crocs-louane",
      cat: "PUB",
      title: { fr: "Crocs x Louane", en: "Crocs x Louane" },
      client: "Crocs",
      agency: "",
      prod: "Bagarre Production",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "https://www.instagram.com/p/DcgH5AjjsaD/",
      media: { videos: ["crocs-louane"], photos: [] }
    },
    {
      id: "celio-normal-hit",
      cat: "PUB",
      title: { fr: "Celio — Normal Hit", en: "Celio — Normal Hit" },
      client: "Celio",
      agency: "",
      prod: "Creazip",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: false,
      insta: "https://www.instagram.com/p/Dc3OLa1jnTn/",
      media: { videos: ["celio-normal-hit"], photos: [] }
    },
    {
      id: "adobe-prompt-it",
      cat: "PUB",
      title: { fr: "Adobe — Prompt-it!", en: "Adobe — Prompt-it!" },
      client: "Adobe France",
      agency: "",
      prod: "Indépendant",
      role: { fr: "Cadreur backstage", en: "Behind-the-scenes Camera Operator" },
      year: 2024,
      featured: false,
      insta: "https://www.instagram.com/p/Dcdst9kjkwj/",
      media: { videos: ["adobe-prompt-it"], photos: [] }
    }
  ];

  // Rang du poste (tri « Par poste » de la page Réalisations), calculé depuis le rôle :
  // 1 directeur de production, 2 régisseur général, 3 coordinateur de production,
  // 4 régisseur, 5 assistant de production, 6 cadreur backstage (rôle inconnu : 9).
  var ROLE_RANK = {
    "directeur de production": 1, "régisseur général": 2, "coordinateur de production": 3,
    "régisseur": 4, "assistant de production": 5, "cadreur backstage": 6
  };

  projects.forEach(function (p) {
    var f = P(p.id);
    p.roleRank = p.roleRank || ROLE_RANK[String(p.role.fr).toLowerCase()] || 9;
    p.media = p.media || {};
    p.media.videos = p.media.videos || [];
    p.media.photos = p.media.photos || [];
    p.poster = p.poster || f.poster;
    p.preview = p.preview || f.preview;
    p.video = p.video || (p.media.videos.length ? "/assets/video/" + p.media.videos[0] + ".mp4" : f.video);
  });

  root.DLP_PROJECTS = projects;
})(typeof window !== "undefined" ? window : globalThis);
