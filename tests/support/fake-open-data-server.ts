/**
 * Local stand-ins for the open data the blog reads (docs/BLOG.md): the
 * Banco de México SIE API (/banxico/series/{ids}/datos/{start}/{end}, token
 * in the Bmx-Token header), INEGI's indicator API (/inegi/INDICATOR/{id}/es/00/false/BIE-BISE/2.0/{token})
 * and the DOF's summary feed (/dof/sumario.xml, in ISO-8859-1 with its
 * accents as HTML entities, as the real one). Every value is invented.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export const FAKE_BANXICO_TOKEN = "fake-banxico-token-0000000000000000000000000000000000000000000000";
export const FAKE_INEGI_TOKEN = "00000000-fake-inegi-token-000000000000";

const pad = (value: number) => String(value).padStart(2, "0");
const ddmmyyyy = (date: Date) => `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;

/** Daily invented values from `days` ago until `now`, rising by `step` a day. */
function daily(now: Date, days: number, start: number, step: number, decimals: number) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now.getTime() - (days - 1 - index) * 86_400_000);
    return { fecha: ddmmyyyy(date), dato: (start + step * index).toFixed(decimals) };
  });
}

/** Monthly invented values: the last `months` months before `now`, «2026/10». */
function monthly(now: Date, months: number, start: number, step: number) {
  return Array.from({ length: months }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + index, 1));
    return { TIME_PERIOD: `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}`, OBS_VALUE: (start + step * index).toFixed(3) };
  });
}

export type DofFixture = { code: string; office: string; title: string; date: Date };

export function dofFeed(items: readonly DofFixture[]) {
  const escape = (text: string) => text.replace(/[áéíóúñÁÉÍÓÚÑ]/g, (letter) => {
    const plain = letter.normalize("NFD")[0];
    return letter.toLowerCase() === "ñ" ? `&${plain}tilde;` : `&${plain}acute;`;
  });
  return [
    '<?xml version="1.0" encoding="ISO-8859-1" ?>',
    "<rss version=\"2.0\"><channel><title>DOF - Sumario</title>",
    ...items.map((item) => [
      "<item>",
      `<title>${escape(item.office)}</title>`,
      `<link><![CDATA[https://dof.gob.mx/nota_detalle.php?codigo=${item.code}&fecha=${ddmmyyyy(item.date)}]]></link>`,
      `<description><![CDATA[${escape(item.title)}]]></description>`,
      `<valueDate>${ddmmyyyy(item.date)}</valueDate>`,
      "</item>",
    ].join("")),
    "</channel></rss>",
  ].join("\n");
}

export async function startFakeOpenDataServer(options: { now?: Date; dof?: DofFixture[]; failInegi?: string[] } = {}) {
  const now = options.now ?? new Date();
  const requests: Array<{ path: string; token: string | undefined }> = [];
  const banxico: Record<string, { titulo: string; datos: Array<{ fecha: string; dato: string }> }> = {
    SF43718: { titulo: "Tipo de cambio Pesos por dólar E.U.A. FIX (inventado)", datos: [...daily(now, 60, 18.1, 0.001, 4), { fecha: ddmmyyyy(now), dato: "N/E" }] },
    SF61745: { titulo: "Tasa objetivo (inventada)", datos: daily(now, 60, 7.25, 0, 2) },
    SF60648: { titulo: "TIIE a 28 días (inventada)", datos: daily(now, 60, 7.5, -0.001, 4) },
    SF60633: { titulo: "Cetes a 28 días (inventados)", datos: daily(now, 60, 7.1, 0, 2) },
    SP68257: { titulo: "Valor de UDIS (inventado)", datos: daily(now, 60, 8.5, 0.0005, 6) },
  };
  const inegi: Record<string, Array<{ TIME_PERIOD: string; OBS_VALUE: string }>> = {
    "910392": monthly(now, 14, 140, 0.5),
    "737121": monthly(now, 14, 105, 0.1),
    "735879": [1, 2, 3, 4].flatMap((quarter) => [{ TIME_PERIOD: `${now.getUTCFullYear() - 1}/${pad(quarter)}`, OBS_VALUE: String(25_000_000 + quarter * 100_000) }]),
  };
  const xml = Buffer.from(dofFeed(options.dof ?? []), "latin1");

  const server: Server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? "").split("?")[0]);
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (path.startsWith("/banxico/series/")) {
      requests.push({ path, token: request.headers["bmx-token"] as string | undefined });
      if (request.headers["bmx-token"] !== FAKE_BANXICO_TOKEN) return send(400, { error: { mensaje: "Token inválido" } });
      const ids = path.split("/")[3].split(",");
      return send(200, { bmx: { series: ids.map((id) => ({ idSerie: id, ...(banxico[id] ?? { titulo: "", datos: [] }) })) } });
    }
    if (path.startsWith("/inegi/INDICATOR/")) {
      const parts = path.split("/");
      const [id, token] = [parts[3], parts[9]];
      requests.push({ path: parts.slice(0, 9).join("/"), token });
      if (token !== FAKE_INEGI_TOKEN) return send(200, ["ErrorInfo:No autorizado", "ErrorDetails:No autorizado", "ErrorCode:110"]);
      if (options.failInegi?.includes(id)) return send(500, { error: "falla inventada" });
      return send(200, { Header: { Name: "Datos compactos BISE" }, Series: [{ INDICADOR: id, FREQ: "8", UNIT: "96", OBSERVATIONS: inegi[id] ?? [] }] });
    }
    if (path === "/dof/sumario.xml") {
      requests.push({ path, token: undefined });
      response.writeHead(200, { "content-type": "text/xml" });
      return response.end(xml);
    }
    send(404, { error: "no existe" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    requests,
    env: { BANXICO_API_BASE_URL: `${url}/banxico`, INEGI_API_BASE_URL: `${url}/inegi`, DOF_FEED_URL: `${url}/dof/sumario.xml` },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
