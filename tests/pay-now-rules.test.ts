import assert from "node:assert/strict";
import { test } from "node:test";
import { safePayReturnPath, withPayResult } from "../src/features/billing/pay-now-rules";

const id = "3f2a8c1e-5b7d-4e9f-a1c2-0d4b6e8f9a10";

test("paying now returns only to «Generar nuevo avalúo» or to the valuation being concluded, never to another address", () => {
  assert.equal(safePayReturnPath("/workspace?action=new"), "/workspace?action=new");
  assert.equal(safePayReturnPath(`/workspace?action=new&plantilla=${id}`), `/workspace?action=new&plantilla=${id}`);
  assert.equal(safePayReturnPath(`/workspace?id=${id}`), `/workspace?id=${id}`);
  for (const unsafe of ["https://otro.example/workspace?action=new", "//otro.example", "/workspace?id=1", "/dashboard", `/workspace?id=${id}&x=1`, null, 42]) {
    assert.equal(safePayReturnPath(unsafe), null, String(unsafe));
  }
  assert.equal(withPayResult("/workspace?action=new", "exito"), "/workspace?action=new&pago=exito");
});
