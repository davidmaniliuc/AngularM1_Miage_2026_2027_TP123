import { test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import { request, authHeaders, registerUser, connectTestDb, resetDb, disconnectTestDb } from "./helpers";
import { ensureUploadsDir } from "../src/lib/uploads";
import { MAX_COVER_SIZE } from "../src/lib/covers";
import { syntheticDisc } from "./ps1-fixtures";
import type { PublicGame } from "../src/types";

const realFetch = globalThis.fetch;
const requested: string[] = [];

beforeAll(async () => {
  ensureUploadsDir();
  await connectTestDb();
});
afterEach(async () => {
  globalThis.fetch = realFetch;
  requested.length = 0;
  await resetDb();
});
afterAll(disconnectTestDb);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

/** Remplace le dépôt de pochettes par une réponse choisie par le test. */
function remote(answer: () => Response | Promise<Response>) {
  // Le cœur PS1 charge ses fichiers avec fetch : seul le dépôt est remplacé.
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://raw.githubusercontent.com/")) return realFetch(input, init);
    requested.push(url);
    return answer();
  }) as typeof fetch;
}

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

async function create(token: string, fields: Record<string, string | File>): Promise<PublicGame> {
  const response = await request("/api/games", { method: "POST", headers: authHeaders(token), body: form(fields) });
  expect(response.status).toBe(201);
  return (await response.json()) as PublicGame;
}

const fetchCover = (token: string, id: string) =>
  request(`/api/games/${id}/cover/fetch`, { method: "POST", headers: authHeaders(token) });

test("un disque importé reçoit la pochette de son numéro de série", async () => {
  remote(() => new Response(JPEG, { headers: { "Content-Type": "image/jpeg" } }));
  const { token } = await registerUser();

  const response = await request("/api/games/disc?name=croc.bin", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/octet-stream" },
    body: syntheticDisc(),
  });

  expect(response.status).toBe(201);
  const game = (await response.json()) as PublicGame;
  expect(game.hasCover).toBe(true);
  expect(requested).toEqual(["https://raw.githubusercontent.com/xlenore/psx-covers/main/covers/default/SLUS-00530.jpg"]);

  const cover = await request(`/api/games/${game.id}/cover`, { headers: authHeaders(token) });
  expect(cover.headers.get("Content-Type")).toBe("image/jpeg");
});

test("un jeu créé avec une pochette ne va pas la chercher en ligne", async () => {
  remote(() => new Response(JPEG));
  const { token } = await registerUser();
  const game = await create(token, { title: "FF7", serial: "SCUS-94163", cover: new File([PNG], "c.png") });

  expect(game.hasCover).toBe(true);
  expect(requested).toEqual([]);
  const cover = await request(`/api/games/${game.id}/cover`, { headers: authHeaders(token) });
  expect(cover.headers.get("Content-Type")).toBe("image/png");
});

test("le bouton récupère la pochette, puis refuse d'écraser celle qui existe", async () => {
  const { token } = await registerUser();
  remote(() => new Response(null, { status: 404 }));
  const game = await create(token, { title: "FF7", serial: "SCUS-94163" });
  expect(game.hasCover).toBe(false);

  remote(() => new Response(JPEG));
  const first = await fetchCover(token, game.id);
  expect(first.status).toBe(200);
  expect(((await first.json()) as PublicGame).hasCover).toBe(true);

  const second = await fetchCover(token, game.id);
  expect(second.status).toBe(409);
  expect(((await second.json()) as { message: string }).message).toBe("Ce jeu a déjà une pochette");
});

test("serial inconnu du dépôt : 404 avec un message clair, le jeu reste sans pochette", async () => {
  remote(() => new Response(null, { status: 404 }));
  const { token } = await registerUser();
  const game = await create(token, { title: "Inconnu", serial: "SLES-99999" });

  const response = await fetchCover(token, game.id);
  expect(response.status).toBe(404);
  expect(((await response.json()) as { message: string }).message).toBe("Aucune pochette trouvée pour ce numéro de série");
});

test("dépôt injoignable ou trop lent : le jeu est créé quand même, le bouton répond 502", async () => {
  remote(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
  const { token } = await registerUser();
  const game = await create(token, { title: "FF7", serial: "SCUS-94163" });
  expect(game.hasCover).toBe(false);

  const response = await fetchCover(token, game.id);
  expect(response.status).toBe(502);
});

test("une image trop grosse ou qui n'en est pas une est ignorée", async () => {
  const { token } = await registerUser();
  const game = await create(token, { title: "FF7" });
  await request(`/api/games/${game.id}`, { method: "PATCH", headers: authHeaders(token), body: form({ serial: "SCUS-94163" }) });

  const big = new Uint8Array(MAX_COVER_SIZE + 1);
  big.set(JPEG);
  remote(() => new Response(big));
  expect((await fetchCover(token, game.id)).status).toBe(502);

  remote(() => new Response("<html>pas une image</html>"));
  expect((await fetchCover(token, game.id)).status).toBe(502);
});

test("un numéro de série ajouté en modification va chercher la pochette", async () => {
  const { token } = await registerUser();
  const game = await create(token, { title: "FF7" });
  remote(() => new Response(JPEG));

  const response = await request(`/api/games/${game.id}`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: form({ serial: "SCUS-94163" }),
  });
  expect(((await response.json()) as PublicGame).hasCover).toBe(true);
});

test("sans numéro de série, le bouton demande de l'ajouter", async () => {
  const { token } = await registerUser();
  const game = await create(token, { title: "Sans série" });
  const response = await fetchCover(token, game.id);
  expect(response.status).toBe(400);
  expect(requested).toEqual([]);
});

test("le jeu d'un autre compte : 404", async () => {
  const alice = await registerUser();
  const bob = await registerUser();
  const game = await create(alice.token, { title: "FF7", serial: "SCUS-94163" });
  expect((await fetchCover(bob.token, game.id)).status).toBe(404);
});
