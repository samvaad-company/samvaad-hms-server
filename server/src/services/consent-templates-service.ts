/**
 * Consent templates. The built-in forms live in code (`consent-catalog.ts`); a hospital writes its own here, once, and
 * every patient's consent can then be made from it. A template has a title and body per language (English is required;
 * Hindi and Gujarati are optional — a patient is only offered the languages the form has). Placeholders such as
 * `{{patient_name}}` or `{{surgery_name}}` are filled in when a consent is made, and the finished wording is copied onto
 * the consent, so editing or deleting a template later never changes a consent that has already been issued.
 *
 * The OT forms (surgery and anaesthesia consent) are put into every hospital's master the first time it is read, from
 * the wording of the paper forms; they are the hospital's to edit or switch off.
 */
import { randomBytes } from "node:crypto";
import { consentTemplatesRepo } from "@/repositories";
import { type ConsentTemplateRow } from "@/db/tables";
import { ConflictError, ValidationError } from "@/lib/errors";
import { localDate } from "@/lib/clock";
import { withKeyLocks } from "@/lib/key-lock";
import { OT_STARTER_TEMPLATES } from "@/services/ot-consent-starters";
import { BUILT_IN_OT_ROLES, OT_CONSENT_ROLES, type OtConsentRole } from "@shared/types/ot-sheets";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";
import { scopeToHospital, assertOwnedByHospital, requireHospitalId } from "@/services/hospital-scope";
import { type ConsentTemplateDTO } from "@shared/types/api";
import { CONSENT_FORMS, CONSENT_LANGUAGES, type ConsentLanguage } from "@shared/types/consent-catalog";

const MAX_TITLE = 120;
const MAX_BODY = 12000;
const PLACEHOLDER_NAMES = ["patient_name", "age", "date", "uhid", "ipd_no", "diagnosis", "surgery_name", "surgeon", "anaesthetist", "risks"] as const;
export const PLACEHOLDERS = PLACEHOLDER_NAMES.map((n) => `{{${n}}}`);
/** What an unknown value prints as, so it can be written in by hand. */
const BLANK = "........................";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const prettyDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

export interface ConsentVars {
  patientName: string;
  age: number | null;
  uhid?: string;
  ipdNo?: string;
  diagnosis?: string;
  surgeryName?: string;
  /** Doctor names; a leading "Dr." is dropped because the wording already says Dr. */
  surgeon?: string;
  anaesthetist?: string;
  risks?: string;
}

const bare = (name: string | undefined) => (name ?? "").replace(/^\s*(dr\.?\s+|dr\.)/i, "").trim();

/** Fill the `{{…}}` placeholders in a piece of wording. */
export function fillPlaceholders(text: string, vars: ConsentVars): string {
  const values: Record<(typeof PLACEHOLDER_NAMES)[number], string> = {
    patient_name: vars.patientName,
    age: vars.age != null ? String(vars.age) : "",
    date: prettyDate(localDate()),
    uhid: vars.uhid || BLANK,
    ipd_no: vars.ipdNo || BLANK,
    diagnosis: vars.diagnosis || BLANK,
    surgery_name: vars.surgeryName || BLANK,
    surgeon: bare(vars.surgeon) || BLANK,
    anaesthetist: bare(vars.anaesthetist) || BLANK,
    risks: vars.risks || BLANK,
  };
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (all, name: string) => values[name.toLowerCase() as keyof typeof values] ?? all);
}

const builtIns = (): ConsentTemplateDTO[] =>
  CONSENT_FORMS.map((f) => ({ key: f.key, id: null, builtIn: true, titles: { ...f.title }, bodies: { ...f.body }, languages: [...CONSENT_LANGUAGES], active: true, otRole: BUILT_IN_OT_ROLES[f.key]?.[0] ?? null, starter: false }));

const toDto = (r: ConsentTemplateRow): ConsentTemplateDTO => ({
  key: r.key, id: r.id, builtIn: false, titles: r.titles ?? {}, bodies: r.bodies ?? {},
  languages: CONSENT_LANGUAGES.filter((l) => (r.bodies ?? {})[l]), active: r.active !== false,
  otRole: (r.ot_role as OtConsentRole) || null, starter: OT_STARTER_TEMPLATES.some((s) => s.key === r.key),
});

async function ownRows(actor: Session): Promise<ConsentTemplateRow[]> {
  const { rows } = await consentTemplatesRepo.listRows(scopeToHospital({ unpaged: true, sort: [{ column: "id", direction: "asc" }] }, actor));
  return rows as ConsentTemplateRow[];
}

/** Put the OT forms into this hospital's master if they aren't there yet. */
async function withStarters(actor: Session): Promise<ConsentTemplateRow[]> {
  const rows = await ownRows(actor);
  const hospitalId = actor.hospitalId;
  if (hospitalId == null || OT_STARTER_TEMPLATES.every((s) => rows.some((r) => r.key === s.key))) return rows;
  return withKeyLocks([`consent-starters:${hospitalId}`], async () => {
    const now = await ownRows(actor);
    for (const s of OT_STARTER_TEMPLATES) {
      if (now.some((r) => r.key === s.key)) continue;
      now.push((await consentTemplatesRepo.create({ hospital_id: hospitalId, key: s.key, titles: s.titles, bodies: s.bodies, ot_role: s.otRole, active: true, created_by: "System" })) as ConsentTemplateRow);
    }
    return now;
  });
}

/** The built-in forms, then the hospital's own (oldest first). */
export async function listTemplates(actor: Session): Promise<ConsentTemplateDTO[]> {
  return [...builtIns(), ...(await withStarters(actor)).map(toDto)];
}

