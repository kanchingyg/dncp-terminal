import { afterAll, beforeEach, expect, test } from "bun:test";
import vehiculos from "@/data/fixtures/ocds-vehiculos.json";
import { run } from "@/cli";
import { parsePortalCsv } from "@/lib/portal-search";

// Rows as the live portal CSV sent them on 2026-12-21 (three of 45 for "courier").
const CSV = `planificacion_slug;convocatoria_slug;adjudicacion_slug;precalificacion_slug;convenio_slug;nro_licitacion;nombre_licitacion;tipo_procedimiento;categoria;convocante;_etapa_licitacion;etapa_licitacion;fecha_entrega_oferta;tipo_licitacion;fecha_estimada;fecha_publicacion_convocatoria;geo
1f00992b-96df-6e60-bd6d-7bb6f1f86c83;1f0713b3-67db-6c78-b843-9bcba098c8d9;1f097d33-2292-627a-a3d7-e70b7dc44893;;;466483;"SERVICIO DE COURIER PARA LA DNIT";"MCN - Menor cuantía nacional";"78000000 - Servicios de Transporte Almacenaje y Correo";"Dirección Nacional de Ingresos Tributarios";ADJ;Adjudicada;"2025-08-29 09:00:00";tradicional;"2025-08-31 00:00:00";"2025-08-19 14:25:07";
1f00dddb-0000-6e60-bd6d-7bb6f1f86c83;;;;;468823;"LMCN N° 22/2025  ""SERVICIO DE COURIER PARA EL MTESS; PLURIANUAL""";"MCN - Menor cuantía nacional";"78000000 - Servicios de Transporte Almacenaje y Correo";MTESS;CONV;"En Convocatoria (Abierta)";"2025-10-23 09:00:00";tradicional;;"2025-10-13 08:00:00";
`;

const realFetch = globalThis.fetch;
let urls: string[] = [];
let reply: (url: string) => Response = () => new Response("", { status: 500 });

beforeEach(() => {
  urls = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    return reply(url);
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

test("the portal CSV parser handles doubled quotes, separators inside quotes and links", () => {
  const rows = parsePortalCsv(CSV);
  expect(rows.map((row) => row.id)).toEqual(["466483", "468823"]);
  expect(rows[1]?.title).toBe('LMCN N° 22/2025 "SERVICIO DE COURIER PARA EL MTESS; PLURIANUAL"');
  expect(rows[0]?.url).toBe(
    "https://www.contrataciones.gov.py/licitaciones/adjudicacion/1f097d33-2292-627a-a3d7-e70b7dc44893/resumen-adjudicacion.html",
  );
  expect(rows[1]?.url).toBeNull();
  expect(() => parsePortalCsv("<html>")).toThrow();
});

test("search asks the portal once, filters and sorts newest first", async () => {
  reply = () => new Response(CSV);
  const all = await run(["search", "courier"]);
  expect(all.code).toBe(0);
  expect((all.body.rows as Array<{ id: string }>).map((row) => row.id)).toEqual(["468823", "466483"]);
  expect(urls).toEqual(["https://www.contrataciones.gov.py/buscador/licitaciones.csv?nro_nombre_licitacion=courier"]);
  const open = await run(["search", "courier", "--open"]);
  expect((open.body.rows as Array<{ id: string }>).map((row) => row.id)).toEqual(["468823"]);
});

test("search --amounts joins budget and awards from each record", async () => {
  reply = (url) => (url.includes(".csv") ? new Response(CSV) : Response.json(vehiculos));
  const { body } = await run(["search", "courier", "--limit", "1", "--amounts"]);
  const row = (body.rows as Array<Record<string, unknown>>)[0];
  expect(row?.budgetPyg).toBe(8_340_421_437);
  expect(row?.awards).toHaveLength(2);
  expect(urls[1]).toEndWith("/ocds/record/ocds-03ad3f-468823-1");
});

test("record returns every item and the awards; a 429 is reported as rate limited", async () => {
  reply = () => Response.json(vehiculos);
  const { code, body } = await run(["record", "487151"]);
  expect(code).toBe(0);
  expect(body.ocid).toBe("ocds-03ad3f-487151-1");
  expect(body.itemCount).toBe((body.items as unknown[]).length);
  reply = () => new Response("", { status: 429 });
  expect(await run(["record", "487151"])).toMatchObject({ code: 1, body: { ok: false, rateLimited: true } });
});

test("bad usage exits 2 without any request", async () => {
  for (const argv of [[], ["nope"], ["search"], ["record", "../x"], ["search", "a", "--limit", "0"], ["list", "--bogus"]]) {
    expect((await run(argv)).code).toBe(2);
  }
  expect(urls).toEqual([]);
});
