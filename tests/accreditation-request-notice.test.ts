/**
 * The email to the operator when a constancia goes to review, and the
 * operator's quick reasons (docs/ACREDITACION.md). Names and emails are invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCREDITATION_REJECTION_REASONS, ACCREDITATION_REVIEW_TIME } from "../src/features/accreditation/accreditation-rules";
import {
  buildAccreditationRequestNoticeHtml,
  buildAccreditationRequestNoticeSubject,
  buildAccreditationRequestNoticeText,
} from "../src/features/notifications/templates/accreditation-request-notice";

const notice = {
  requesterName: "Persona <Inventada> Uno",
  requesterEmail: "persona@example.test",
  requestedAt: new Date("2026-12-21T20:27:05Z"),
  reviewUrl: "https://app.example.test/operador/usuarios/00000000-0000-4000-8000-000000000001#acreditacion",
};

test("the operator's email says who asked and links to their page, nothing of the constancia", () => {
  assert.equal(buildAccreditationRequestNoticeSubject(notice), "Nueva solicitud de acreditación de Persona <Inventada> Uno · Valuaxis Soft");
  const text = buildAccreditationRequestNoticeText(notice);
  const html = buildAccreditationRequestNoticeHtml(notice);
  for (const body of [text, html]) {
    assert.match(body, /persona@example\.test/);
    assert.match(body, /21 de diciembre de 2026/);
    assert.ok(body.includes(notice.reviewUrl), "links to the person's page");
    assert.doesNotMatch(body, /curp|sep\.gob\.mx|validar-folio/i, "never the CURP nor the SEP link");
  }
  assert.match(html, /Persona &lt;Inventada&gt; Uno/, "the name is escaped");
  assert.doesNotMatch(html, /<Inventada>/);
});

test("without a name the subject uses the email", () => {
  assert.equal(buildAccreditationRequestNoticeSubject({ ...notice, requesterName: "" }), "Nueva solicitud de acreditación de persona@example.test · Valuaxis Soft");
});

test("the review time and the quick reasons the client asked for (22 Dec 2026)", () => {
  assert.equal(ACCREDITATION_REVIEW_TIME, "La revisión normalmente toma unas horas y como máximo 24 horas hábiles.");
  assert.deepEqual(
    [...ACCREDITATION_REJECTION_REASONS],
    [
      "La constancia no corresponde al titular de la cuenta.",
      "No se pudo verificar la constancia en la SEP.",
      "La cédula no es de especialidad, maestría o doctorado en valuación.",
    ],
  );
});
