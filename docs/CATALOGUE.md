# Catalogue et bibliothèque (issue #14)

Modèle écrit avant le code. Le contrat HTTP détaillé est dans
[API_CONTRACT.md](../API_CONTRACT.md#catalogue-catalog).

## Deux choses différentes

- **La bibliothèque** : mes jeux (`Game`, un `ownerId`). Ils restent privés,
  comme aujourd'hui. Mes sauvegardes vont avec mes jeux et restent privées.
- **Le catalogue** : des fiches publiques (`CatalogGame`) que tout compte
  connecté peut voir. Une fiche n'existe que si quelqu'un l'a publiée
  exprès, avec une déclaration de droits.

Rien n'est public par défaut. Publier un jeu ne rend pas mon `Game` public :
ça crée une fiche à part, avec sa propre copie des fichiers.

## Ce qui peut devenir public

| Quoi | Public ? |
|---|---|
| Fiche d'un jeu (titre, série, genre, région, année, pochette) | oui, en la publiant |
| Fichier du jeu (`.chd`, `.bin` + `.cue`) | oui, avec la fiche, jamais seul |
| Pistes de musique | déjà possible (`visibility: public`), rien ne change |
| BIOS | **jamais**, aucune route ne les sort du compte |
| Cartes mémoire et sauvegardes rapides | jamais |
| Statut `compat`, favori | non, ils restent dans ma bibliothèque |

Un jeu sans fichier ne se publie pas : une fiche sans jeu ne sert à rien.

## Fichiers à part

À la publication, le serveur copie l'image disque et la pochette du jeu
dans des fichiers à lui (lien physique `fs.link` si possible, sinon copie).
La fiche ne dépend donc plus de mon `Game` : je peux supprimer mon jeu,
la fiche reste. Ses noms de fichiers ne sortent jamais dans une réponse.

## « Ajouter à ma bibliothèque »

Ajouter une fiche crée un `Game` à moi avec `catalogId` : métadonnées et
pochette copiées, informations du disque copiées (`disc`), mais **pas** de
fichier à moi. `GET /games/:id/disc` sert alors le fichier de la fiche,
tant qu'elle est publiée. Le lecteur ne change pas : il lit toujours
`/games/:id/disc`, et mes sauvegardes vont sur mon `Game`.

Une seule copie par compte et par fiche. On ne s'ajoute pas sa propre fiche.

## Retirer une fiche

Une fiche a un `status` : `published`, `withdrawn` (retirée par celui qui
l'a publiée) ou `removed` (retirée par un modérateur après un signalement).
Dans les deux derniers cas :

- elle disparaît du catalogue (`404` pour les autres) ;
- ses fichiers sont supprimés du disque ;
- les `Game` ajoutés depuis elle perdent leur `disc` (ils gardent la fiche
  et les sauvegardes, mais ne se lancent plus).

## Signalements (#16)

Un compte peut signaler une fiche des autres (`rights`, `wrong`, `other` +
message). Les modérateurs (adresses de `MODERATOR_EMAILS`, par défaut le
compte de démo) voient la liste et peuvent ignorer le signalement ou
retirer la fiche. Retirer une fiche clôt tous ses signalements ouverts.

## Modèles

`CatalogGame` : `publisherId`, `sourceGameId`, `title`, `serial?`, `genre?`,
`region?`, `year?`, `coverStoredName?` (caché), `coverMimeType?`,
`discStoredName` (caché), `discName`, `discSize`, `discFormat`, `discCue?`,
`rightsSource`, `rightsDeclaredAt`, `status`, `removedAt?`, timestamps.

`Game` gagne `catalogId?` (copie ajoutée depuis le catalogue).

`Report` : `catalogId`, `reporterId`, `reason`, `message?`, `status`
(`open`, `dismissed`, `actioned`), `handledBy?`, `handledAt?`, timestamps.
