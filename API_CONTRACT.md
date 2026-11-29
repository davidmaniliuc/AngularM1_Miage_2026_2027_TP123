# Contrat HTTP - TP1

Base : `/api`. Sauf inscription et connexion, envoyer `Authorization: Bearer <token>`.

Le contrat HTTP ne dépend pas du choix de persistance : le backend fourni utilise Mongoose et MongoDB. MongoDB conserve les utilisateurs et métadonnées ; les octets des fichiers audio restent sur le disque du serveur.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` |
| PUT | `/users/me` | `{name}` + JWT | `200 User` |
| PUT | `/users/me/avatar` | multipart : `avatar` + JWT | `200 User` |
| GET | `/users/me/avatar` | JWT | image (JPEG, PNG ou WebP) |
| DELETE | `/users/me/avatar` | JWT | `200 User` |
| GET | `/tracks?page=1&limit=5&scope=mine` | JWT | `Page<Track>` |
| POST | `/tracks` | multipart : `audio`, `title` (facultatif), `visibility` (facultatif) | `201 Track` |
| GET | `/tracks/:id/audio` | JWT | flux audio |
| GET | `/tracks/:id/cover` | JWT | image (JPEG, PNG ou WebP) |
| PATCH | `/tracks/:id` | `{visibility}` + JWT | `200 Track` |
| DELETE | `/tracks/:id` | JWT | `204` (bonus) |
| GET | `/games` | JWT ; query : `q`, `region`, `genre`, `favorite`, `sort`, `order`, `page`, `limit` | `200 Page<Game>` |
| POST | `/games` | multipart : `title`, `serial`, `genre`, `region`, `year`, `favorite`, `cover` | `201 Game` |
| GET | `/games/:id` | JWT | `200 Game` |
| PATCH | `/games/:id` | multipart : `title`, `serial`, `genre`, `region`, `year`, `favorite`, `cover`, `removeCover` | `200 Game` |
| GET | `/games/:id/cover` | JWT | image (JPEG, PNG ou WebP) |
| POST | `/games/:id/cover/fetch` | JWT | `200 Game` |
| GET | `/games/:id/community` | JWT | `200 {serial,tested,issues,broken,total}` |
| DELETE | `/games/:id` | JWT | `204` |
| POST | `/games/:id/publish` | `{rightsConfirmed,rightsSource}` + JWT | `201 CatalogGame` |
| GET | `/catalog` | JWT ; query : `q`, `region`, `genre`, `page`, `limit` | `200 Page<CatalogGame>` |
| GET | `/catalog/:id` | JWT | `200 CatalogGame` |
| GET | `/catalog/:id/cover` | JWT | image (JPEG, PNG ou WebP) |
| POST | `/catalog/:id/library` | JWT | `201 Game` |
| DELETE | `/catalog/:id` | JWT (auteur ou modérateur) | `204` |
| POST | `/catalog/:id/reports` | `{reason,message}` + JWT | `201 Report` |
| GET | `/reports?status=open` | JWT (modérateur) | `200 Report[]` |
| PATCH | `/reports/:id` | `{action}` + JWT (modérateur) | `200 Report` |

Formats acceptés : MP3, WAV, OGG, M4A (AAC ou ALAC) et FLAC, 100 Mo maximum.
Le format est déterminé par le contenu du fichier, pas par le type MIME envoyé.
Un M4A en ALAC est converti en FLAC à l'upload : la piste renvoyée a alors
`mimeType: "audio/flac"` et `transcodedFrom: "alac"`.

Sans `title`, le titre est le tag `title` du fichier, sinon son nom.

## Photo de profil (`/users/me/avatar`)

`User` : `id`, `name`, `email`, `hasAvatar` (booléen), `createdAt`. La photo n'est visible que par son propriétaire (pas sur les pistes publiques).

- `PUT /users/me/avatar` : formulaire multipart avec le champ `avatar`, une image JPEG, PNG ou WebP de 2 Mo maximum, reconnue par ses premiers octets. Remplace l'ancienne photo. Réponse `200` : le `User` à jour. Erreurs `400` : `"Choisissez une image"`, `"Image trop lourde (2 Mo maximum)"`, `"Format non accepté (JPEG, PNG ou WebP)"`.
- `GET /users/me/avatar` : l'image avec `Content-Type`, `Cache-Control: private, no-cache` et `X-Content-Type-Options: nosniff`. Le front la lit en Blob (un `<img>` n'envoie pas le JWT). `404 { "message": "Aucune photo de profil" }` sans photo.
- `DELETE /users/me/avatar` : retire la photo, `200` avec le `User` (`hasAvatar: false`).

L'image n'est pas redimensionnée côté serveur : le front l'affiche en carré (`object-fit: cover`).

## Pistes privées et publiques

Chaque piste a un champ `visibility` : `"private"` (défaut) ou `"public"`.

- Une piste **privée** n'est visible que par son propriétaire : pour les autres, `audio` et `cover` répondent `404`, comme si elle n'existait pas.
- Une piste **publique** peut être listée (`scope=others` ou `all`) et écoutée (`audio`, `cover`) par tout utilisateur connecté.
- Seul le propriétaire peut changer la visibilité (`PATCH`) ou supprimer la piste (`DELETE`), même si elle est publique.

À l'upload, le champ multipart `visibility=public` rend la piste publique ; toute autre valeur ou son absence la laisse privée. Les pistes créées avant cette option n'ont pas le champ et sont traitées comme privées.

## `GET /tracks` — liste paginée

La pagination est calculée côté serveur par le plugin Mongoose `mongoose-aggregate-paginate-v2` : une seule agrégation MongoDB lit la page demandée et compte le total (`$facet`).

- **Authentification** : JWT obligatoire.
- **Paramètres de requête** (optionnels) :
  - `scope` : pistes renvoyées. `mine` (défaut) : toutes les pistes de l'utilisateur du jeton, privées et publiques ; `others` : les pistes publiques des autres utilisateurs ; `all` : les deux. Une valeur inconnue donne `mine`. Sans `scope`, le comportement est celui du TP2.
  - `page` : numéro de page à partir de 1. Défaut `1`. Une valeur absente, non numérique ou inférieure à 1 donne `1`.
  - `limit` : nombre de pistes par page. Défaut `5`, borné entre `1` et `20`. Une valeur non numérique donne `5`.
- **Tri** : de la piste la plus récente à la plus ancienne (`createdAt` décroissant).
- **Réponse** `200 Page<Track>` :

| Champ | Type | Description |
|---|---|---|
| `items` | `Track[]` | Pistes de la page. Chaque `Track` contient `id`, `ownerId`, `title`, `originalName`, `mimeType` (type du fichier stocké), `size` (octets), `createdAt`, `hasCover` (booléen), `visibility`, `ownerName` (nom du propriétaire) et, s'ils existent, `artist`, `album` et `transcodedFrom`. |
| `page` | `number` | Page renvoyée (après bornage). |
| `limit` | `number` | Taille de page appliquée (après bornage). |
| `total` | `number` | Nombre total de pistes correspondant au `scope`. |
| `pages` | `number` | Nombre total de pages, `1` minimum même si la liste est vide. |
| `pagingCounter` | `number` | Position (à partir de 1) du premier élément de la page dans la liste complète. |
| `hasPrevPage` | `boolean` | Une page précédente existe. |
| `hasNextPage` | `boolean` | Une page suivante existe. |
| `prevPage` | `number \| null` | Numéro de la page précédente, ou `null`. |
| `nextPage` | `number \| null` | Numéro de la page suivante, ou `null`. |

Les cinq premiers champs existaient déjà ; les cinq suivants ont été ajoutés avec le plugin. Le changement est rétrocompatible : un client qui ne lit que les cinq premiers continue de fonctionner.

Exemple : `GET /api/tracks?page=2&limit=5` pour 7 pistes :

```json
{
  "items": [{ "id": "…", "ownerId": "…", "title": "Piste 2", "originalName": "piste-2.mp3", "mimeType": "audio/mpeg", "size": 3605337, "hasCover": false, "createdAt": "2026-09-24T08:00:00.000Z" }],
  "page": 2, "limit": 5, "total": 7, "pages": 2,
  "pagingCounter": 6, "hasPrevPage": true, "hasNextPage": false, "prevPage": 1, "nextPage": null
}
```

Une page au-delà de la dernière renvoie `items: []` avec les métadonnées correspondantes.

- **Erreurs** : `401 {"message":"Authentification requise"}` sans jeton, avec un jeton invalide ou expiré, ou si le jeton ne contient pas d'identifiant utilisateur valide.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé.

## `GET /tracks/:id/cover` — pochette

Pochette extraite du fichier audio (tag ID3 `APIC`, atome MP4 `covr` ou bloc
FLAC `PICTURE`). Réservée au propriétaire, sauf si la piste est publique.

- `200` : binaire de l'image, avec `Content-Type` (`image/jpeg`, `image/png` ou
  `image/webp`), `Content-Length`, `Cache-Control: private, max-age=86400` et
  `X-Content-Type-Options: nosniff`.
- `404 { "message": "Pochette inconnue" }` : identifiant invalide, piste privée
  d'un autre utilisateur, piste sans pochette (`hasCover: false`) ou fichier absent.
- `401` sans jeton.

Une balise `<img src>` ne peut pas envoyer l'en-tête `Authorization` : le
frontend télécharge l'image en `Blob`, puis l'affiche avec un ObjectURL.

## `PATCH /tracks/:id` — visibilité

Rend une piste publique ou privée.

- **Authentification** : JWT obligatoire. Seul le propriétaire peut modifier sa piste.
- **Corps** JSON : `{ "visibility": "public" }` ou `{ "visibility": "private" }`.
- `200 Track` : la piste mise à jour.
- `400 { "message": "visibility doit valoir private ou public" }` : corps absent, JSON invalide ou valeur inconnue.
- `404 { "message": "Piste inconnue" }` : identifiant invalide, piste inexistante ou appartenant à un autre utilisateur (même publique).
- `401` sans jeton.

## Jeux (`/games`)

Un jeu appartient à son créateur : les autres utilisateurs ne le voient pas (`404` sur toutes les routes). Tous les accès exigent un JWT (`401` sinon). Pour partager un jeu, voir [Catalogue](#catalogue-catalog).

`Game` : `id`, `ownerId`, `title`, `favorite` (booléen), `compat`, `hasCover` (booléen), `createdAt` et, s'ils existent, `serial`, `genre`, `region`, `year` et `disc`.

- `serial` : numéro de série PS1, quatre lettres, un tiret, cinq chiffres (`SCUS-94163`). Les minuscules sont mises en majuscules.
- `genre` : `rpg`, `course`, `plateforme`, `action`, `aventure`, `combat`, `sport`, `puzzle`, `strategie` ou `autre`.
- `region` : `ntsc-u`, `ntsc-j` ou `pal`.
- `year` : entier de 1994 à 2100.
- `favorite` : `true` ou `false` (faux par défaut).
- `compat` : résultat du test dans l'émulateur, `untested` (par défaut, « Non testé »), `tested` (« Marche »), `issues` (« Problèmes » : le jeu tourne mais avec des défauts) ou `broken` (« Ne marche pas »). Modifiable avec `PATCH`.
- `cover` : image JPEG, PNG ou WebP de 5 Mo maximum, identifiée par son contenu.
- `disc` : l'image disque envoyée par `POST /games/disc`, `{ "name": "suikoden.chd", "size": 329653141, "format": "chd" | "bin", "cue"?: "FILE ..." }`. `cue` n'existe que pour un `.bin` envoyé avec son `.cue`.

`POST /games` et `PATCH /games/:id` reçoivent un formulaire multipart. `title` est obligatoire à la création. Au `PATCH`, un champ absent ne change pas ; `serial`, `genre`, `region` ou `year` vide l'efface ; `cover` remplace la pochette et `removeCover=true` la retire.

`GET /games` renvoie une page de mes jeux (même enveloppe que `GET /tracks`). Paramètres, tous facultatifs :

- `q` : recherche, sans casse, dans le titre ou le numéro de série ;
- `region`, `genre` : filtre exact (`400` si la valeur est inconnue) ;
- `favorite=true` : seulement les favoris ;
- `sort` : `title` (insensible à la casse), `year` ou `added` (date d'ajout, défaut) ; `order` : `asc` ou `desc` (défaut : `asc` pour `title`, `desc` sinon). Les jeux sans année passent en premier en tri croissant et en dernier en tri décroissant ;
- `page` (défaut 1) et `limit` (défaut 24, maximum 60).

Les filtres se combinent entre eux et avec la pagination ; `total` compte les jeux filtrés.

### Pochettes en ligne (xlenore/psx-covers)

Quand un jeu a un `serial` et pas de pochette, le serveur va chercher `https://raw.githubusercontent.com/xlenore/psx-covers/main/covers/default/<serial>.jpg` (la source du téléchargeur de DuckStation) et la garde comme une pochette envoyée à la main. Ça arrive :

