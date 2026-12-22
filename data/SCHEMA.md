# data/projects.json — schéma

Source unique des projets du site. Le build (`node scripts/build.mjs`, lancé par GitHub Actions
à chaque push sur `main`) lit ce fichier, le **valide**, puis génère les pages. S'il est invalide,
le build s'arrête avec la liste des problèmes (projet + champ) et **rien n'est publié** : la version
en ligne précédente reste en place.

Encodage UTF-8, indentation 2 espaces. Structure :

```json
{
  "$schema_doc": "data/SCHEMA.md",
  "projects": [ { …projet… }, … ]
}
```

L'ordre des projets dans la liste n'a pas d'importance (le site trie lui-même).

## Champs d'un projet

| Champ | Type | Obligatoire | Valeurs / règles |
|---|---|---|---|
| `id` | texte | oui | unique ; minuscules, chiffres, tirets (`crocs-louane`). Sert d'adresse : `/projets/<id>/`. **Ne jamais le changer** une fois publié. |
| `status` | texte | oui | `"published"` · `"upcoming"` · `"hidden"` (voir plus bas) |
| `cat` | texte | oui | `"PUB"` (publicité) · `"WEB"` (créateurs de contenu) · `"CLIP"` (clip musical) |
| `title` | objet | oui | `{ "fr": "…", "en": "…" }` ; `en` vide = reprend `fr` |
| `client` | texte | non | `""` si inconnu |
| `agency` | texte | non | agence ; `""` = non affiché |
| `prod` | texte | non | boîte de production ; `""` = non affiché ; `"Indépendant"` = production indépendante |
| `director` | texte | non | réalisateur ; `""` = non affiché |
| `role` | objet | oui | `{ "fr": "…", "en": "…" }`, rôle FR parmi la liste ci-dessous (EN complété automatiquement si vide) |
| `year` | nombre ou `null` | non | ex. `2026` ; `null` = non affiché |
| `releaseDate` | texte | non | `"AAAA-MM-JJ"` ou `""` |
| `month` | texte | non | mois de réalisation (1er jour de tournage), `"AAAA-MM"` ou `""` : affiché « Septembre 2026 » à la place de l'année, et sert au tri du plus récent au plus ancien |
| `embed` | texte | non | lien YouTube ou Vimeo de la vidéo publiée : lecteur intégré sur la page du projet (si aucune vidéo hébergée sur le site) |
| `featured` | booléen | non | `true` = mis en avant sur l'accueil (4 au plus) |
| `anonymous` | booléen | non | `true` = projet confidentiel (voir plus bas) |
| `anonLabel` | objet ou texte | si `anonymous` | `{ "fr": "Projet pub · Marque de luxe", "en": "Ad project · Luxury brand" }` |
| `insta` | texte | non | `""` ou `https://www.instagram.com/p/<code>/` |
| `teaser` | texte | non | nom (sans extension) d'un teaser dans `_sources/projets/<id>/videos/` pour l'image fixe d'un projet `upcoming` |
| `media` | objet | non | `{ "videos": [], "photos": [] }` : noms de fichiers **sans extension**, remplis par `scripts/publier_en_attente.py` (ne pas les inventer : un nom sans fichier n'est simplement pas affiché) |

## Rôles autorisés (et rang du tri « Par poste »)

| `role.fr` | `role.en` | rang |
|---|---|---|
| Directeur de production | Line Producer | 1 |
| Régisseur général | Unit Manager | 2 |
| Coordinateur de production | Production Coordinator | 3 |
| Régisseur | Location Manager | 4 |
| Assistant de production | Production Assistant | 5 |
| Cadreur backstage | Behind-the-scenes Camera Operator | 6 |
| Chargé de production 360° et social media, selon les campagnes | 360° Production and Social Media Manager, depending on the campaign | 7 |

Le rang (`roleRank`) est **calculé** par le build à partir de `role.fr` : il n'est pas stocké.
Ne jamais écrire « stagiaire » : le rôle est « Assistant de production ».

## status

- **`published`** : visible partout (page Réalisations, page projet, sitemap). Sans vidéo ni photo
  encore : vignette image fixe si elle existe, sinon fond #1A1C1F avec le titre — sans erreur.
  La vidéo apparaît quand elle est publiée depuis le PC.
- **`upcoming`** : visible, en tête de la page Réalisations, sans lecture vidéo. Étiquette
  « SORTIE LE 12 DÉC. » si `releaseDate` est rempli, sinon « PROCHAINEMENT » (EN : « OUT 12 DEC » /
  « COMING SOON »). Passe automatiquement en `published` quand ses médias sont publiés.
- **`hidden`** : absent du site, du sitemap et du dossier publié (ses images et vidéos ne sont
  pas copiées non plus). Pratique pour préparer un projet à l'avance.

## anonymous

`anonymous: true` (avec `anonLabel`) : le site n'affiche **ni client, ni agence, ni prod, ni
réalisateur, ni lien Instagram, ni image ou vidéo** ; le titre est remplacé par `anonLabel`.

**Attention** : le dépôt GitHub est **public**. Tout ce qui est écrit dans `data/projects.json`
(y compris le client d'un projet anonyme ou caché) est lisible par n'importe qui sur GitHub, même
si le site ne l'affiche pas. Pour un projet vraiment confidentiel : laisser `client`, `prod`, etc.
**vides** dans le fichier, et choisir un `id` neutre (`projet-pub-luxe-2026`, pas `dior-…`).

## Exemple

```json
{
  "id": "projet-pub-luxe-2026",
  "status": "upcoming",
  "cat": "PUB",
  "title": { "fr": "Projet pub", "en": "Ad project" },
  "client": "",
  "agency": "",
  "prod": "",
  "director": "",
  "role": { "fr": "Coordinateur de production", "en": "Production Coordinator" },
  "year": 2026,
  "releaseDate": "2026-12-12",
  "featured": false,
  "anonymous": true,
  "anonLabel": { "fr": "Projet pub · Marque de luxe", "en": "Ad project · Luxury brand" },
  "insta": "",
  "teaser": "",
  "media": { "videos": [], "photos": [] }
}
```
