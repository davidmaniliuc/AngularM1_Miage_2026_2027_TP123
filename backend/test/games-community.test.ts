import { test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import { request, authHeaders, registerUser, connectTestDb, resetDb, disconnectTestDb } from "./helpers";
import { ensureUploadsDir } from "../src/lib/uploads";
import type { PublicGame } from "../src/types";

beforeAll(async () => {
  ensureUploadsDir();
  await connectTestDb();
});
afterEach(resetDb);
afterAll(disconnectTestDb);

async function create(token: string, fields: Record<string, string>): Promise<PublicGame> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  const response = await request("/api/games", { method: "POST", headers: authHeaders(token), body });
  const game = (await response.json()) as PublicGame;
  if (fields.compat) {
    const patch = new FormData();
    patch.append("compat", fields.compat);
    await request(`/api/games/${game.id}`, { method: "PATCH", headers: authHeaders(token), body: patch });
  }
  return game;
}

const community = async (token: string, id: string) => {
  const response = await request(`/api/games/${id}/community`, { headers: authHeaders(token) });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

test("compte les statuts des autres joueurs pour le même numéro de série", async () => {
  const me = await registerUser();
  const mine = await create(me.token, { title: "FF7", serial: "SCUS-94163", compat: "broken" });

  for (const compat of ["tested", "tested", "issues", "untested"]) {
    const other = await registerUser();
    await create(other.token, { title: "Final Fantasy VII", serial: "SCUS-94163", compat });
  }
  const other = await registerUser();
  await create(other.token, { title: "Autre jeu", serial: "SCUS-00001", compat: "broken" });

  const { status, body } = await community(me.token, mine.id);
  expect(status).toBe(200);
  // Mon "broken" n'est pas compté, ni les "untested", ni l'autre jeu.
  expect(body).toEqual({ serial: "SCUS-94163", tested: 2, issues: 1, broken: 0, total: 3 });
  expect(JSON.stringify(body)).not.toContain("ownerId");
});

test("un joueur avec deux copies du jeu ne compte qu'une fois", async () => {
  const me = await registerUser();
  const mine = await create(me.token, { title: "FF7", serial: "SCUS-94163" });
  const other = await registerUser();
  await create(other.token, { title: "FF7", serial: "SCUS-94163", compat: "tested" });
  await create(other.token, { title: "FF7 copie", serial: "SCUS-94163", compat: "tested" });

  expect((await community(me.token, mine.id)).body.tested).toBe(1);
});

test("sans numéro de série, il n'y a rien à comparer", async () => {
  const me = await registerUser();
  const mine = await create(me.token, { title: "Homebrew" });
  expect((await community(me.token, mine.id)).body).toEqual({ serial: null, tested: 0, issues: 0, broken: 0, total: 0 });
});

test("le jeu d'un autre compte : 404", async () => {
  const alice = await registerUser();
  const bob = await registerUser();
  const game = await create(alice.token, { title: "FF7", serial: "SCUS-94163" });
  expect((await community(bob.token, game.id)).status).toBe(404);
});
