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
import { syntheticDisc } from "./ps1-fixtures";
import type { PublicCatalogGame, PublicGame, PublicReport } from "../src/types";

beforeAll(async () => {
  ensureUploadsDir();
  await connectTestDb();
});
afterEach(resetDb);
afterAll(disconnectTestDb);

function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

async function publishSynthetic(token: string): Promise<{ game: PublicGame; entry: PublicCatalogGame }> {
  const created = await request("/api/games/disc?name=croc.bin", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/octet-stream" },
    body: syntheticDisc(),
  });
  expect(created.status).toBe(201);
  const game = await json<PublicGame>(created);

  const published = await request(`/api/games/${game.id}/publish`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ rightsConfirmed: true, rightsSource: "Homebrew libre" }),
  });
  expect(published.status).toBe(201);
  return { game, entry: await json<PublicCatalogGame>(published) };
}

test("isModerator vaut vrai pour demo@example.com (sans casse) et faux sinon", async () => {
  const mod = await registerUser({ name: "Demo", email: "DEMO@example.com" });
  const regular = await registerUser({ name: "Alice" });

  expect(mod.user.isModerator).toBe(true);
  expect(regular.user.isModerator).toBe(false);
});

test("signaler une fiche : création, validations, propre fiche et doublon", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  const { entry } = await publishSynthetic(alice.token);

  // Impossible de signaler sa propre fiche
  const own = await request(`/api/catalog/${entry.id}/reports`, {
    method: "POST",
    headers: { ...authHeaders(alice.token), "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "rights" }),
  });
  expect(own.status).toBe(400);
  expect((await json<{ message: string }>(own)).message).toBe(
    "Vous ne pouvez pas signaler votre propre fiche",
  );

  // Motif inconnu
  const badReason = await request(`/api/catalog/${entry.id}/reports`, {
    method: "POST",
    headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "spam" }),
  });
  expect(badReason.status).toBe(400);
  expect((await json<{ message: string }>(badReason)).message).toBe("Motif inconnu");

  // Message trop long (> 500)
  const tooLong = await request(`/api/catalog/${entry.id}/reports`, {
    method: "POST",
    headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "wrong", message: "a".repeat(501) }),
  });
  expect(tooLong.status).toBe(400);
  expect((await json<{ message: string }>(tooLong)).message).toBe(
    "Message trop long (500 caractères maximum)",
  );

  // Signalement valide
  const created = await request(`/api/catalog/${entry.id}/reports`, {
    method: "POST",
    headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "rights", message: "Jeu commercial protégé" }),
  });
  expect(created.status).toBe(201);
  const report = await json<PublicReport>(created);
  expect(report).toMatchObject({
    catalogId: entry.id,
    catalogTitle: entry.title,
    reason: "rights",
    message: "Jeu commercial protégé",
    reporterName: "Bob",
    status: "open",
  });

  // Doublon ouvert du même compte -> 409
  const dup = await request(`/api/catalog/${entry.id}/reports`, {
    method: "POST",
    headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "other" }),
  });
  expect(dup.status).toBe(409);
  expect((await json<{ message: string }>(dup)).message).toBe("Vous avez déjà signalé cette fiche");
});

test("GET /reports et PATCH /reports/:id : 401 sans jeton, 403 hors modérateur", async () => {
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  const { entry } = await publishSynthetic(alice.token);
  const report = await json<PublicReport>(
    await request(`/api/catalog/${entry.id}/reports`, {
      method: "POST",
      headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "wrong" }),
    }),
  );

  expect((await request("/api/reports")).status).toBe(401);

  const listForbidden = await request("/api/reports", { headers: authHeaders(bob.token) });
  expect(listForbidden.status).toBe(403);
  expect((await json<{ message: string }>(listForbidden)).message).toBe("Réservé aux modérateurs");

  const patchForbidden = await request(`/api/reports/${report.id}`, {
    method: "PATCH",
    headers: { ...authHeaders(alice.token), "Content-Type": "application/json" },
    body: JSON.stringify({ action: "dismiss" }),
  });
  expect(patchForbidden.status).toBe(403);
  expect((await json<{ message: string }>(patchForbidden)).message).toBe("Réservé aux modérateurs");
});

