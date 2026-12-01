/**
 * Videos 9.2 (00:00) and 9.3 (00:00, 18:36, 22:13): what names a valuation
 * for the firm, its statuses, and the words of the edit lock. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { EditLockScreen, type EditLockStop } from "../src/features/edit-lock/components/edit-lock-screen";
import { deviceName, editLockRequestSchema, lockMoment, refusalText } from "../src/features/edit-lock/edit-lock";
import { isEditPaused, setEditPaused } from "../src/features/edit-lock/edit-lock-client";
import { AttentionPanel } from "../src/features/dashboard/components/attention-panel";
import { RecentValuations } from "../src/features/dashboard/components/recent-valuations";
import { resolveValuationColumns } from "../src/features/dashboard/valuation-columns";
import { STATUS_COLOR_CLASSES } from "../src/features/dashboard/valuation-status";
import { identitySchema, municipalityOf, ownNameSchema, resolveIdentity, valuationIdentity } from "../src/features/firm/valuation-identity";
import {
  STATUS_COLORS, assignableStatuses, defaultStatusCatalog, resolveStatusCatalog, shownStatuses, stageKeys, statusView, statusesSchema, toStatusInputs, type StatusItemInput,
} from "../src/features/firm/valuation-statuses";
import { valuationPageWhere } from "../src/features/valuations/repositories/valuation-list.repository";

const house = { folio: "VLO-0012", title: "Casa Los Fresnos", client: "Constructora Inventada", location: "Av. de los Fresnos 120, Col. El Mirador, C.P. 45000, Zapopan, Jalisco." };

test("the municipality of an address as it is written", () => {
  assert.equal(municipalityOf(house.location), "Zapopan");
  assert.equal(municipalityOf("ARANDAS, JALISCO."), "ARANDAS");
  assert.equal(municipalityOf("Guadalajara, Jalisco"), "Guadalajara");
  assert.equal(municipalityOf("Calle 8, Centro, 37000 León, Guanajuato, México"), "León");
  assert.equal(municipalityOf("Calle 1, Toluca, Estado de México"), "Toluca");
  for (const unknown of ["", "Codigo postal 44630", "Calle sin estado 5, Centro", "C.P. 44630, Jalisco"]) assert.equal(municipalityOf(unknown), "", unknown);
});

test("a valuation goes by the firm's combination, in its order; its own name wins; nothing is said twice", () => {
  assert.deepEqual(valuationIdentity(house), { name: "Casa Los Fresnos · Zapopan", detail: "VLO-0012 · Constructora Inventada" });
  assert.deepEqual(valuationIdentity(house, ["ubicacion", "cliente"]), { name: `${house.location} · Constructora Inventada`, detail: "VLO-0012 · Casa Los Fresnos · Zapopan" });
  assert.equal(valuationIdentity(house, ["folio", "municipio"]).name, "VLO-0012 · Zapopan");
  const named = valuationIdentity({ ...house, ownName: " La buena, para el banco " });
  assert.deepEqual(named, { name: "La buena, para el banco", detail: "VLO-0012 · Casa Los Fresnos · Constructora Inventada · Zapopan" });
  // The title of one just created is its folio: it is not a title.
  assert.deepEqual(valuationIdentity({ folio: "VLO-1", title: "VLO-1", client: "Cliente" }), { name: "VLO-1", detail: "Cliente" });
  assert.equal(valuationIdentity({ folio: "VLO-1", title: "Casa", client: "casa" }, ["titulo", "cliente"]).name, "Casa");
});

test("the settings of the name: what is stored unreadable is the default; repeated or none is refused", () => {
  assert.deepEqual(resolveIdentity({ parts: ["cliente", "folio"] }), ["cliente", "folio"]);
  for (const bad of [null, { parts: [] }, { parts: ["folio", "folio"] }, { parts: ["otro"] }]) assert.deepEqual(resolveIdentity(bad), ["titulo", "municipio"]);
  assert.equal(identitySchema.safeParse({ parts: ["folio", "folio"] }).success, false);
  assert.deepEqual(ownNameSchema.parse({ name: "  Casa   del  banco " }), { name: "Casa del banco" });
  assert.deepEqual(ownNameSchema.parse({ name: "   " }), { name: null });
  assert.equal(ownNameSchema.safeParse({ name: "x".repeat(161) }).success, false);
});

test("a list layout saved before has «Avalúo» first, and the rest as the person left it", () => {
  const layout = resolveValuationColumns({ columns: [{ key: "cliente", visible: true, width: 200 }, { key: "folio", visible: false, width: 96 }] });
  assert.deepEqual(layout.slice(0, 3).map((column) => [column.key, column.visible]), [["nombre", true], ["cliente", true], ["folio", false]]);
  const moved = resolveValuationColumns({ columns: [{ key: "cliente", visible: true, width: 200 }, { key: "nombre", visible: false, width: 240 }] });
  assert.deepEqual(moved.slice(0, 2).map((column) => [column.key, column.visible]), [["cliente", true], ["nombre", false]], "moved or hidden, it stays so");
});

const own = (over: Partial<Extract<StatusItemInput, { own: true }>> = {}): StatusItemInput => ({ own: true, key: "p-visita1", label: "En visita", color: "cian", hidden: false, stage: "en_edicion", ...over });
const firm = (...extra: StatusItemInput[]) => {
  const items = toStatusInputs(defaultStatusCatalog());
  items.splice(2, 0, ...extra);
  return items;
};

test("nothing is reopened: one left so reads as «En edición», everywhere", () => {
  const catalog = defaultStatusCatalog();
  assert.ok(!catalog.some((item) => /reab/i.test(item.label)));
  assert.equal(statusView(catalog, "REABIERTO").label, "En edición");
  assert.deepEqual(stageKeys("en_edicion"), ["EN_EDICION", "REABIERTO"]);
  assert.deepEqual(valuationPageWhere({ organizationId: 1, status: "en_edicion" }).estadoAvaluo, { SClave: { in: ["EN_EDICION", "REABIERTO"] } });
});

test("the firm's statuses: renamed, recolored, ordered, hidden, and its own inside an open stage", () => {
  const items = firm(own());
  items[0] = { ...items[0], label: "Por empezar", color: "rosa" } as StatusItemInput;
  const catalog = resolveStatusCatalog({ statuses: items });
  assert.deepEqual(catalog.map((item) => item.key), ["nuevo", "en_edicion", "p-visita1", "en_revision", "terminado", "cancelado"]);
  assert.deepEqual([catalog[0].label, catalog[0].pluralLabel, catalog[0].color], ["Por empezar", "Por empezar", "rosa"]);
  assert.equal(statusView(catalog, "EN_EDICION", "p-visita1").label, "En visita");
  // In another stage, or taken away, it is the stage's.
  assert.equal(statusView(catalog, "EN_REVISION", "p-visita1").label, "En revisión");
  assert.equal(statusView(catalog, "TERMINADO", "p-visita1").label, "Terminado");
  assert.equal(statusView(defaultStatusCatalog(), "EN_EDICION", "p-visita1").label, "En edición");
  assert.deepEqual(assignableStatuses(catalog, "REABIERTO").map((item) => item.key), ["en_edicion", "p-visita1"]);
  assert.deepEqual(assignableStatuses(catalog, "TERMINADO"), [], "concluded, it does not change");
  const hidden = resolveStatusCatalog({ statuses: firm(own({ hidden: true })) });
  assert.deepEqual(assignableStatuses(hidden, "EN_EDICION").map((item) => item.key), ["en_edicion"]);
  assert.ok(!shownStatuses(hidden, {}).some((item) => item.key === "p-visita1"));
  assert.ok(shownStatuses(hidden, { "p-visita1": 2 }).some((item) => item.key === "p-visita1"), "nothing disappears with valuations in it");
});

test("the list filters by a status of the firm, and by a stage without the ones that have their own", () => {
  const statusCatalog = resolveStatusCatalog({ statuses: firm(own()) });
  const mine = valuationPageWhere({ organizationId: 1, status: "p-visita1", statusCatalog });
  assert.deepEqual([mine.estadoAvaluo, mine.SEstadoPropio], [{ SClave: { in: ["EN_EDICION", "REABIERTO"] } }, "p-visita1"]);
  const stage = valuationPageWhere({ organizationId: 1, status: "en_edicion", statusCatalog });
  assert.deepEqual(stage.OR, [{ SEstadoPropio: null }, { SEstadoPropio: { notIn: ["p-visita1"] } }]);
});

test("what the settings refuse: a missing or repeated stage, two names alike, a finished stage, everything hidden", () => {
  const refused = (statuses: unknown[]) => statusesSchema.safeParse({ statuses }).success === false;
  assert.equal(refused(firm()), false);
  assert.ok(refused(firm().slice(1)));
  assert.ok(refused([...firm(), firm()[0]]));
  assert.ok(refused(firm(own({ label: "en edicion" }))), "accents and capitals do not tell two names apart");
  assert.ok(refused(firm(own({ label: "  " }))));
  assert.ok(refused(firm({ ...own(), stage: "terminado" } as never)));
  assert.ok(refused(firm({ ...own(), color: "#ff0000" } as never)));
  assert.ok(refused(firm(own({ key: "nuevo" }))));
  assert.ok(refused(firm().map((item) => ({ ...item, hidden: true }))));
  assert.deepEqual(resolveStatusCatalog({ statuses: "x" }), defaultStatusCatalog());
  for (const color of STATUS_COLORS) assert.ok(STATUS_COLOR_CLASSES[color].dot);
});

test("Inicio: what is being worked on, by its name, the last one on top; what waits comes folded", () => {
  const [view] = defaultStatusCatalog();
  const valuation = (folio: string, name: string) => ({ id: folio, folio, name, detail: `${folio} · Cliente`, propertyKindName: "Casa", status: view, inside: folio === "F-2" ? "Ana Inventada" : null, updatedAt: new Date(0) });
  const html = renderToStaticMarkup(<RecentValuations valuations={[valuation("F-1", "Casa Los Fresnos"), valuation("F-2", "Bodega 4")]} />);
  assert.match(html, /data-last-valuation="F-1"/);
  assert.match(html, /text-xl[^>]*data-valuation-name="">Casa Los Fresnos</);
  assert.match(html, /Ana Inventada está dentro/);
  const attention = renderToStaticMarkup(<AttentionPanel items={[{ id: "a", folio: "F-1", name: "Casa", detail: "", status: "en_edicion", updatedAt: new Date(0), comparables: 0, reasons: ["no-comparables"], idleDays: 3 }]} />);
  assert.match(attention, /<details class=[^>]*data-attention="">/, "folded, not in the way");
});

const screen = (stop: EditLockStop, over: Partial<Parameters<typeof EditLockScreen>[0]> = {}) => renderToStaticMarkup(
  <EditLockScreen object="AVALUO" stop={stop} title="Casa Los Fresnos" previewHref="/avaluos/x/dictamen" backHref="/avaluos" backLabel="Volver a Avalúos" canRelease={false} pending={false} kept={false}
    onRetry={() => undefined} onContinueHere={() => undefined} onRelease={() => undefined} onReload={() => undefined} {...over} />,
);
const ana = { name: "Ana Inventada", since: "2026-12-01T16:52:00.000Z", sameUser: false, device: "Chrome en Windows" };

test("the denied screen says it in the client's words, with who is inside and since when, and what can be done", () => {
  const html = screen({ kind: "taken", holder: ana, paused: false });
  for (const text of ["Acceso denegado: otro usuario está dentro de este avalúo en este momento", "Ana Inventada", "10:52", "Chrome en Windows", "Reintentar", "Ver vista previa", "Volver a Avalúos"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Continuar aquí|Liberar/);
  assert.match(screen({ kind: "taken", holder: ana, paused: false }, { canRelease: true }), /Liberar…/);
  const mine = screen({ kind: "taken", holder: { ...ana, sameUser: true }, paused: false }, { canRelease: true });
  assert.match(mine, /Continuar aquí/);
  assert.doesNotMatch(mine, /Acceso denegado|Liberar|Reintentar/);
  assert.doesNotMatch(screen({ kind: "taken", holder: ana, paused: false }, { previewHref: null }), /Ver vista previa/);
});

test("the lock's words and requests", () => {
  const now = new Date("2026-12-01T18:00:00.000Z");
  assert.match(lockMoment(ana.since, now), /^hoy a las 10:52/);
  assert.match(lockMoment("2026-11-30T16:52:00.000Z", now), /^el 30 de noviembre a las 10:52/);
  assert.match(refusalText("AVALUO", ana, now), /Ana Inventada está dentro de este avalúo desde hoy a las 10:52/);
  assert.equal(deviceName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605 Version/17 Safari/605"), "Safari en Mac");
  assert.equal(deviceName(null), "");
  assert.equal(editLockRequestSchema.safeParse({ action: "salir", tab: "abcd", leaving: true }).success, true);
  for (const bad of [{ action: "entrar" }, { action: "latir", tab: "abcd", extra: 1 }, { action: "x", tab: "abcd" }, { action: "entrar", tab: "x".repeat(61) }]) assert.equal(editLockRequestSchema.safeParse(bad).success, false);
});

test("a paused page sends nothing to its valuation, and everything else as always", () => {
  const target = { object: "AVALUO" as const, id: "u-1" };
  setEditPaused(target, true);
  assert.deepEqual(["/avaluos/u-1", "/avaluos/u-1/full", "/avaluos/u-1?x=1", "/avaluos/u-12/full", "/comparables/u-1"].map(isEditPaused), [true, true, true, false, false]);
  setEditPaused({ object: "PLANTILLA", id: "u-1" }, false);
  assert.equal(isEditPaused("/avaluos/u-1/full"), true, "another's door does not open this one");
  setEditPaused(target, false);
  assert.equal(isEditPaused("/avaluos/u-1/full"), false);
});