- à `POST /games/disc`, quand `identifyDisc` a trouvé le numéro ;
- à `POST /games` sans `cover` ;
- à `PATCH /games/:id` quand `serial` est envoyé et que le jeu n'a pas de pochette ;
- avec `POST /games/:id/cover/fetch` (bouton « Chercher la pochette » de la fiche).

Une pochette existante n'est jamais remplacée. Mêmes règles qu'à l'envoi (JPEG, PNG ou WebP reconnu par son contenu, 5 Mo maximum), délai de 5 s. À la création et à la modification, un échec ne change rien à la réponse : le jeu est gardé sans pochette.

`POST /games/:id/cover/fetch` répond `200` avec le `Game` (`hasCover: true`), sinon :

- `400 { "message": "Ajoutez d'abord le numéro de série du jeu" }` ;
- `404 { "message": "Aucune pochette trouvée pour ce numéro de série" }` ;
- `409 { "message": "Ce jeu a déjà une pochette" }` ;
- `502 { "message": "Le dépôt de pochettes ne répond pas, réessayez plus tard" }` ou `"La pochette trouvée en ligne est invalide"` ;
- `404 { "message": "Jeu inconnu" }`.

Le dépôt n'a pas de licence déclarée : les pochettes restent dans la bibliothèque de chaque utilisateur et ne sont pas redistribuées.

