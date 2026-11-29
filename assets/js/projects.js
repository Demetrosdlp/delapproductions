/*
 * Données des projets : SOURCE UNIQUE.
 * Après modification, relancer le build :  node scripts/build.mjs
 *
 * cat : "PUB" (publicité), "WEB" (créateurs de contenu), "CLIP" (clips musicaux)
 *
 * media : { videos: [...], photos: [...] } : noms des fichiers préparés (sans extension).
 *   videos : sources  _sources/projets/<id>/videos/<nom>.mp4|.mov   (la 1re = vidéo principale)
 *            site     /assets/video/<nom>.mp4  +  /assets/img/projets/<nom>-frame.webp
 *   photos : sources  _sources/projets/<id>/photos/<nom>.jpg
 *            site     /assets/img/projets/photos/<nom>.webp (1920 px) + <nom>-800.webp
 *   Vignette et aperçu animé (générés depuis la 1re vidéo, ou depuis 2 à 4 photos sinon) :
 *            /assets/img/projets/<id>.webp  +  /assets/video/<id>-preview.mp4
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
      client: "Nike",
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
      prod: "",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: true,
      insta: "",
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
      prod: "",
      role: { fr: "Directeur de production", en: "Line Producer" },
      year: 2026,
      featured: true,
      insta: "https://www.instagram.com/p/DfW7-o9Dilc/",
      media: { videos: ["flamby-elian-leboncoin"], photos: [] }
    },
    {
      id: "sleeq-jhag",
      cat: "PUB",
      title: { fr: "Sleeq x Juliette Has A Gun", en: "Sleeq x Juliette Has A Gun" },
      client: "Sleeq",
      prod: "Pavlov Global",
      role: { fr: "Coordinateur de production", en: "Production Coordinator" },
      year: 2026,
      featured: false,
      insta: "https://www.instagram.com/p/DfAlmPGDhi9/",
      media: { videos: ["sleeq-jhag", "sleeq-jhag-2", "sleeq-jhag-3", "sleeq-jhag-4"], photos: [] }
    },
    {
      id: "asics-zalando",
      cat: "PUB",
      title: { fr: "Asics x Zalando", en: "Asics x Zalando" },
      client: "Asics · Zalando",
      prod: "Highsnobiety",
      role: { fr: "Directeur de production", en: "Line Producer" },
      year: 2026,
      featured: false,
      insta: "",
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
      prod: "",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "",
      media: { videos: ["inoxtag-echecs-2"], photos: [] }
    },
    {
      id: "joyca-trouve-le-cadavre-2",
      cat: "WEB",
      title: { fr: "Trouve le cadavre 2", en: "Find the Body 2" },
      client: "Joyca",
      prod: "",
      role: { fr: "Assistant de production", en: "Production Assistant" },
      year: 2025,
      featured: false,
      insta: "",
      media: { videos: ["joyca-trouve-le-cadavre-2"], photos: [] }
    }
  ];

  projects.forEach(function (p) {
    var f = P(p.id);
    p.media = p.media || {};
    p.media.videos = p.media.videos || [];
    p.media.photos = p.media.photos || [];
    p.poster = p.poster || f.poster;
    p.preview = p.preview || f.preview;
    p.video = p.video || (p.media.videos.length ? "/assets/video/" + p.media.videos[0] + ".mp4" : f.video);
  });

  root.DLP_PROJECTS = projects;
})(typeof window !== "undefined" ? window : globalThis);
