import { test, expect, describe, beforeAll, afterEach, afterAll } from "bun:test";
import {
  request,
  authHeaders,
  registerUser,
  connectTestDb,
  resetDb,
  disconnectTestDb,
} from "./helpers";

beforeAll(connectTestDb);
afterEach(resetDb);
afterAll(disconnectTestDb);

/*
 * Sans la lib "dom" dans tsconfig, Response.json() est typé Promise<unknown>
 * (types undici) plutôt que Promise<any>. Ce helper de test centralise le
 * cast vers la forme attendue de chaque réponse.
 */
function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

test("GET /api/users/me renvoie le profil du porteur du jeton", async () => {
  const { token, user } = await registerUser({ name: "Alice" });

  const response = await request("/api/users/me", { headers: authHeaders(token) });

  expect(response.status).toBe(200);
  const profile = await json<{ id: string; name: string }>(response);
  expect(profile.id).toBe(user.id);
  expect(profile.name).toBe("Alice");
  expect(profile).not.toHaveProperty("passwordHash");
});

test("GET /api/users/me sans jeton : 401", async () => {
  const response = await request("/api/users/me");
  expect(response.status).toBe(401);
});

test("un jeton illisible donne 401", async () => {
  const response = await request("/api/users/me", {
    headers: authHeaders("pas-un-jeton"),
  });

  expect(response.status).toBe(401);
  expect((await json<{ message: string }>(response)).message).toBe(
    "Jeton invalide ou expiré",
  );
});

test("PUT /api/users/me modifie le nom", async () => {
  const { token } = await registerUser({ name: "Alice" });

  const response = await request("/api/users/me", {
    method: "PUT",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Alice Dupont" }),
  });

  expect(response.status).toBe(200);
  expect((await json<{ name: string }>(response)).name).toBe("Alice Dupont");
});

test("PUT /api/users/me avec un nom trop court : 400", async () => {
  const { token } = await registerUser();

  const response = await request("/api/users/me", {
    method: "PUT",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A" }),
  });

  expect(response.status).toBe(400);
});

test("PUT /api/users/me ne permet pas de changer l'email", async () => {
  const { token, user } = await registerUser();

  const response = await request("/api/users/me", {
    method: "PUT",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Bob", email: "pirate@example.com" }),
  });

  expect(response.status).toBe(200);
  expect((await json<{ email: string }>(response)).email).toBe(user.email);
});

describe("photo de profil", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);

  function putAvatar(token: string, file: File) {
    const body = new FormData();
    body.append("avatar", file);
    return request("/api/users/me/avatar", { method: "PUT", headers: authHeaders(token), body });
  }

  test("sans photo, hasAvatar est faux et la lecture répond 404", async () => {
    const { token, user } = await registerUser();
    expect(user.hasAvatar).toBe(false);
    expect((await request("/api/users/me/avatar", { headers: authHeaders(token) })).status).toBe(404);
  });

  test("envoyer, relire, remplacer puis retirer la photo", async () => {
    const { token } = await registerUser();

    const sent = await putAvatar(token, new File([PNG], "moi.png", { type: "image/png" }));
    expect(sent.status).toBe(200);
    const profile = await json<{ hasAvatar: boolean }>(sent);
    expect(profile.hasAvatar).toBe(true);
    expect(JSON.stringify(profile)).not.toContain("avatarStoredName");

    const read = await request("/api/users/me/avatar", { headers: authHeaders(token) });
    expect(read.status).toBe(200);
    expect(read.headers.get("Content-Type")).toBe("image/png");

    await putAvatar(token, new File([JPEG], "moi.jpg", { type: "image/jpeg" }));
    const replaced = await request("/api/users/me/avatar", { headers: authHeaders(token) });
    expect(replaced.headers.get("Content-Type")).toBe("image/jpeg");

    const removed = await request("/api/users/me/avatar", { method: "DELETE", headers: authHeaders(token) });
    expect((await json<{ hasAvatar: boolean }>(removed)).hasAvatar).toBe(false);
    expect((await request("/api/users/me/avatar", { headers: authHeaders(token) })).status).toBe(404);
  });

  test("un faux PNG est refusé avec un message clair", async () => {
    const { token } = await registerUser();
    const response = await putAvatar(token, new File(["<svg></svg>"], "moi.png", { type: "image/png" }));
    expect(response.status).toBe(400);
    expect((await json<{ message: string }>(response)).message).toBe("Format non accepté (JPEG, PNG ou WebP)");
  });

  test("une image de plus de 2 Mo est refusée", async () => {
    const { token } = await registerUser();
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    const response = await putAvatar(token, new File([big], "moi.png", { type: "image/png" }));
    expect(response.status).toBe(400);
    expect((await json<{ message: string }>(response)).message).toBe("Image trop lourde (2 Mo maximum)");
  });

  test("sans jeton : 401", async () => {
    expect((await request("/api/users/me/avatar")).status).toBe(401);
  });
});
