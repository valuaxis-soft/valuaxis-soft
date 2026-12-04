import assert from "node:assert/strict";
import test from "node:test";
import { imageSourceForSave } from "../src/features/valuations/services/image-source";

const image = { id: "img-123", src: "uploads/2026-09/0b7c.jpg" };

test("terreno images persist their storage source, not a random id", () => {
  assert.equal(imageSourceForSave("terreno", image), "uploads/2026-09/0b7c.jpg");
});

test("datos generales images keep their storage source (video 9.12); without one, their file service id", () => {
  assert.equal(imageSourceForSave("datos", image), "uploads/2026-09/0b7c.jpg");
  assert.equal(imageSourceForSave("datosGenerales", image), "uploads/2026-09/0b7c.jpg");
  assert.equal(imageSourceForSave("datos", { id: "img-123", src: "" }), "img-123");
});

test("any other section persists the storage source", () => {
  assert.equal(imageSourceForSave("fotografias", image), "uploads/2026-09/0b7c.jpg");
});
