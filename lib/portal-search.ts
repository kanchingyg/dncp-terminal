import { DNCP_ORIGIN, dncpText } from "@/lib/dncp-limit";

/** One row of the DNCP portal search (`/buscador/licitaciones.csv`). It carries no amounts. */
export type PortalRow = {
  id: string;
  title: string;
  buyer: string;
  category: string;
  method: string;
  stage: string;
  publishedAt: string | null;
  deadline: string | null;
  url: string | null;
};

/** `;`-separated, quotes doubled inside quoted fields, optional BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field !== "" || row.length > 0) rows.push([...row, field]);
  return rows;
}

const SLUG = /^[A-Za-z0-9-]{6,80}$/;

export function parsePortalCsv(text: string): PortalRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header?.includes("nro_licitacion")) throw new Error("El buscador de la DNCP no devolvió el CSV esperado");
  return rows.flatMap((cells) => {
    const get = (name: string) => (cells[header.indexOf(name)] ?? "").replace(/\s+/g, " ").trim();
    const id = get("nro_licitacion");
    if (!/^\d+$/.test(id)) return [];
    const award = get("adjudicacion_slug");
    const call = get("convocatoria_slug");
    const path = SLUG.test(award)
      ? `adjudicacion/${award}/resumen-adjudicacion.html`
      : SLUG.test(call)
        ? `convocatoria/${call}.html`
        : null;
    return [
      {
        id,
        title: get("nombre_licitacion"),
        buyer: get("convocante"),
        category: get("categoria"),
        method: get("tipo_procedimiento"),
        stage: get("etapa_licitacion"),
        publishedAt: get("fecha_publicacion_convocatoria") || null,
        deadline: get("fecha_entrega_oferta") || null,
        url: path ? `${DNCP_ORIGIN}/licitaciones/${path}` : null,
      },
    ];
  });
}

/** Searches the whole DNCP register by title or ID, newest call first. */
export async function searchPortal(
  words: string,
): Promise<{ ok: true; rows: PortalRow[] } | { ok: false; status: number; message: string }> {
  const params = new URLSearchParams({ nro_nombre_licitacion: words });
  const result = await dncpText(`/buscador/licitaciones.csv?${params.toString()}`);
  if (!result.ok) return { ok: false, status: result.status, message: result.message };
  try {
    const rows = parsePortalCsv(result.body);
    rows.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
    return { ok: true, rows };
  } catch (error) {
    return { ok: false, status: 502, message: error instanceof Error ? error.message : "CSV inválido" };
  }
}
