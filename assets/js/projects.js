/*
 * Données des projets : SOURCE UNIQUE.
 * Après modification, relancer le build :  node scripts/build.mjs
 *
 * cat : "PUB" (publicité), "WEB" (créateurs de contenu), "CLIP" (clips musicaux)
 * poster / preview / video suivent la convention :
 *   /assets/img/projets/<id>.webp
 *   /assets/video/<id>-preview.mp4
 *   /assets/video/<id>.mp4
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
      insta: "https://www.instagram.com/p/Df4-Kdjjge0/"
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
      insta: "https://www.instagram.com/p/DfDC0U3DkQv/"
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
      insta: ""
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
      insta: "https://www.instagram.com/p/DfW7-o9Dilc/"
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
      insta: "https://www.instagram.com/p/DfAlmPGDhi9/"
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
      insta: ""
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
      insta: ""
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
      insta: ""
    }
  ];

  projects.forEach(function (p) {
    var f = P(p.id);
    p.poster = p.poster || f.poster;
    p.preview = p.preview || f.preview;
    p.video = p.video || f.video;
  });

  root.DLP_PROJECTS = projects;
})(typeof window !== "undefined" ? window : globalThis);
