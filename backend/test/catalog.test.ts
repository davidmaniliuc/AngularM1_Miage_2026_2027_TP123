import { test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import {
  request,
  authHeaders,
  registerUser,
  connectTestDb,
  resetDb,
  disconnectTestDb,
} from "./helpers";
import { ensureUploadsDir } from "../src/lib/uploads";
import { catalogFilePath } from "../src/lib/catalog";
import { CatalogGame } from "../src/models/CatalogGame";
import { BIOS_BYTES } from "../src/lib/ps1";
import { syntheticDisc } from "./ps1-fixtures";
import type { Page, PublicBios, PublicCatalogGame, PublicGame } from "../src/types";

beforeAll(async () => {
  ensureUploadsDir();
  await connectTestDb();
});
afterEach(resetDb);
afterAll(disconnectTestDb);

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const ONE_FILE_CUE = 'FILE "croc.bin" BINARY\n  TRACK 01 MODE2/2352\n    INDEX 01 00:00:00\n';
const base64 = (text: string) => Buffer.from(text, "utf-8").toString("base64");

function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

async function uploadDiscGame(
  token: string,
  name = "croc.bin",
  options: { cue?: string; cover?: Uint8Array; genre?: string; year?: string } = {},
): Promise<PublicGame> {
  const headers: Record<string, string> = {
    ...authHeaders(token),
    "Content-Type": "application/octet-stream",
  };
  if (options.cue) headers["X-Cue"] = base64(options.cue);

  const created = await request(`/api/games/disc?name=${encodeURIComponent(name)}`, {
    method: "POST",
    headers,
    body: syntheticDisc(),
  });
  expect(created.status).toBe(201);
  let game = await json<PublicGame>(created);

  if (options.cover || options.genre || options.year) {
    const form = new FormData();
    if (options.cover) form.append("cover", new File([options.cover], "cover.png", { type: "image/png" }));
    if (options.genre) form.append("genre", options.genre);
    if (options.year) form.append("year", options.year);
    const patched = await request(`/api/games/${game.id}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: form,
    });
    expect(patched.status).toBe(200);
    game = await json<PublicGame>(patched);
  }
  return game;
}

function publishGame(
  token: string,
  gameId: string,
  body: Record<string, unknown> = {
    rightsConfirmed: true,
    rightsSource: "Homebrew sous licence CC BY 4.0",
  },
) {
  return request(`/api/games/${gameId}/publish`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("rien n'est public par défaut : des jeux privés ne remplissent pas le catalogue", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  await uploadDiscGame(alice.token);

  const response = await request("/api/catalog", { headers: authHeaders(bob.token) });
  expect(response.status).toBe(200);
  const page = await json<Page<PublicCatalogGame>>(response);
  expect(page.items).toEqual([]);
  expect(page.total).toBe(0);
  expect(page.pages).toBe(1);

  expect((await request("/api/catalog")).status).toBe(401);
});

test("un fichier privé et un BIOS ne sont jamais accessibles par un autre compte", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });

  // Disque privé non publié d'Alice
  const privateGame = await uploadDiscGame(alice.token, "secret.bin");
  const discAsBob = await request(`/api/games/${privateGame.id}/disc`, {
    headers: authHeaders(bob.token),
  });
  expect(discAsBob.status).toBe(404);

  // BIOS privé d'Alice
  const biosForm = new FormData();
  biosForm.append("bios", new File([new Uint8Array(BIOS_BYTES)], "scph1001.bin"));
  const biosCreated = await request("/api/bios", {
    method: "POST",
    headers: authHeaders(alice.token),
    body: biosForm,
  });
  expect(biosCreated.status).toBe(201);
  const bios = await json<PublicBios>(biosCreated);

  const biosFileAsBob = await request(`/api/bios/${bios.id}/file`, {
    headers: authHeaders(bob.token),
  });
  expect(biosFileAsBob.status).toBe(404);

  // Le catalogue ne contient ni le jeu privé ni le BIOS
  const catalogPage = await json<Page<PublicCatalogGame>>(
    await request("/api/catalog", { headers: authHeaders(bob.token) }),
  );
  expect(catalogPage.items).toEqual([]);
  expect((await request(`/api/catalog/${bios.id}`, { headers: authHeaders(bob.token) })).status).toBe(404);
  expect((await request(`/api/catalog/${privateGame.id}`, { headers: authHeaders(bob.token) })).status).toBe(404);
});

test("déclaration de droits obligatoire, source valide et fichier disque requis pour publier", async () => {
  const alice = await registerUser({ name: "Alice" });
  const other = await registerUser({ name: "Bob" });

  const game = await uploadDiscGame(alice.token);

  // Sans rightsConfirmed
  const noCheck = await publishGame(alice.token, game.id, { rightsSource: "Licence libre" });
  expect(noCheck.status).toBe(400);
  expect((await json<{ message: string }>(noCheck)).message).toBe("Cochez la déclaration de droits");

  // rightsConfirmed différent de true
  const falseCheck = await publishGame(alice.token, game.id, {
    rightsConfirmed: false,
    rightsSource: "Licence libre",
  });
  expect(falseCheck.status).toBe(400);
  expect((await json<{ message: string }>(falseCheck)).message).toBe("Cochez la déclaration de droits");

  // Source absente, trop courte (< 3) ou trop longue (> 500)
  for (const source of [undefined, "  ab ", "x".repeat(501)]) {
    const badSource = await publishGame(alice.token, game.id, {
      rightsConfirmed: true,
      rightsSource: source,
    });
    expect(badSource.status).toBe(400);
    expect((await json<{ message: string }>(badSource)).message).toBe(
      "Indiquez d'où vient l'autorisation de partager",
    );
  }

  // Jeu sans disque
  const form = new FormData();
  form.append("title", "Sans fichier");
  const noDiscGame = await json<PublicGame>(
    await request("/api/games", { method: "POST", headers: authHeaders(alice.token), body: form }),
  );
  const noDisc = await publishGame(alice.token, noDiscGame.id);
  expect(noDisc.status).toBe(400);
  expect((await json<{ message: string }>(noDisc)).message).toBe("Ajoutez d'abord le fichier du jeu");

  // Un autre compte reçoit 404
  const notOwner = await publishGame(other.token, game.id);
  expect(notOwner.status).toBe(404);
  expect((await json<{ message: string }>(notOwner)).message).toBe("Jeu inconnu");
});

test("publier un jeu crée une fiche publique, pose publishedId et refuse les doublons", async () => {
  const alice = await registerUser({ name: "Alice" });
  const game = await uploadDiscGame(alice.token, "croc.bin", {
    cue: ONE_FILE_CUE,
    cover: PNG,
    genre: "plateforme",
    year: "1997",
  });

  const publishedRes = await publishGame(alice.token, game.id);
  expect(publishedRes.status).toBe(201);
  const entry = await json<PublicCatalogGame>(publishedRes);

  expect(entry).toMatchObject({
    title: "Croc - Legend of the Gobbos",
    serial: "SLUS-00530",
    genre: "plateforme",
    region: "ntsc-u",
    year: 1997,
    hasCover: true,
    disc: { name: "croc.bin", format: "bin", size: syntheticDisc().byteLength, cue: ONE_FILE_CUE },
    publisherName: "Alice",
    mine: true,
    inLibrary: false,
    rightsSource: "Homebrew sous licence CC BY 4.0",
  });
  expect(entry.publishedAt).toBeTruthy();
  // Aucun nom stocké ni publisherId ne doit fuiter
  const serialized = JSON.stringify(entry);
  expect(serialized).not.toContain("StoredName");
  expect(serialized).not.toContain("publisherId");

  // Le jeu source expose désormais publishedId
  const reloaded = await json<PublicGame>(
    await request(`/api/games/${game.id}`, { headers: authHeaders(alice.token) }),
  );
  expect(reloaded.publishedId).toBe(entry.id);

  // Doublon de publication -> 409
  const duplicate = await publishGame(alice.token, game.id);
  expect(duplicate.status).toBe(409);
  expect((await json<{ message: string }>(duplicate)).message).toBe("Ce jeu est déjà publié");
});

test("liste paginée et filtres du catalogue (q, region, genre)", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });

  const g1 = await uploadDiscGame(alice.token, "croc.bin", { genre: "plateforme" });
  const e1 = await json<PublicCatalogGame>(await publishGame(alice.token, g1.id));

  const g2 = await uploadDiscGame(alice.token, "autre.bin", { genre: "rpg" });
  const form = new FormData();
  form.append("title", "Homebrew RPG");
  form.append("region", "pal");
  await request(`/api/games/${g2.id}`, { method: "PATCH", headers: authHeaders(alice.token), body: form });
  const e2 = await json<PublicCatalogGame>(await publishGame(alice.token, g2.id));

  // Sans filtre : plus récent d'abord
  const all = await json<Page<PublicCatalogGame>>(
    await request("/api/catalog", { headers: authHeaders(bob.token) }),
  );
  expect(all.total).toBe(2);
  expect(all.items.map((item) => item.id)).toEqual([e2.id, e1.id]);
  expect(all.items[0]?.mine).toBe(false);

  // Filtre q, region, genre
  const byQuery = await json<Page<PublicCatalogGame>>(
    await request("/api/catalog?q=slus-00530&genre=plateforme&region=ntsc-u", {
      headers: authHeaders(bob.token),
    }),
  );
  expect(byQuery.items.map((item) => item.id)).toEqual([e1.id]);

  // Pagination limit=1
  const page2 = await json<Page<PublicCatalogGame>>(
    await request("/api/catalog?limit=1&page=2", { headers: authHeaders(bob.token) }),
  );
  expect(page2.items.map((item) => item.id)).toEqual([e1.id]);
  expect(page2.hasPrevPage).toBe(true);
  expect(page2.hasNextPage).toBe(false);

  // Filtres invalides -> 400
  expect((await request("/api/catalog?region=mars", { headers: authHeaders(bob.token) })).status).toBe(400);
  expect((await request("/api/catalog?genre=inconnu", { headers: authHeaders(bob.token) })).status).toBe(400);
});

test("ajout à la bibliothèque, lecture du disque et de la pochette, puis 409 sur doublon et propre fiche", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });

  const source = await uploadDiscGame(alice.token, "croc.bin", { cue: ONE_FILE_CUE, cover: PNG });
  const entry = await json<PublicCatalogGame>(await publishGame(alice.token, source.id));

  // Pochette du catalogue
  const catCover = await request(`/api/catalog/${entry.id}/cover`, { headers: authHeaders(bob.token) });
  expect(catCover.status).toBe(200);
  expect(catCover.headers.get("Content-Type")).toBe("image/png");
  expect(catCover.headers.get("X-Content-Type-Options")).toBe("nosniff");

  // L'auteur ne peut pas ajouter sa propre fiche
  const ownAdd = await request(`/api/catalog/${entry.id}/library`, {
    method: "POST",
    headers: authHeaders(alice.token),
  });
  expect(ownAdd.status).toBe(409);
  expect((await json<{ message: string }>(ownAdd)).message).toBe("C'est vous qui avez publié ce jeu");

  // Bob ajoute à sa bibliothèque
  const addedRes = await request(`/api/catalog/${entry.id}/library`, {
    method: "POST",
    headers: authHeaders(bob.token),
  });
  expect(addedRes.status).toBe(201);
  const copy = await json<PublicGame>(addedRes);
  expect(copy).toMatchObject({
    ownerId: bob.user.id,
    catalogId: entry.id,
    title: entry.title,
    hasCover: true,
    compat: "untested",
    favorite: false,
    disc: { name: "croc.bin", format: "bin", size: syntheticDisc().byteLength, cue: ONE_FILE_CUE },
  });

  // Doublon -> 409
  const dup = await request(`/api/catalog/${entry.id}/library`, {
    method: "POST",
    headers: authHeaders(bob.token),
  });
  expect(dup.status).toBe(409);
  expect((await json<{ message: string }>(dup)).message).toBe("Ce jeu est déjà dans votre bibliothèque");

  // La fiche du catalogue indique désormais inLibrary: true pour Bob
  const detail = await json<PublicCatalogGame>(
    await request(`/api/catalog/${entry.id}`, { headers: authHeaders(bob.token) }),
  );
  expect(detail.inLibrary).toBe(true);

  // Bob lit le disque et la pochette via /games/:id/...
  const discRes = await request(`/api/games/${copy.id}/disc`, { headers: authHeaders(bob.token) });
  expect(discRes.status).toBe(200);
  expect(new Uint8Array(await discRes.arrayBuffer())).toEqual(new Uint8Array(syntheticDisc()));

  const copyCover = await request(`/api/games/${copy.id}/cover`, { headers: authHeaders(bob.token) });
  expect(copyCover.status).toBe(200);

  // Un jeu copié depuis le catalogue ne se republie pas
  const republish = await publishGame(bob.token, copy.id);
  expect(republish.status).toBe(400);
  expect((await json<{ message: string }>(republish)).message).toBe("Ajoutez d'abord le fichier du jeu");
});

test("supprimer le jeu source ou une copie ne casse pas la fiche du catalogue", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  const charlie = await registerUser({ name: "Charlie" });

  const source = await uploadDiscGame(alice.token, "croc.bin", { cover: PNG });
  const entry = await json<PublicCatalogGame>(await publishGame(alice.token, source.id));

  const bobCopy = await json<PublicGame>(
    await request(`/api/catalog/${entry.id}/library`, { method: "POST", headers: authHeaders(bob.token) }),
  );
  const charlieCopy = await json<PublicGame>(
    await request(`/api/catalog/${entry.id}/library`, { method: "POST", headers: authHeaders(charlie.token) }),
  );

  // Alice supprime son jeu source -> la fiche et son disque restent disponibles
  expect((await request(`/api/games/${source.id}`, { method: "DELETE", headers: authHeaders(alice.token) })).status).toBe(204);
  expect((await request(`/api/catalog/${entry.id}`, { headers: authHeaders(bob.token) })).status).toBe(200);
  expect((await request(`/api/catalog/${entry.id}/cover`, { headers: authHeaders(bob.token) })).status).toBe(200);
  expect((await request(`/api/games/${bobCopy.id}/disc`, { headers: authHeaders(bob.token) })).status).toBe(200);

  // Bob supprime sa copie -> la fiche et le disque de Charlie restent intacts
  expect((await request(`/api/games/${bobCopy.id}`, { method: "DELETE", headers: authHeaders(bob.token) })).status).toBe(204);
  expect((await request(`/api/catalog/${entry.id}/cover`, { headers: authHeaders(charlie.token) })).status).toBe(200);
  expect((await request(`/api/games/${charlieCopy.id}/disc`, { headers: authHeaders(charlie.token) })).status).toBe(200);
});

test("retrait d'une fiche par l'auteur : fichiers supprimés, disque 404 pour la copie, publishedId retiré", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });

  const source = await uploadDiscGame(alice.token, "croc.bin", { cover: PNG });
  const entry = await json<PublicCatalogGame>(await publishGame(alice.token, source.id));

  const rawBefore = await CatalogGame.findById(entry.id).select("+discStoredName +coverStoredName");
  const discFile = catalogFilePath(rawBefore!.discStoredName);
  const coverFile = catalogFilePath(rawBefore!.coverStoredName!);
  expect(await Bun.file(discFile).exists()).toBe(true);
  expect(await Bun.file(coverFile).exists()).toBe(true);

  const bobCopy = await json<PublicGame>(
    await request(`/api/catalog/${entry.id}/library`, { method: "POST", headers: authHeaders(bob.token) }),
  );

  // Un tiers non modérateur ne peut pas retirer la fiche
  const forbidden = await request(`/api/catalog/${entry.id}`, {
    method: "DELETE",
    headers: authHeaders(bob.token),
  });
  expect(forbidden.status).toBe(403);
  expect((await json<{ message: string }>(forbidden)).message).toBe(
    "Seul l'auteur ou un modérateur peut retirer cette fiche",
  );

  // L'auteur retire sa fiche
  const deleted = await request(`/api/catalog/${entry.id}`, {
    method: "DELETE",
    headers: authHeaders(alice.token),
  });
  expect(deleted.status).toBe(204);

  // Fiche introuvable dans le catalogue et fichiers effacés
  expect((await request(`/api/catalog/${entry.id}`, { headers: authHeaders(bob.token) })).status).toBe(404);
  expect((await request(`/api/catalog/${entry.id}/cover`, { headers: authHeaders(bob.token) })).status).toBe(404);
  expect(await Bun.file(discFile).exists()).toBe(false);
  expect(await Bun.file(coverFile).exists()).toBe(false);

  const rawAfter = await CatalogGame.findById(entry.id);
  expect(rawAfter?.status).toBe("withdrawn");
  expect(rawAfter?.removedAt).toBeInstanceOf(Date);

  // La copie de Bob perd son disc mais garde la fiche et sa pochette
  const copyAfter = await json<PublicGame>(
    await request(`/api/games/${bobCopy.id}`, { headers: authHeaders(bob.token) }),
  );
  expect(copyAfter.disc).toBeUndefined();
  expect(copyAfter.hasCover).toBe(true);
  expect((await request(`/api/games/${bobCopy.id}/disc`, { headers: authHeaders(bob.token) })).status).toBe(404);

  // Le jeu source d'Alice perd publishedId mais garde son propre disque
  const sourceAfter = await json<PublicGame>(
    await request(`/api/games/${source.id}`, { headers: authHeaders(alice.token) }),
  );
  expect(sourceAfter.publishedId).toBeUndefined();
  expect((await request(`/api/games/${source.id}/disc`, { headers: authHeaders(alice.token) })).status).toBe(200);
});

test("une fiche sans pochette renvoie 404 Pochette inconnue sur /cover", async () => {
  const alice = await registerUser({ name: "Alice" });
  const source = await uploadDiscGame(alice.token);
  const entry = await json<PublicCatalogGame>(await publishGame(alice.token, source.id));

  expect(entry.hasCover).toBe(false);
  const res = await request(`/api/catalog/${entry.id}/cover`, { headers: authHeaders(alice.token) });
  expect(res.status).toBe(404);
  expect((await json<{ message: string }>(res)).message).toBe("Pochette inconnue");
});
