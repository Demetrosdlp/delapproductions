# Bot Telegram → site : mode d'emploi de l'API GitHub

Le bot ne modifie qu'**un seul fichier** : `data/projects.json` (schéma : `data/SCHEMA.md`).
Chaque modification est un commit sur `main` ; GitHub Actions valide le fichier, reconstruit le
site et le publie (2 à 3 minutes). Si le fichier est invalide, rien n'est publié et le run
« Publier le site » est en échec dans l'onglet Actions, avec le message d'erreur.

Le bot ne touche **jamais** aux vidéos hébergées : elles sont publiées depuis le PC
(`scripts/publier_en_attente.py`). Seule exception (09/12) : l'**image de couverture**
`assets/img/projets/<id>.webp` (1280 × 720, WebP, sans métadonnées), déposée depuis le desk après
l'aperçu et le clic « Publier » de Matteo. Sans image, le site affiche une couverture de secours
(fond sombre, coins orange, titre).

## Accès

- Dépôt : `Demetrosdlp/delapproductions`, branche `main`.
- Jeton : *fine-grained personal access token* limité à ce dépôt, permission
  **Contents : Read and write** (rien d'autre). À stocker dans la configuration du bot, jamais
  dans le dépôt.
- En-têtes de chaque requête :
  ```
  Authorization: Bearer <JETON>
  Accept: application/vnd.github+json
  X-GitHub-Api-Version: 2022-11-28
  ```

## 1. Lire la liste des projets

```
GET https://api.github.com/repos/Demetrosdlp/delapproductions/contents/data/projects.json?ref=main
```

Réponse (extrait) :
```json
{ "sha": "3f2a…", "encoding": "base64", "content": "ewogICIkc2NoZW1h…" }
```

- `content` = le fichier en **base64** (avec des retours à la ligne à retirer), à décoder en
  **UTF-8** puis à lire comme JSON : `doc.projects` est la liste.
- **Garder le `sha`** : il est obligatoire pour enregistrer une modification.

## 2. Enregistrer une modification (ajout, champ, status)

Toujours dans cet ordre : **lire** (étape 1) → **modifier l'objet en mémoire** → **renvoyer
le fichier entier** :

```
PUT https://api.github.com/repos/Demetrosdlp/delapproductions/contents/data/projects.json
{
  "message": "bot: <message clair>",
  "content": "<fichier JSON complet, encodé UTF-8 puis base64>",
  "sha": "<sha lu à l'étape 1>",
  "branch": "main"
}
```

Règles d'écriture :
- JSON indenté de 2 espaces, UTF-8, caractères accentués tels quels, retour à la ligne final.
- Ne modifier que ce qui est demandé ; garder tous les autres projets et champs à l'identique.
- Ne jamais renommer un `id` existant.
- Vérifier les valeurs avant d'envoyer (listes de `data/SCHEMA.md`) : `status`, `cat`, `role.fr`,
  `releaseDate` au format `AAAA-MM-JJ`.

Messages de commit (préfixe `bot:`, en français, avec l'id) :
- `bot: ajoute le projet crocs-louane (upcoming)`
- `bot: crocs-louane — prod = Bagarre Production`
- `bot: kronomuzik — status upcoming → published`
- `bot: masque le projet test-bot (hidden)`

### Conflit (réponse 409 ou 422 « sha does not match »)

Quelqu'un (le PC ou un autre message) a modifié le fichier entre-temps. **Ne jamais forcer** :
relire le fichier (étape 1, nouveau `sha`), réappliquer **la même modification** sur la version
fraîche, renvoyer. Au-delà de 3 essais, prévenir l'utilisateur.

## 3. Exemples de modifications

**Ajouter un projet** — ajouter un objet à `doc.projects` :
```json
{
  "id": "nouveau-projet",
  "status": "upcoming",
  "cat": "PUB",
  "title": { "fr": "Titre", "en": "Title" },
  "client": "Client",
  "agency": "",
  "prod": "Boîte de prod",
  "director": "",
  "role": { "fr": "Coordinateur de production", "en": "Production Coordinator" },
  "year": 2026,
  "releaseDate": "",
  "featured": false,
  "anonymous": false,
  "anonLabel": { "fr": "", "en": "" },
  "insta": "",
  "teaser": "",
  "media": { "videos": [], "photos": [] }
}
```
`id` : minuscules et tirets, unique ; vérifier qu'il n'existe pas déjà.

**Modifier un champ** — trouver le projet par `id`, changer la valeur :
`p.prod = "Wake Up Production"`, `p.insta = "https://www.instagram.com/p/XXXX/"`,
`p.year = 2025`, `p.releaseDate = "2026-12-12"`.

**Changer le status** — `p.status = "published" | "upcoming" | "hidden"`.
(Un projet `upcoming` passe aussi tout seul en `published` quand ses vidéos sont publiées depuis le PC.)

**Supprimer un projet** — préférer `status = "hidden"` (réversible). Retirer l'objet de la liste
seulement sur demande explicite.

## 4. Vérifier la publication (facultatif)

```
GET https://api.github.com/repos/Demetrosdlp/delapproductions/actions/runs?branch=main&per_page=1
```
`status` = `completed` et `conclusion` = `success` → en ligne. `conclusion` = `failure` →
le fichier est invalide : lire le message d'erreur du run et corriger (permission
« Actions : Read » nécessaire sur le jeton pour cette requête).

## Exemple complet (Python)

```python
import base64, json, requests
API = "https://api.github.com/repos/Demetrosdlp/delapproductions/contents/data/projects.json"
H = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}

def modifier(fonction, message, essais=3):
    for _ in range(essais):
        r = requests.get(API, headers=H, params={"ref": "main"}); r.raise_for_status()
        meta = r.json()
        doc = json.loads(base64.b64decode(meta["content"]).decode("utf-8"))
        fonction(doc)                                   # modification en mémoire
        texte = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
        r = requests.put(API, headers=H, json={
            "message": "bot: " + message, "branch": "main", "sha": meta["sha"],
            "content": base64.b64encode(texte.encode("utf-8")).decode("ascii")})
        if r.status_code in (200, 201): return r.json()["commit"]["sha"]
        if r.status_code not in (409, 422): r.raise_for_status()
    raise RuntimeError("conflit persistant : prévenir l'utilisateur")

# ex. : changer la prod d'un projet
def set_prod(doc):
    next(p for p in doc["projects"] if p["id"] == "flamby-elian-leboncoin")["prod"] = "Wake Up Production"
modifier(set_prod, "flamby-elian-leboncoin — prod = Wake Up Production")
```
