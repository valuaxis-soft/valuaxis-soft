/**
 * The states of an account and the retention of its valuations (the lawyer's
 * documents of 9 Dec 2026; docs/CUENTAS.md), without a database.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DOWNLOAD_ONLY_PERMISSIONS,
  accountStanding,
  addMonths,
  businessDaysDeadline,
  downloadOnlyPermissions,
  inactivityDisableDate,
  inactivityDisableDue,
  inactivityNoticeDue,
  isIdentityCheck,
  isMexicanHoliday,
  lastActivity,
  retentionExpiry,
  retentionSuppressionDate,
  retentionSuppressionDue,
  retentionWarningDue,
  suspendedMessage,
  type AccountRestriction,
} from "../src/features/account/standing/account-standing-rules";
import { AUTH_PERMISSIONS } from "../src/features/auth/model";

const at = (iso: string) => new Date(iso);

test("months keep the day when it exists", () => {
  assert.equal(addMonths(at("2026-01-31T12:00:00Z"), 1).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(addMonths(at("2026-11-25T12:00:00Z"), 12).toISOString(), "2027-11-25T12:00:00.000Z");
  assert.equal(addMonths(at("2026-11-25T12:00:00Z"), -3).toISOString(), "2026-08-25T12:00:00.000Z");
});

test("the days of rest of LFT article 74", () => {
  for (const day of ["2027-01-01", "2027-02-01", "2027-03-15", "2027-05-01", "2027-09-16", "2027-11-15", "2027-12-25", "2030-10-01"]) {
    assert.equal(isMexicanHoliday(at(`${day}T00:00:00Z`)), true, day);
  }
  for (const day of ["2027-02-08", "2027-11-20", "2027-10-01", "2026-12-12"]) {
    assert.equal(isMexicanHoliday(at(`${day}T00:00:00Z`)), false, day);
  }
});

test("five business days: the notice's day does not count, weekends and days of rest are skipped", () => {
  // Monday 9 Nov 2026, 10:00 in Mexico City; Monday 16 is the third Monday of November.
  assert.equal(businessDaysDeadline(at("2026-11-09T16:00:00Z"), 5).toISOString(), "2026-11-18T05:59:59.999Z");
  // Friday 11 Dec 2026, 23:30 in Mexico City (already Saturday in UTC) still counts from Friday.
  assert.equal(businessDaysDeadline(at("2026-12-12T05:30:00Z"), 5).toISOString(), "2026-12-19T05:59:59.999Z");
  // Across Christmas and New Year: 24, 28, 29, 30, 31 Dec.
  assert.equal(businessDaysDeadline(at("2026-12-23T18:00:00Z"), 5).toISOString(), "2027-01-01T05:59:59.999Z");
});

test("only an active account signs in; each state has its one name (Terms 14.1)", () => {
  const now = at("2026-11-25T12:00:00Z");
  const row = (kind: AccountRestriction["kind"], extra: Partial<AccountRestriction> = {}): AccountRestriction => ({
    kind, cause: null, noticedAt: at("2026-11-01T00:00:00Z"), startedAt: at("2026-11-01T00:00:00Z"), endedAt: null, ...extra,
  });
  const closed = (state: string, restriction: string) => ({ state, access: false, downloadOnly: false, canProduce: false, restriction, downloadUntil: null });
  assert.deepEqual(accountStanding([], now), { state: "ACTIVA", access: true, downloadOnly: false, canProduce: true, restriction: null, downloadUntil: null });
  assert.deepEqual(accountStanding([row("INACTIVIDAD")], now), closed("INACTIVA", "INACTIVIDAD"));
  assert.deepEqual(accountStanding([row("OTRA", { cause: "PRESTAMO" })], now), closed("SUSPENDIDA", "OTRA"));
  assert.deepEqual(accountStanding([row("OTRA", { cause: "SUPLANTACION" })], now), closed("BLOQUEADA", "OTRA"));
  assert.deepEqual(accountStanding([row("BAJA")], now), closed("DADA_DE_BAJA", "BAJA"));
  // The strictest decides.
  assert.equal(accountStanding([row("INACTIVIDAD"), row("OTRA", { cause: "PRESTAMO" })], now).state, "SUSPENDIDA");
  assert.equal(accountStanding([row("OTRA", { cause: "PRESTAMO" }), row("BAJA")], now).state, "DADA_DE_BAJA");
  // A notice not in effect yet, or a restriction that ended, changes nothing.
  assert.equal(accountStanding([row("OTRA", { startedAt: null }), row("BAJA", { endedAt: now })], now).state, "ACTIVA");
  assert.equal(accountStanding([row("OTRA", { startedAt: at("2026-12-01T00:00:00Z") })], now).access, true);
});

test("a terminated account downloads for ten calendar days from the notice, then nothing; it never produces", () => {
  const noticedAt = at("2026-11-20T18:00:00Z");
  const termination: AccountRestriction = { kind: "TERMINACION", cause: "USO_ILICITO", noticedAt, startedAt: noticedAt, endedAt: null };
  const during = accountStanding([termination], at("2026-11-30T17:59:59Z"));
  assert.deepEqual(during, { state: "TERMINADA", access: true, downloadOnly: true, canProduce: false, restriction: "TERMINACION", downloadUntil: at("2026-11-30T18:00:00Z") });
  const afterwards = accountStanding([termination], at("2026-11-30T18:00:00Z"));
  assert.equal(afterwards.access, false);
  assert.equal(afterwards.state, "TERMINADA");
  // Its ten days only consult and download.
  assert.deepEqual(downloadOnlyPermissions(Object.values(AUTH_PERMISSIONS)).sort(), [...DOWNLOAD_ONLY_PERMISSIONS].sort());
  assert.deepEqual(downloadOnlyPermissions([AUTH_PERMISSIONS.editValuations, AUTH_PERMISSIONS.viewValuations]), [AUTH_PERMISSIONS.viewValuations]);
  assert.match(suspendedMessage(during), /diez días naturales/);
});

test("a possible identity theft is «Bloqueada»", () => {
  assert.equal(isIdentityCheck("SUPLANTACION"), true);
  for (const cause of ["PRESTAMO", "USO_ILICITO", "CONTRACARGO", null]) assert.equal(isIdentityCheck(cause), false);
});

test("the message to a state that may not produce keeps the balance in view", () => {
  for (const state of ["INACTIVA", "SUSPENDIDA", "BLOQUEADA", "DADA_DE_BAJA"] as const) {
    assert.match(suspendedMessage({ state, downloadUntil: null }), /saldo se conserva/);
  }
});

test("inactivity: the email fifteen days before the three months; inactive at the three months, never less than fifteen days after the email", () => {
  const activity = lastActivity({
    accountCreatedAt: at("2026-01-10T00:00:00Z"),
    lastValuationCreatedAt: at("2026-07-01T00:00:00Z"),
    lastReactivatedAt: at("2026-06-01T00:00:00Z"),
  });
  assert.equal(activity.toISOString(), "2026-07-01T00:00:00.000Z");
  assert.equal(lastActivity({ accountCreatedAt: at("2026-01-10T00:00:00Z"), lastValuationCreatedAt: null, lastReactivatedAt: null }).toISOString(), "2026-01-10T00:00:00.000Z");
  // Three months: 1 Oct. The email: 16 Sep.
  assert.equal(inactivityNoticeDue(activity, at("2026-09-15T23:59:59Z")), false);
  assert.equal(inactivityNoticeDue(activity, at("2026-09-16T00:00:00Z")), true);
  const noticedAt = at("2026-09-16T00:00:00Z");
  assert.equal(inactivityDisableDate(activity, noticedAt).toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(inactivityDisableDue(activity, noticedAt, at("2026-09-30T23:59:59Z")), false);
  assert.equal(inactivityDisableDue(activity, noticedAt, at("2026-10-01T00:00:00Z")), true);
  // The task turned on late: the email goes on 20 Nov and the fifteen days still run.
  const late = at("2026-11-20T00:00:00Z");
  assert.equal(inactivityDisableDate(activity, late).toISOString(), "2026-12-05T00:00:00.000Z");
  assert.equal(inactivityDisableDue(activity, late, at("2026-12-04T23:59:59Z")), false);
  assert.equal(inactivityDisableDue(activity, late, at("2026-12-05T00:00:00Z")), true);
});

test("retention: the validity, never more than twelve months from the conclusion (Terms 14.5)", () => {
  const concludedAt = at("2026-01-15T18:00:00Z");
  assert.equal(retentionExpiry({ concludedAt, validUntil: null }).toISOString(), "2027-01-15T18:00:00.000Z");
  assert.equal(retentionExpiry({ concludedAt, validUntil: at("2026-07-15T06:00:00Z") }).toISOString(), "2026-07-15T06:00:00.000Z");
  // A validity beyond twelve months, or before the conclusion, is not used.
  assert.equal(retentionExpiry({ concludedAt, validUntil: at("2027-06-01T00:00:00Z") }).toISOString(), "2027-01-15T18:00:00.000Z");
  assert.equal(retentionExpiry({ concludedAt, validUntil: at("2026-01-01T00:00:00Z") }).toISOString(), "2027-01-15T18:00:00.000Z");
});

test("retention: the email thirty days before, the suppression at the expiry and never less than thirty days after the email", () => {
  const expiry = at("2027-01-15T18:00:00Z");
  assert.equal(retentionWarningDue(expiry, at("2026-12-16T17:59:59Z")), false);
  assert.equal(retentionWarningDue(expiry, at("2026-12-16T18:00:00Z")), true);
  assert.equal(retentionSuppressionDue(expiry, null, at("2028-01-01T00:00:00Z")), false, "never without the email");
  assert.equal(retentionSuppressionDue(expiry, at("2026-12-16T18:00:00Z"), at("2027-01-15T17:59:59Z")), false);
  assert.equal(retentionSuppressionDue(expiry, at("2026-12-16T18:00:00Z"), at("2027-01-15T18:00:00Z")), true);
  // The daily task turned on late: the email goes out after the expiry, the thirty days still run.
  assert.equal(retentionSuppressionDue(expiry, at("2027-03-01T00:00:00Z"), at("2027-03-30T23:59:59Z")), false);
  assert.equal(retentionSuppressionDue(expiry, at("2027-03-01T00:00:00Z"), at("2027-03-31T00:00:00Z")), true);
  assert.equal(retentionSuppressionDate(expiry, at("2027-03-01T00:00:00Z")).toISOString(), "2027-03-31T00:00:00.000Z");
});