/** The template a consent is made from: a built-in one, or one of the hospital's that is switched on. */
export async function resolveTemplate(key: string, actor: Session): Promise<ConsentTemplateDTO> {
  const found = (await listTemplates(actor)).find((t) => t.key === key);
  if (!found || !found.active) throw new ValidationError([{ field: "template", message: "choose one of the listed forms" }]);
  return found;
}

/** Read and check the wording posted for a template. English is required; another language needs both its title and body. */
function parseWording(body: Record<string, unknown>, existing?: ConsentTemplateRow): { titles: Record<string, string>; bodies: Record<string, string> } {
  const inTitles = (body.titles ?? {}) as Record<string, unknown>;
  const inBodies = (body.bodies ?? {}) as Record<string, unknown>;
  const titles: Record<string, string> = {};
  const bodies: Record<string, string> = {};
  const errors: { field: string; message: string }[] = [];
  for (const l of CONSENT_LANGUAGES as readonly ConsentLanguage[]) {
    const t = String(inTitles[l] ?? (existing && !(l in inTitles) ? existing.titles?.[l] ?? "" : "")).trim();
    const b = String(inBodies[l] ?? (existing && !(l in inBodies) ? existing.bodies?.[l] ?? "" : "")).trim();
    if (!t && !b) { if (l === "English") errors.push({ field: "titles.English", message: "an English title and text are required" }); continue; }
    if (t.length < 3) errors.push({ field: `titles.${l}`, message: `give the ${l} title (at least 3 characters)` });
    if (t.length > MAX_TITLE) errors.push({ field: `titles.${l}`, message: `the ${l} title is too long (${MAX_TITLE} characters at most)` });
    if (b.length < 20) errors.push({ field: `bodies.${l}`, message: `give the ${l} text (at least 20 characters)` });
    if (b.length > MAX_BODY) errors.push({ field: `bodies.${l}`, message: `the ${l} text is too long (${MAX_BODY} characters at most)` });
    titles[l] = t;
    bodies[l] = b;
  }
  const known = new Set<string>(PLACEHOLDER_NAMES);
  for (const l of Object.keys(bodies)) for (const m of `${titles[l]} ${bodies[l]}`.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
    if (!known.has(m[1].toLowerCase())) errors.push({ field: `bodies.${l}`, message: `{{${m[1]}}} isn't a placeholder — use ${PLACEHOLDERS.join(", ")}` });
  }
  if (errors.length) throw new ValidationError(errors);
  return { titles, bodies };
}

/** What the template counts as in the OT checklist; "" or null for nothing. */
function parseRole(value: unknown): OtConsentRole | "" {
  if (value == null || value === "") return "";
  if (!(OT_CONSENT_ROLES as readonly unknown[]).includes(value)) throw new ValidationError([{ field: "otRole", message: `must be one of ${OT_CONSENT_ROLES.join(", ")}` }]);
  return value as OtConsentRole;
}

export async function createTemplate(input: unknown, actor: Session): Promise<ConsentTemplateDTO> {
  const body = (input ?? {}) as Record<string, unknown>;
  const { titles, bodies } = parseWording(body);
  const dupe = (await listTemplates(actor)).find((t) => t.titles.English.trim().toLowerCase() === titles.English.toLowerCase());
  if (dupe) throw new ValidationError([{ field: "titles.English", message: `a form called "${dupe.titles.English}" already exists` }]);
  const row = await consentTemplatesRepo.create({
    hospital_id: requireHospitalId(actor), key: `custom-${randomBytes(4).toString("hex")}`, titles, bodies, ot_role: parseRole(body.otRole), active: body.active !== false, created_by: actor.name,
  });
  await audit(actor, "create", "consent-template", row.id, { title: titles.English });
  return toDto(row as ConsentTemplateRow);
}

async function ownedCustom(id: number, actor: Session): Promise<ConsentTemplateRow> {
  const row = await consentTemplatesRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Template");
  return row as ConsentTemplateRow;
}

/** Edit a custom template's wording or switch it on / off. Consents already made keep the wording they were made with. */
export async function updateTemplate(id: number, input: unknown, actor: Session): Promise<ConsentTemplateDTO> {
  const existing = await ownedCustom(id, actor);
  const body = (input ?? {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if ("titles" in body || "bodies" in body) {
    const w = parseWording(body, existing);
    const dupe = (await listTemplates(actor)).find((t) => t.key !== existing.key && t.titles.English.trim().toLowerCase() === w.titles.English.toLowerCase());
    if (dupe) throw new ValidationError([{ field: "titles.English", message: `a form called "${dupe.titles.English}" already exists` }]);
    patch.titles = w.titles;
    patch.bodies = w.bodies;
  }
  if ("active" in body) patch.active = body.active !== false;
  if ("otRole" in body) patch.ot_role = parseRole(body.otRole);
  const row = await consentTemplatesRepo.update(id, patch);
  await audit(actor, "update", "consent-template", id, { fields: Object.keys(patch) });
  return toDto(row as ConsentTemplateRow);
}

export async function deleteTemplate(id: number, actor: Session): Promise<void> {
  const existing = await ownedCustom(id, actor);
  if (OT_STARTER_TEMPLATES.some((s) => s.key === existing.key)) throw new ConflictError("This is one of the OT forms — edit its wording or switch it off instead");
  await consentTemplatesRepo.remove(id);
  await audit(actor, "delete", "consent-template", id, { title: existing.titles?.English });
}
