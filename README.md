# Guitar Practice Cloud — package étudiant

Ce dépôt contient uniquement les ressources nécessaires aux trois TP :
`backend/` et `frontend/`, ainsi que les sujets et documents utiles.

## Prérequis

- Bun 1.4 ou plus récent (ou Docker, qui fournit Bun) ;
- un compte MongoDB Atlas par binôme ;
- Git et un navigateur récent.
- Un IDE de qualité
- Recommandé : un abonnement à un 

Consulter [ATLAS_SETUP.md](ATLAS_SETUP.md) pour créer la base de données.

## Démarrer le backend

```bash
cd backend
cp .env.example .env
```

Renseigner dans `.env` l’URI MongoDB Atlas et le secret JWT. Ne jamais publier
ce fichier ni copier un secret dans le code Angular. La variable facultative
`MODERATOR_EMAILS` (adresses séparées par des virgules, défaut `demo@example.com`)
désigne les modérateurs du catalogue.

Hors de Docker, le backend a besoin de **ffmpeg** pour convertir les fichiers
ALAC (Apple Lossless) en FLAC : `brew install ffmpeg` sur macOS,
`sudo apt install ffmpeg` sur Debian/Ubuntu. Dans Docker, l'image du backend
l'installe déjà.

À la première création du compte de démonstration, le backend lui ajoute 9 jeux
homebrew fictifs avec leurs pochettes. Sur une base existante, `npm run seed:demo`
les ajoute (sans doublon).

Après une mise à jour, les pistes importées avant l'ajout des pochettes se
migrent avec `npm run migrate:media`.

```bash
npm install
npm start
```

Le backend écoute normalement sur `http://localhost:3000`.

## Démarrer le frontend

Dans un autre terminal :

```bash
cd frontend
npm install
npm start
```

Ouvrir `http://localhost:4200`. Le compte de démonstration est
`demo@example.com` / `Demo1234!`.

## Documents de travail

- [SUJET_ETUDIANT_TP1.md](SUJET_ETUDIANT_TP1.md), [SUJET_ETUDIANT_TP2.md](SUJET_ETUDIANT_TP2.md) et [SUJET_ETUDIANT_TP3.md](SUJET_ETUDIANT_TP3.md) : missions des trois séances ;
- [API_CONTRACT.md](API_CONTRACT.md) : endpoints, authentification et formats échangés ;
- [RAPPORT_IA_MODELE.md](RAPPORT_IA_MODELE.md) : modèle de compte rendu.
- [CONSEILS_POUR_UTIISER_ASSISTANT_AI.md](CONSEILS_POUR_UTIISER_ASSISTANT_AI.md) : utiliser correctement un assistant IA, quel que soit l’outil choisi.

Le backend contient également ses propres consignes pour les assistants :
[`backend/AGENTS.md`](backend/AGENTS.md), [`backend/CLAUDE.md`](backend/CLAUDE.md),
[`backend/GEMINI.md`](backend/GEMINI.md) et
[`backend/best-practices.md`](backend/best-practices.md). Elles couvrent
Bun, TypeScript, Hono, Mongoose, MongoDB, l’authentification, les uploads,
les logs et les tests.

Les fichiers audio présents dans `frontend/fichiers-audio-de-test/` sont
des fixtures fournies pour les essais. Aucun fichier uploadé, dossier de
dépendances (`node_modules`), fichier `.env` ou identifiant local n’est inclus.
