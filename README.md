<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="Logo : les quatre symboles de la manette PlayStation" />

# Cathode

**Une bibliothèque de jeux PlayStation, un émulateur dans le navigateur et une bibliothèque musicale, dans la même app.**

Projet du cours d'Angular · M1 MIAGE 2026-2027

![Angular 22](https://img.shields.io/badge/Angular-22-dd0031?logo=angular&logoColor=white)
![Bun 1.4](https://img.shields.io/badge/Bun-1.4-000?logo=bun&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-4-e36002?logo=hono&logoColor=white)
![MongoDB 8](https://img.shields.io/badge/MongoDB-8-47a248?logo=mongodb&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-0.187-000?logo=threedotjs&logoColor=white)
![Tests](https://img.shields.io/badge/tests-392%20OK-2ea44f)

<img src="screenshots/readme/lecteur-3d.jpg" alt="Une course de Gran Turismo sur la télé cathodique du salon 3D, la console et la manette posées sur la table basse" />

</div>

## L'idée

Le sujet partait d'une app pour s'entraîner à la guitare (comptes, upload de pistes audio, lecteur). On a gardé tout ça et on l'a poussé vers autre chose : une vraie bibliothèque de jeux PS1, où l'on importe ses propres images disque et on y joue directement dans le navigateur, grâce à un cœur d'émulation compilé en WebAssembly ([`@davidmaniliuc/substation`](https://www.npmjs.com/package/@davidmaniliuc/substation)).

Toutes les missions des TP1 à TP3 marchent toujours : authentification JWT, profil, liste paginée, upload avec progression, suppression avec confirmation, lecture audio.

## Rendus

| Tag | Contenu | Auteurs |
|---|---|---|
| [`rendu-1`](https://github.com/davidmaniliuc/AngularM1_Miage_2026_2027_TP123/tree/rendu-1) | fin des TP1, TP2 et TP3 | David Maniliuc |
| [`rendu-2`](https://github.com/davidmaniliuc/AngularM1_Miage_2026_2027_TP123/tree/rendu-2) | projet final (Cathode), ce README | David Maniliuc et Charles Axelle Essaga |

Ce qui a changé entre les deux : [comparer `rendu-1` et `rendu-2`](https://github.com/davidmaniliuc/AngularM1_Miage_2026_2027_TP123/compare/rendu-1...rendu-2).

## Vidéos

- [Présentation du projet Cathode](https://drive.google.com/file/d/1s55LRXZMxIibfEspPr8l2p49QwKMLFJk/view?usp=sharing)
- [Le salon 3D avec un jeu PS1 lancé](https://drive.google.com/file/d/1c9ela1WuKuYaRHV0RLmrUtju-Xw6rLmu/view?usp=sharing)

## Ce qu'on peut faire

### 🎮 Jeux

<table>
<tr>
<td width="50%"><img src="screenshots/readme/bibliotheque-dark.png" alt="Bibliothèque : grille de boîtiers PS1 avec statut de compatibilité" /></td>
<td width="50%"><img src="screenshots/readme/fiche-jeu.png" alt="Fiche de Gran Turismo" /></td>
</tr>
<tr>
<td><b>Bibliothèque</b> : jaquettes façon boîtier PS1 (les pochettes sont trouvées toutes seules à partir du numéro de série), recherche par titre ou numéro de série, filtres région / genre, tri, favoris, pagination.</td>
<td><b>Fiche d'un jeu</b> : numéro de série, région, année, statut dans l'émulateur (Marche, Problèmes, Ne marche pas) et ce qu'en disent les autres joueurs.</td>
</tr>
</table>

- **Import d'un disque** `.chd` ou `.cue` + `.bin` (jusqu'à 1 Go, envoyé en streaming). Le serveur lit le disque et remplit tout seul le titre, la région et le numéro de série.
- **Pochette automatique** : si le jeu a un numéro de série, la pochette est récupérée en ligne.
- **BIOS** : on envoie son propre BIOS, le serveur le reconnaît (région, version) et on choisit celui par défaut. Les BIOS restent toujours privés.

### 🕹️ Le lecteur

<table>
<tr>
<td width="50%"><img src="screenshots/readme/lecteur-3d.jpg" alt="Salon 3D avec le jeu sur la télé" /></td>
<td width="50%"><img src="screenshots/readme/bios.png" alt="Page BIOS" /></td>
</tr>
<tr>
<td><b>Salon 3D</b> (three.js) : le jeu s'affiche sur une télé cathodique, dans un salon de nuit modélisé dans Blender. On tourne autour avec la souris, et la manette 3D réagit aux touches.</td>
<td><b>BIOS</b> : chaque compte gère les siens, reconnus par le cœur d'émulation.</td>
</tr>
</table>

- Vue **3D** ou **2D**, effet **CRT**, zoom sur la télé, plein écran.
- **Carte mémoire** et **sauvegarde rapide** enregistrées sur le serveur : on reprend sa partie sur un autre ordinateur.
- Jeu au clavier, avec un schéma de la manette (touche <kbd>H</kbd>).

### 🌐 Catalogue public

<table>
<tr>
<td width="50%"><img src="screenshots/readme/catalogue.png" alt="Catalogue des jeux publiés" /></td>
<td width="50%"><img src="screenshots/readme/publication.png" alt="Fenêtre de publication avec la déclaration de droits" /></td>
</tr>
<tr>
<td><b>Catalogue</b> : les jeux que d'autres comptes ont choisi de partager. Un clic les ajoute à sa bibliothèque.</td>
<td><b>Publication</b> : rien n'est public par défaut. Pour publier, il faut cocher la déclaration de droits et dire d'où vient l'autorisation.</td>
</tr>
<tr>
<td><img src="screenshots/readme/fiche-catalogue.png" alt="Fiche d'un jeu du catalogue" /></td>
<td><img src="screenshots/readme/signalements.png" alt="Page de modération des signalements" /></td>
</tr>
<tr>
<td><b>Fiche publique</b> : auteur, source de l'autorisation, ajout à la bibliothèque, signalement.</td>
<td><b>Modération</b> : les modérateurs voient les signalements et peuvent retirer une fiche. Les copies ne se lancent plus.</td>
</tr>
</table>

Le modèle (pourquoi le catalogue est séparé de la bibliothèque, ce qui peut devenir public ou non) est expliqué dans [docs/CATALOGUE.md](docs/CATALOGUE.md).

### 🎵 Musique

<img src="screenshots/readme/musique.png" alt="Liste des pistes et lecteur audio en bas de l'écran" />

- Upload MP3, WAV, OGG, M4A (AAC ou ALAC, converti en FLAC) et FLAC, 100 Mo maximum, avec barre de progression.
- Pochette et tags lus dans le fichier, pistes privées ou publiques, liste paginée.
- Lecteur avec forme d'onde, et couleurs tirées de la pochette.

### 👤 Compte

<table>
<tr>
<td width="50%"><img src="screenshots/readme/connexion-light.png" alt="Page de connexion en thème clair" /></td>
<td width="50%"><img src="screenshots/readme/profil.png" alt="Page de profil" /></td>
</tr>
<tr>
<td>Inscription, connexion (JWT), thème clair ou sombre selon le système.</td>
<td>Profil : changer son nom, ajouter une photo.</td>
</tr>
</table>

<details>
<summary><b>Thème clair et version mobile</b></summary>
<br />
<table>
<tr>
<td width="70%"><img src="screenshots/readme/bibliotheque-light.png" alt="Bibliothèque en thème clair" /></td>
<td width="30%"><img src="screenshots/readme/mobile-bibliotheque.png" alt="Bibliothèque sur mobile" /></td>
</tr>
</table>
</details>

## Démarrer

### Avec Docker (le plus simple)

```bash
cp backend/.env.example backend/.env   # mettre un JWT_SECRET
docker compose up -d
```

| Service | Adresse |
|---|---|
| App Angular | http://localhost:4200 |
| API | http://localhost:3000/api/health |
| mongo-express (voir la base) | http://localhost:8081 |

Compte de démonstration : **`demo@example.com`** / **`Demo1234!`**. Il est créé au premier démarrage avec 9 jeux homebrew fictifs, et c'est aussi le modérateur du catalogue.

Pour jouer, il faut un BIOS PS1 (à envoyer dans **Jeux › BIOS**) et l'image disque d'un jeu. Aucun jeu ni BIOS n'est fourni dans le dépôt.

### Sans Docker

Prérequis : [Bun](https://bun.sh) 1.4 ou plus, une base MongoDB (Atlas : [ATLAS_SETUP.md](ATLAS_SETUP.md), ou locale : [LOCAL_MONGO_SETUP.md](LOCAL_MONGO_SETUP.md)) et **ffmpeg** pour convertir l'ALAC (`brew install ffmpeg`).

```bash
# Terminal 1 : l'API
cd backend
cp .env.example .env    # MONGODB_URI et JWT_SECRET
bun install
bun run dev

# Terminal 2 : l'app
cd frontend
npm install
npm start
```

Variables utiles de `backend/.env` :

| Variable | Rôle |
|---|---|
| `MONGODB_URI` | connexion MongoDB |
| `JWT_SECRET` | secret de signature des jetons, à ne jamais publier |
| `UPLOADS_DIR` | dossier des fichiers envoyés (défaut `data/uploads`) |
| `MODERATOR_EMAILS` | modérateurs du catalogue, séparés par des virgules (défaut `demo@example.com`) |

Scripts du backend : `bun run seed:demo` remet les jeux de démo sur une base existante, `bun run migrate:media` migre les anciennes pistes.

## Comment c'est fait

```mermaid
flowchart LR
  subgraph Navigateur
    A[Angular 22<br/>Material, signals] --> W[Cœur PS1<br/>WebAssembly]
    A --> T[Salon 3D<br/>three.js]
  end
  A -- "/api + JWT" --> H[API Hono<br/>sur Bun]
  H --> M[(MongoDB<br/>métadonnées)]
  H --> D[[Disque du serveur<br/>audio, disques, BIOS,<br/>sauvegardes, pochettes]]
  H -. identifie les disques et les BIOS .-> S[substation<br/>côté serveur]
```

- **Frontend** : Angular 22, composants standalone, signals, Angular Material, three.js pour le salon, tests Vitest.
- **Backend** : Bun + Hono + Mongoose. Les fichiers restent sur le disque, MongoDB ne garde que les métadonnées. Les gros disques sont écrits au fil de l'eau, sans être chargés en mémoire.
- **Sécurité** : tout fichier appartient à son propriétaire (`404` pour les autres comptes). Le format est vérifié d'après le contenu, pas d'après le type annoncé, et les noms de fichiers stockés ne sortent jamais dans une réponse.
- **Contrat d'API** : toutes les routes sont décrites dans [API_CONTRACT.md](API_CONTRACT.md).
- **Design** : la direction « Le Boîtier » (boîtiers PS1, dos noirs, les quatre couleurs de la manette) est décrite dans [DESIGN.md](DESIGN.md).

## Tests

```bash
cd backend  && bun test             # 192 tests (MongoDB doit tourner)
cd frontend && npm test             # 200 tests Vitest
cd frontend && npx ng build         # build de production
```

Aucun vrai jeu ni BIOS dans les tests : les images disque sont fabriquées en mémoire. Le rapport de la séance 3 est dans [RAPPORT_TESTS_TP3.md](RAPPORT_TESTS_TP3.md).

## Limites connues

- Le lecteur navigateur est une version allégée de l'émulateur : tous les jeux ne marchent pas, d'où le statut de compatibilité sur chaque fiche ([docs/EMULATOR_COMPAT.md](docs/EMULATOR_COMPAT.md)).
- Il faut un BIOS PS1 à soi, et un ordinateur avec assez de mémoire. Le `.chd` est conseillé (deux à trois fois plus petit qu'un `.bin`).
- Pensé pour un navigateur de bureau : les pages s'adaptent au mobile, mais on joue au clavier.

## Dans le dépôt

```
backend/            API Bun + Hono + Mongoose, et ses tests
frontend/           app Angular
docs/               catalogue, compatibilité de l'émulateur, maquettes
tools/blender/      scripts qui génèrent le salon 3D (.glb)
screenshots/        captures des missions TP et de ce README
```

| Document | Contenu |
|---|---|
| [SUJET_ETUDIANT_TP1.md](SUJET_ETUDIANT_TP1.md) · [TP2](SUJET_ETUDIANT_TP2.md) · [TP3](SUJET_ETUDIANT_TP3.md) | sujets des trois séances |
| [API_CONTRACT.md](API_CONTRACT.md) | routes, formats et erreurs de l'API |
| [RAPPORT_IA_MODELE.md](RAPPORT_IA_MODELE.md) | journal de travail avec les assistants IA |
| [PROJECT_CONCEPT.md](PROJECT_CONCEPT.md) · [PRODUCT.md](PRODUCT.md) | l'idée du projet et ses principes |
| [CONSEILS_POUR_UTIISER_ASSISTANT_AI.md](CONSEILS_POUR_UTIISER_ASSISTANT_AI.md) | bien utiliser un assistant IA |

Les consignes pour les assistants sont dans [`backend/AGENTS.md`](backend/AGENTS.md) et [`frontend/AGENTS.md`](frontend/AGENTS.md) (avec `CLAUDE.md`, `GEMINI.md` et `best-practices.md`).

## Avec l'IA

Le projet a été fait avec des assistants (Claude Code, et des agents Gemini en parallèle pour certaines étapes). Chaque étape est notée dans [RAPPORT_IA_MODELE.md](RAPPORT_IA_MODELE.md) : nos demandes, les questions de l'agent, ce qui a planté et comment on l'a corrigé.

---

<sub>Sur les captures, la bibliothèque contient de vrais jeux PS1 : leurs pochettes sont récupérées par l'app sur <a href="https://github.com/xlenore/psx-covers">xlenore/psx-covers</a>, et seul Gran Turismo a un vrai disque, qui vient de la bibliothèque personnelle d'un membre de l'équipe. Aucun jeu n'est fourni ni partagé par l'app. Les jeux du catalogue public (Tactics Nova, Neon Drift…) sont des homebrews fictifs. PlayStation est une marque de Sony Interactive Entertainment, ce projet n'y est pas lié.</sub>
