/**
 * The session cookie carries the product's name, «valuaxis_session» (the
 * lawyer's cookies section, 25 Nov 2026). The name it had before is gone:
 * the app neither reads nor writes it (every session that carried it expired
 * within 7 days of the change).
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NextRequest } from "next/server";

import { AUTH_SESSION_COOKIE } from "../src/features/auth/constants/auth.constants";
import { sessionTokenOf } from "../src/lib/auth/session-cookie";
import { proxy } from "../src/proxy";

process.env.APP_URL ??= "https://valuaxissoft.com";

const OLD_SESSION_COOKIE = "devpware_session";

const jar = (entries: Record<string, string>) => {
  const values = new Map(Object.entries(entries));
  return { get: (name: string) => (values.has(name) ? { value: values.get(name) as string } : undefined) };
};

test("the session cookie is valuaxis_session; no cookie of the app carries devpware", () => {
  assert.equal(AUTH_SESSION_COOKIE, "valuaxis_session");
  assert.match(readFileSync("src/features/auth/oauth/oauth-binding-cookie.ts", "utf8"), /"valuaxis_oauth"/);
  // Table names keep their prefix; no cookie does. The old session cookie is named nowhere in the app.
  const cookieWithOldBrand = /devpware_(session|oauth|registro|cookies)/i;
  const offenders = (readdirSync("src", { recursive: true }) as string[])
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .filter((file) => cookieWithOldBrand.test(readFileSync(join("src", file), "utf8")));
  assert.deepEqual(offenders, []);
});

test("only valuaxis_session signs in: the old name is not read", () => {
  assert.equal(sessionTokenOf(jar({ valuaxis_session: "new", [OLD_SESSION_COOKIE]: "old" })), "new");
  assert.equal(sessionTokenOf(jar({ [OLD_SESSION_COOKIE]: "old" })), null);
  assert.equal(sessionTokenOf(jar({})), null);
});

test("the proxy lets valuaxis_session in, asks the old name to sign in and writes no session cookie", async () => {
  const signedIn = await proxy(new NextRequest("https://valuaxissoft.com/dashboard", { headers: { cookie: "valuaxis_session=abc" } }));
  assert.equal(signedIn.status, 200, "not sent to sign in");
  assert.doesNotMatch(signedIn.headers.getSetCookie().join("\n"), /session/i);
  // The old cookie alone is no session, and nothing with its name is written back.
  const old = await proxy(new NextRequest("https://valuaxissoft.com/dashboard", { headers: { cookie: `${OLD_SESSION_COOKIE}=abc` } }));
  assert.equal(old.status, 307);
  assert.doesNotMatch(old.headers.getSetCookie().join("\n"), /devpware/i);
  // Without any session the page still asks to sign in.
  const anonymous = await proxy(new NextRequest("https://valuaxissoft.com/dashboard"));
  assert.equal(anonymous.status, 307);
});