test("un modérateur peut ignorer un signalement (dismiss) et filtrer par statut", async () => {
  const mod = await registerUser({ name: "Demo", email: "demo@example.com" });
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  const { entry } = await publishSynthetic(alice.token);

  const report = await json<PublicReport>(
    await request(`/api/catalog/${entry.id}/reports`, {
      method: "POST",
      headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "other", message: "Fausse alerte" }),
    }),
  );

  // Action invalide -> 400
  const badAction = await request(`/api/reports/${report.id}`, {
    method: "PATCH",
    headers: { ...authHeaders(mod.token), "Content-Type": "application/json" },
    body: JSON.stringify({ action: "ignore" }),
  });
  expect(badAction.status).toBe(400);
  expect((await json<{ message: string }>(badAction)).message).toBe(
    "action doit valoir dismiss ou remove",
  );

  // Dismiss -> 200, la fiche reste publiée
  const dismissed = await request(`/api/reports/${report.id}`, {
    method: "PATCH",
    headers: { ...authHeaders(mod.token), "Content-Type": "application/json" },
    body: JSON.stringify({ action: "dismiss" }),
  });
  expect(dismissed.status).toBe(200);
  expect((await json<PublicReport>(dismissed)).status).toBe("dismissed");
  expect((await request(`/api/catalog/${entry.id}`, { headers: authHeaders(bob.token) })).status).toBe(200);

  // Déjà traité -> 409
  const again = await request(`/api/reports/${report.id}`, {
    method: "PATCH",
    headers: { ...authHeaders(mod.token), "Content-Type": "application/json" },
    body: JSON.stringify({ action: "remove" }),
  });
  expect(again.status).toBe(409);
  expect((await json<{ message: string }>(again)).message).toBe("Signalement déjà traité");

  // Filtres par statut
  const openList = await json<PublicReport[]>(
    await request("/api/reports?status=open", { headers: authHeaders(mod.token) }),
  );
  expect(openList).toEqual([]);
  const dismissedList = await json<PublicReport[]>(
    await request("/api/reports?status=dismissed", { headers: authHeaders(mod.token) }),
  );
  expect(dismissedList.map((r) => r.id)).toEqual([report.id]);
});

test("PATCH /reports/:id action remove retire la fiche, coupe les copies et clôt tous les signalements ouverts", async () => {
  const mod = await registerUser({ name: "Demo", email: "demo@example.com" });
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });
  const charlie = await registerUser({ name: "Charlie" });

  const { game: source, entry } = await publishSynthetic(alice.token);
  const rawBefore = await CatalogGame.findById(entry.id).select("+discStoredName");
  const discFile = catalogFilePath(rawBefore!.discStoredName);

  const bobCopy = await json<PublicGame>(
    await request(`/api/catalog/${entry.id}/library`, { method: "POST", headers: authHeaders(bob.token) }),
  );

  const r1 = await json<PublicReport>(
    await request(`/api/catalog/${entry.id}/reports`, {
      method: "POST",
      headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "rights", message: "Copie illicite" }),
    }),
  );
  const r2 = await json<PublicReport>(
    await request(`/api/catalog/${entry.id}/reports`, {
      method: "POST",
      headers: { ...authHeaders(charlie.token), "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "wrong" }),
    }),
  );

  const removed = await request(`/api/reports/${r1.id}`, {
    method: "PATCH",
    headers: { ...authHeaders(mod.token), "Content-Type": "application/json" },
    body: JSON.stringify({ action: "remove" }),
  });
  expect(removed.status).toBe(200);
  expect((await json<PublicReport>(removed)).status).toBe("actioned");

  // La fiche est retirée (status: removed), fichiers supprimés
  const rawAfter = await CatalogGame.findById(entry.id);
  expect(rawAfter?.status).toBe("removed");
  expect(await Bun.file(discFile).exists()).toBe(false);
  expect((await request(`/api/catalog/${entry.id}`, { headers: authHeaders(bob.token) })).status).toBe(404);

  // Le jeu copié perd son disc -> 404 sur /disc
  const bobGame = await json<PublicGame>(
    await request(`/api/games/${bobCopy.id}`, { headers: authHeaders(bob.token) }),
  );
  expect(bobGame.disc).toBeUndefined();
  expect((await request(`/api/games/${bobCopy.id}/disc`, { headers: authHeaders(bob.token) })).status).toBe(404);

  // Le jeu source perd publishedId
  const aliceGame = await json<PublicGame>(
    await request(`/api/games/${source.id}`, { headers: authHeaders(alice.token) }),
  );
  expect(aliceGame.publishedId).toBeUndefined();

  // Les deux signalements ouverts sont passés à actioned
  const actioned = await json<PublicReport[]>(
    await request("/api/reports?status=actioned", { headers: authHeaders(mod.token) }),
  );
  expect(actioned.map((r) => r.id).sort()).toEqual([r1.id, r2.id].sort());
});

test("un modérateur peut retirer directement une fiche via DELETE /catalog/:id et clore ses signalements", async () => {
  const mod = await registerUser({ name: "Demo", email: "demo@example.com" });
  const alice = await registerUser({ name: "Alice" });
  const bob = await registerUser({ name: "Bob" });

  const { entry } = await publishSynthetic(alice.token);
  const report = await json<PublicReport>(
    await request(`/api/catalog/${entry.id}/reports`, {
      method: "POST",
      headers: { ...authHeaders(bob.token), "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "rights" }),
    }),
  );

  const deleted = await request(`/api/catalog/${entry.id}`, {
    method: "DELETE",
    headers: authHeaders(mod.token),
  });
  expect(deleted.status).toBe(204);

  const rawAfter = await CatalogGame.findById(entry.id);
  expect(rawAfter?.status).toBe("removed");

  const reports = await json<PublicReport[]>(
    await request("/api/reports?status=actioned", { headers: authHeaders(mod.token) }),
  );
  expect(reports.map((r) => r.id)).toEqual([report.id]);
});