### `GET /games/:id/community` — compatibilité selon les autres joueurs

Compte, chez les **autres** utilisateurs, les jeux qui ont le même `serial` et un statut `compat` testé. Un joueur qui a deux copies du jeu compte une fois par statut. Rien d'autre n'est exposé (ni nom, ni identifiant).

```json
{ "serial": "SCUS-94163", "tested": 2, "issues": 1, "broken": 0, "total": 3 }
```

Sans `serial`, tout vaut `0` et `serial` vaut `null`. `404 { "message": "Jeu inconnu" }` si le jeu n'est pas à moi.

`GET /games/:id/cover` renvoie l'image avec `Content-Type`, `Cache-Control: private, max-age=86400` et `X-Content-Type-Options: nosniff`. `404 { "message": "Pochette inconnue" }` si le jeu n'a pas de pochette.

Erreurs : `400 { "message": "Le titre est obligatoire" }`, `"Numéro de série invalide (ex. SCUS-94163)"`, `"Genre inconnu"`, `"Région inconnue"`, `"Année invalide (1994 à 2100)"` ou `"Pochette invalide (JPEG, PNG ou WebP, 5 Mo maximum)"` ; `404 { "message": "Jeu inconnu" }` (identifiant invalide, inexistant ou d'un autre utilisateur).

### `POST /games/disc` — créer un jeu depuis son image disque

JWT obligatoire. Le corps est **le fichier lui-même** (`Content-Type: application/octet-stream`), pas un formulaire multipart : le serveur l'écrit sur le disque au fil de l'eau, sans le charger en mémoire.

- `?name=` (obligatoire) : nom du fichier, qui finit par `.chd` ou `.bin`. Le `.chd` est conseillé (deux à trois fois plus petit).
- En-tête `X-Cue` (facultatif, `.bin` seulement) : le texte du `.cue`, en UTF-8 encodé en base64. Il est gardé avec le jeu pour l'émulateur.
- Taille maximale : 1 Go (la limite de 100 Mo des pistes audio ne change pas).

Le serveur lit l'image avec `identifyDisc` (`@davidmaniliuc/substation`) et remplit `title` (titre catalogué, sinon volume du disque, sinon nom du fichier), `region` et `serial`. Réponse `201` : le `Game` créé.

Erreurs `400` :

- `{ "message": "Envoyez un .chd, un .bin seul ou un .cue avec son .bin" }` : `name` absent ou autre extension ;
- `{ "message": "Fichier du jeu requis" }` : corps absent ou vide ;
- `{ "message": "Fichier trop volumineux (1 Go maximum)" }` ;
- `{ "message": "Fichier .cue illisible" }` : `X-Cue` n'est pas du base64 UTF-8 ou dépasse 64 Ko ;
- `{ "message": "...", "code": "MULTI_FILE_CUE" }` : le `.cue` référence plusieurs fichiers `.bin` ; le message conseille de convertir en `.chd` ;
- `{ "message": "...", "code": "BAD_CHD" | "BAD_CUE" | ... }` : image refusée par `identifyDisc`.

### `GET /games/:id/disc` — télécharger l'image

JWT obligatoire, propriétaire seulement. `200` avec le fichier (`application/octet-stream`, `Content-Length`, `Content-Disposition: attachment`, `Cache-Control: private, no-store`). `404 { "message": "Fichier du jeu inconnu" }` si le jeu n'a pas d'image, n'existe pas ou appartient à un autre compte.

`DELETE /games/:id` supprime aussi l'image disque.

## Catalogue (`/catalog`)

Le modèle est expliqué dans [docs/CATALOGUE.md](docs/CATALOGUE.md). Toutes les routes exigent un JWT (`401` sinon). Les BIOS, les sauvegardes, `compat` et `favorite` ne sont jamais publiés.

`User` gagne `isModerator` (booléen) : vrai si son adresse est dans `MODERATOR_EMAILS` (liste séparée par des virgules, sans casse ; par défaut `demo@example.com`).

`Game` gagne deux champs facultatifs :

- `catalogId` : le jeu a été ajouté depuis cette fiche du catalogue. Son `disc` est celui de la fiche, servi par `GET /games/:id/disc` tant que la fiche est publiée.
- `publishedId` : ce jeu est publié dans le catalogue sous cette fiche (statut `published`).

`CatalogGame` :

```json
{
  "id": "…",
  "title": "Croc",
  "serial": "SLUS-00530",
  "genre": "plateforme",
  "region": "ntsc-u",
  "year": 1997,
  "hasCover": true,
  "disc": { "name": "croc.chd", "size": 312000000, "format": "chd" },
  "publisherName": "Alice",
  "mine": false,
  "inLibrary": false,
  "rightsSource": "Homebrew sous licence CC BY 4.0, https://…",
  "publishedAt": "2026-11-29T10:00:00.000Z"
}
```

`serial`, `genre`, `region`, `year` n'apparaissent que s'ils existent. `mine` : c'est moi qui l'ai publiée. `inLibrary` : j'ai déjà un `Game` avec ce `catalogId`. Jamais de nom de fichier stocké ni d'identifiant de l'auteur.

### `POST /games/:id/publish` — publier un de mes jeux

Corps JSON : `{ "rightsConfirmed": true, "rightsSource": "d'où vient l'autorisation de partager" }`. `rightsConfirmed` vaut la case « Je confirme que je détiens les droits de distribuer ce jeu, ou que sa licence ou l'ayant droit autorise sa redistribution. » ; `rightsSource` fait 3 à 500 caractères après `trim`.

Le serveur copie la pochette et l'image disque dans des fichiers à la fiche (lien physique si possible), puis met `publishedId` sur mon jeu. Réponse `201` : le `CatalogGame`.

Erreurs :

- `400 { "message": "Cochez la déclaration de droits" }` (`rightsConfirmed` absent ou différent de `true`) ;
- `400 { "message": "Indiquez d'où vient l'autorisation de partager" }` ;
- `400 { "message": "Ajoutez d'abord le fichier du jeu" }` (pas de `disc` à moi : un jeu ajouté depuis le catalogue ne se republie pas) ;
- `409 { "message": "Ce jeu est déjà publié" }` ;
- `404 { "message": "Jeu inconnu" }`.

### `GET /catalog` — fiches publiées

Seulement les fiches `published`, de tous les comptes, les plus récentes d'abord. Paramètres : `q` (titre ou série, sans casse), `region`, `genre` (`400` si inconnus), `page` (défaut 1), `limit` (défaut 24, max 60). Même enveloppe `Page` que `GET /games`.

### `GET /catalog/:id` et `GET /catalog/:id/cover`

La fiche, ou sa pochette (mêmes en-têtes que `GET /games/:id/cover`). `404 { "message": "Fiche inconnue" }` si elle n'existe pas ou n'est plus publiée ; `404 { "message": "Pochette inconnue" }` sans pochette. Le fichier du jeu ne se télécharge pas depuis le catalogue : il faut l'ajouter à sa bibliothèque.

### `POST /catalog/:id/library` — ajouter à ma bibliothèque

Crée un `Game` à moi (`catalogId`, titre, série, genre, région, année, pochette copiée, `disc` de la fiche, `compat: "untested"`). Réponse `201` : le `Game`.

- `409 { "message": "Ce jeu est déjà dans votre bibliothèque" }` ;
- `409 { "message": "C'est vous qui avez publié ce jeu" }` ;
- `404 { "message": "Fiche inconnue" }`.

### `DELETE /catalog/:id` — retirer une fiche

L'auteur (statut `withdrawn`) ou un modérateur (statut `removed`). Les fichiers de la fiche sont supprimés, `publishedId` est retiré du jeu source, et les `Game` ajoutés depuis la fiche perdent leur `disc` (`GET /games/:id/disc` répond `404`). Les signalements ouverts passent à `actioned`. Réponse `204`. `403 { "message": "Seul l'auteur ou un modérateur peut retirer cette fiche" }` ; `404 { "message": "Fiche inconnue" }`.

### Signalements

`Report` :

```json
{
  "id": "…",
  "catalogId": "…",
  "catalogTitle": "Croc",
  "reason": "rights",
  "message": "C'est un jeu commercial",
  "reporterName": "Bob",
  "status": "open",
  "createdAt": "2026-11-29T10:00:00.000Z"
}
```

`reason` : `rights` (« Pas le droit de le partager »), `wrong` (« Fichier ou fiche incorrects ») ou `other` (« Autre »). `message` : facultatif, 500 caractères maximum. `status` : `open`, `dismissed` ou `actioned`.

- `POST /catalog/:id/reports` `{ "reason": "rights", "message": "…" }` → `201 Report`. `400 { "message": "Motif inconnu" }`, `400 { "message": "Message trop long (500 caractères maximum)" }`, `400 { "message": "Vous ne pouvez pas signaler votre propre fiche" }`, `409 { "message": "Vous avez déjà signalé cette fiche" }` (un signalement ouvert du même compte), `404 { "message": "Fiche inconnue" }`.
- `GET /reports?status=open` (modérateur) → `200 Report[]`, du plus récent au plus ancien, 100 maximum. `status` facultatif (`open`, `dismissed`, `actioned`) ; sans lui, tous.
- `PATCH /reports/:id` `{ "action": "dismiss" | "remove" }` (modérateur) → `200 Report`. `dismiss` passe le signalement à `dismissed` ; `remove` retire la fiche comme `DELETE /catalog/:id` et passe ses signalements ouverts à `actioned`. `400 { "message": "action doit valoir dismiss ou remove" }`, `409 { "message": "Signalement déjà traité" }`, `404 { "message": "Signalement inconnu" }`.

Hors modérateur, `GET /reports` et `PATCH /reports/:id` répondent `403 { "message": "Réservé aux modérateurs" }`.

## BIOS (`/bios`)

Un BIOS est **toujours privé** : seul son propriétaire le liste, le télécharge, le modifie ou le supprime (`404` pour les autres). JWT obligatoire partout (`401` sinon).

`Bios` : `id`, `ownerId`, `originalName`, `size`, `known` (booléen), `isDefault` (booléen), `createdAt` et, si le BIOS est reconnu, `region` (`america`, `europe` ou `japan`), `version` (ex. `"2.2"`) et `description` (modèles de console).

`known: false` : le fichier fait bien 512 Ko mais n'est pas dans la table de l'émulateur. Il est gardé, non identifié.

### `GET /bios`

`200` : tableau de mes BIOS, le BIOS par défaut en premier puis du plus récent au plus ancien.

### `POST /bios`

Formulaire multipart, champ fichier `bios`. Le serveur le vérifie avec `loadBios`. Le premier BIOS envoyé devient celui par défaut. `201` : le `Bios` créé.

Erreurs `400` : `{ "message": "Fichier BIOS requis" }` ; `{ "message": "Ce fichier n'est pas un BIOS PS1 (il doit faire exactement 512 Ko)", "code": "BAD_BIOS_SIZE" }`.

### `GET /bios/:id/file`

`200` avec le fichier (`application/octet-stream`, `Cache-Control: private, no-store`). `404 { "message": "BIOS inconnu" }`.

### `PATCH /bios/:id`

Corps JSON `{ "isDefault": true }`. Le BIOS devient celui par défaut et l'ancien ne l'est plus. `200` : le `Bios`. Erreurs : `400 { "message": "isDefault doit valoir true" }`, `404 { "message": "BIOS inconnu" }`.

### `DELETE /bios/:id`

`204`. Si c'était le BIOS par défaut, le plus récent qui reste le devient. `404 { "message": "BIOS inconnu" }`.

## Sauvegardes d'un jeu (`/games/:id/saves`)

Carte mémoire (`memcard`, slot 0) et sauvegarde rapide (`state`) d'un de mes jeux. Une seule par jeu et par compte : l'envoyer remplace la précédente. Privées : `404` pour un autre compte ou un jeu inconnu, `401` sans jeton. Le corps est le fichier brut (`application/octet-stream`).

- `GET /games/:id/saves/{memcard|state}` : `200` avec le fichier, ou `404 { "message": "Carte mémoire inconnue" }` / `"Sauvegarde rapide inconnue"` s'il n'y en a pas encore.
- `PUT /games/:id/saves/{memcard|state}` : `204`. Une carte mémoire doit faire exactement 128 Ko (`400` sinon) ; une sauvegarde rapide ne doit pas être vide ni dépasser 64 Mo (`400`, ou `413` si `Content-Length` dépasse déjà la limite).
- `DELETE /games/:id/saves/{memcard|state}` : `204`, ou `404`.

Supprimer le jeu supprime ses sauvegardes.
