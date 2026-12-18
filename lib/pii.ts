/** Paraguay Ley Nº 7593/2025: omit natural-person contact identifiers; legal entities stay visible. */

const LEGAL_HINT =
  /\b(s\.?\s*a\.?|s\.?\s*r\.?\s*l\.?|e\.?\s*a\.?\s*s\.?|ltda\.?|ltd\.?|limitada|sociedad|empresa|cooperativa|fundaci[oó]n|municipalidad|ministerio|instituto|hospital|universidad|cnpj|s\.a\.s\.)\b/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g;
const CI_LABELED_RE =
  /\b(?:CI|C\.I\.|cedula|cédula)\s*(?:N[º°o.]?\s*)?[:#-]?\s*(?:\d{1,2}(?:[.\s]\d{3}){1,2}|\d{5,8})(?:[-–]\d)?\b/gi;
const CI_DOTTED_RE = /\b\d{1,2}\.\d{3}\.\d{3}(?:[-–]\d)?\b/g;
/** Natural-person CI check-digit form (6–7 body digits). */
const BARE_CI_RE = /\b\d{6,7}[-–]\d\b/g;
const PY_PERSON_RUC_RE = /\bPY-RUC-(\d{6,7})-(\d)\b/gi;
const CORPORATE_RUC_HOLD_RE = /\bRUC\s+(?:\d{8}|\d{2}\.\d{3}\.\d{3})(?:[-–]\d)?\b/gi;
const BARE_CORPORATE_RUC_RE = /\b\d{8}[-–]\d\b/g;
const BARE_CORPORATE_DOTTED_RE = /\b\d{2}\.\d{3}\.\d{3}[-–]\d\b/g;
const CNPJ_RE = /\bCNPJ\s+\d{14}\b/gi;
const PERSONAL_RUC_RE = /\bRUC\s+\d{6,7}(?:[-–]\d)?\b/gi;
const BARE_PERSONAL_ID_RE = /^(?:\d{1,2}\.?\d{3}\.?\d{3}|\d{6,8})[-–]\d$/;

function idBodyDigits(value: string): string {
  return value.replace(/[-–]\d$/, "").replace(/\D/g, "");
}

export function looksLikeLegalEntity(name: string | null | undefined): boolean {
  if (!name) return false;
  return LEGAL_HINT.test(name);
}

export function maskContactText(value: string | null | undefined): string | null {
  if (value == null) return null;
  let out = value;
  // Hold 8-digit corporate RUCs so phone heuristics cannot eat them.
  // Labeled CI runs first so "CI N° 12.345.678-9" still masks as personal ID.
  const held: string[] = [];
  const hold = (match: string) => {
    const token = `\uE000${held.length}\uE001`;
    held.push(match);
    return token;
  };
  out = out.replace(CORPORATE_RUC_HOLD_RE, hold);
  out = out.replace(CNPJ_RE, hold);
  out = out.replace(EMAIL_RE, "[email omitted]");
  out = out.replace(CI_LABELED_RE, "[CI omitted]");
  out = out.replace(BARE_CORPORATE_RUC_RE, hold);
  out = out.replace(BARE_CORPORATE_DOTTED_RE, hold);
  out = out.replace(CI_DOTTED_RE, (match) =>
    idBodyDigits(match).length <= 7 ? "[CI omitted]" : match,
  );
  out = out.replace(PERSONAL_RUC_RE, "[CI omitted]");
  out = out.replace(PY_PERSON_RUC_RE, "PY-RUC-[omitted]");
  out = out.replace(BARE_CI_RE, "[CI omitted]");
  out = out.replace(PHONE_RE, (match) => {
    const digits = match.replace(/\D/g, "");
    if (digits.length < 7) return match;
    return "[phone omitted]";
  });
  out = out.replace(/\uE000(\d+)\uE001/g, (_, index) => held[Number(index)] ?? "");
  return out;
}

/** Mask natural-person PY RUCs (6–7 body digits) and Brazilian CPFs (11 digits). CNPJ (14) stays. */
export function maskSupplierId(id: string | null | undefined): string | null {
  if (id == null) return null;
  const trimmed = id.trim();
  if (!trimmed) return null;
  const py = trimmed.match(/^PY-RUC-(\d+)-(\d)$/i);
  if (py) {
    const body = py[1] ?? "";
    if (body.length <= 7) return "PY-RUC-[omitted]";
    return trimmed;
  }
  if (BARE_PERSONAL_ID_RE.test(trimmed) && idBodyDigits(trimmed).length <= 7) {
    return "[CI omitted]";
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11) return "[CPF omitted]";
  if (digits.length === 14) return `CNPJ ${digits}`;
  return trimmed;
}

function stripNameNoise(value: string): string {
  return value
    .replace(/\[(?:ci|phone|email|cpf)\s+omitted\]/gi, " ")
    .replace(/PY-RUC-\[omitted\]/gi, " ")
    .replace(/[()[\]{}]/g, " ")
    .replace(/\b(?:n\/?a|null|undefined|unknown|ruc|cnpj|cpf|ci)\b/gi, " ")
    .replace(/(?:^|\s)[-–—]+(?=\s|$)/g, " ")
    .replace(/[.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Uruguayan sole traders have a RUT too, so keep the id only when the name is a legal entity. */
export function maskUyRut(id: string | null | undefined, name: string | null | undefined): string | null {
  if (!id?.trim()) return null;
  return looksLikeLegalEntity(name) ? maskSupplierId(id) : "[RUT omitted]";
}

/** Company tax ID for display: PY RUCs of legal entities start with 80; CNPJ has 14 digits. */
export function companyRuc(id: string | null | undefined): string | null {
  const trimmed = id?.trim() ?? "";
  const py = trimmed.match(/^(?:PY-RUC-)?(80\d{6}-\d)$/i);
  if (py) return `RUC ${py[1]}`;
  return /^CNPJ \d{14}$/.test(trimmed) ? trimmed : null;
}

/** Pass the supplier id when known: a company RUC keeps names without "S.A." or similar in full. */
export function displayPartyName(name: string | null | undefined, id?: string | null): string | null {
  if (!name) return null;
  if (companyRuc(maskSupplierId(id)) || id?.startsWith("seed-ruc-")) {
    return maskContactText(name)?.trim() || null;
  }
  // Legal entities first so corporate "RUC 80012345-6" is never treated as a CI.
  if (looksLikeLegalEntity(name)) {
    return maskContactText(name)?.trim() || null;
  }
  const cleaned = maskContactText(name)?.trim() ?? "";
  if (!cleaned) return null;
  if (looksLikeLegalEntity(cleaned)) return cleaned;
  const plain = stripNameNoise(cleaned);
  if (!plain) return null;
  if (looksLikeLegalEntity(plain)) return plain;
  const parts = plain.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && parts.every((part) => /^[\p{L}.'-]+$/u.test(part))) {
    const first = parts[0] ?? "";
    return `${first[0] ?? ""}· ${parts[parts.length - 1]}`;
  }
  return plain;
}
