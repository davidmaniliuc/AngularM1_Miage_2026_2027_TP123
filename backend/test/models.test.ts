import { test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import mongoose from "mongoose";
import { connectTestDb, resetDb, disconnectTestDb } from "./helpers";
import { User } from "../src/models/User";
import { Track } from "../src/models/Track";

beforeAll(connectTestDb);
afterEach(resetDb);
afterAll(disconnectTestDb);

test("l'email est normalisé en minuscules", async () => {
  const user = await User.register({
    name: "Test",
    email: "TEST@example.com",
    password: "12345678",
  });

  expect(user.email).toBe("test@example.com");
});

test("le mot de passe est haché, jamais stocké en clair", async () => {
  const user = await User.register({
    name: "Test",
    email: "hash@example.com",
    password: "12345678",
  });

  expect(user.passwordHash).not.toBe("12345678");
  expect(await user.verifyPassword("12345678")).toBe(true);
  expect(await user.verifyPassword("mauvais")).toBe(false);
});

test("toPublic n'expose ni le hash ni les champs techniques", async () => {
  const user = await User.register({
    name: "Test",
    email: "public@example.com",
    password: "12345678",
  });

  const publicUser = user.toPublic();
  expect(Object.keys(publicUser).sort()).toEqual([
    "createdAt",
    "email",
    "hasAvatar",
    "id",
    "isModerator",
    "name",
  ]);
  expect(publicUser.isModerator).toBe(false);
});

test("une piste référence son propriétaire et cache storedName", () => {
  const track = new Track({
    ownerId: new mongoose.Types.ObjectId(),
    title: "Blues",
    originalName: "b.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
  });

  expect(track.title).toBe("Blues");
  expect(Track.schema.path("ownerId").options.ref).toBe("User");
  expect(track.toPublic()).not.toHaveProperty("storedName");
});

test("toPublic() calcule hasCover sans exposer coverStoredName", async () => {
  const track = await Track.create({
    ownerId: new mongoose.Types.ObjectId(),
    title: "Wither",
    originalName: "wither.m4a",
    storedName: "a.flac",
    mimeType: "audio/flac",
    size: 10,
    artist: "Frank Ocean",
    coverStoredName: "c.jpg",
    coverMimeType: "image/jpeg",
  });

  const pub = track.toPublic();
  expect(pub.hasCover).toBe(true);
  expect(pub.artist).toBe("Frank Ocean");
  expect(pub).not.toHaveProperty("coverStoredName");

  // Relu depuis la base, le champ n'est chargé qu'avec select("+coverStoredName").
  const reloaded = await Track.findById(track.id).select("+coverStoredName");
  expect(reloaded!.toPublic().hasCover).toBe(true);
});
