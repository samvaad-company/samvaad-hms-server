/**
 * The patient mobile app's gateway: the sign-in, the response shape and the error shape the app was written against.
 *
 * The app does not understand the staff API's `{ data }` / `{ error: { code, message } }` envelope. It reads:
 *   success  { "ok": true, ...fields }          (HTTP 200/201; the data sits next to `ok`)
 *   failure  { "ok": false, "error": "a plain sentence" }   (any non-2xx; the sentence is shown to the patient as written)
 * A 401 makes the app log the patient out, so it is used only for a missing, wrong or expired login token.
 *
 * Who the patient is comes ONLY from the login token (`Authorization: Bearer <token>`), never from the request. The token is signed with the
 * server's secret for the purpose "mobile-login" (so a staff session or any other token can never be used here) and lasts 7 days.
 * If MOBILE_APP_KEY is set, every call must also carry `x-app-key: <that key>`: that identifies the app, it never replaces the token.
 */
import { timingSafeEqual } from "node:crypto";
import { ApiResponse, type ApiRequest } from "@/http/web";
import { AppError, ValidationError, isAppError, type FieldError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { patientsRepo } from "@/repositories";
import { type PatientRow } from "@/db/tables";
import { signPayload, verifyPayload } from "@/auth/session";
import { getRec } from "@/mobile/store";
import { hospitalAccess } from "@/auth/tenant-gate";
import { moduleForApiSegment } from "@shared/types/modules";

export const LOGIN_PURPOSE = "mobile-login";
export const LOGIN_TTL_SECONDS = 7 * 24 * 3600;

export interface MobileCtx {
  req: ApiRequest;
  url: URL;
  params: Record<string, string>;
  /** The signed-in patient (absent on the routes that need no login). */
  patient: PatientRow;
  /** The phone number this login was made with. */
  phone: string;
}
export type MobileResult = Record<string, unknown> | Response | undefined;

const NO_STORE = { "Cache-Control": "private, no-store" };

export function reply(data: Record<string, unknown> = {}, status = 200): ApiResponse {
  return ApiResponse.json({ ok: true, ...data }, { status, headers: NO_STORE });
}
export const replyCreated = (data: Record<string, unknown> = {}) => reply(data, 201);
export function failure(status: number, error: string, extra: Record<string, unknown> = {}): ApiResponse {
  return ApiResponse.json({ ok: false, error, ...extra }, { status, headers: NO_STORE });
}

/** A failure that also tells the app a machine code (e.g. "OTP_INVALID") next to the sentence; the app may react to it and ignores it otherwise. */
export class CodedError extends AppError {
  readonly mobileCode: string;
  readonly extra: Record<string, unknown>;
  constructor(status: number, mobileCode: string, message: string, extra: Record<string, unknown> = {}) {
    super(status, status === 429 ? "RATE_LIMITED" : status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : status === 409 ? "CONFLICT" : status >= 500 ? "INTERNAL" : "BAD_REQUEST", message);
    this.mobileCode = mobileCode;
    this.extra = extra;
  }
}

const sentence = (f: FieldError): string => {
  const name = f.field.replace(/([A-Z])/g, " $1").toLowerCase();
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${f.message}`.replace(/\.$/, "") + ".";
};

/** The first problem of a validation error as a plain sentence. */
export function firstProblem(err: ValidationError): string {
  const fields = (err.details as { fields?: FieldError[] } | undefined)?.fields ?? [];
  return fields[0] ? sentence(fields[0]) : err.message;
}

function failureOf(err: unknown): ApiResponse {
  if (err instanceof ValidationError) {
    const fields = (err.details as { fields?: FieldError[] } | undefined)?.fields ?? [];
    return failure(err.status, fields[0] ? sentence(fields[0]) : err.message);
  }
  if (err instanceof CodedError) return failure(err.status, err.message, { code: err.mobileCode, ...err.extra });
  if (isAppError(err)) return failure(err.status, err.message);
  return failure(500, "Something went wrong. Please try again.");
}

const appKeyOk = (req: ApiRequest): boolean => {
  const want = process.env.MOBILE_APP_KEY;
  if (!want) return true;
  const given = Buffer.from(req.headers.get("x-app-key") ?? "", "utf8");
  const exp = Buffer.from(want, "utf8");
  return given.length === exp.length && timingSafeEqual(given, exp);
};

/** Turns a patient away when their hospital is disabled (or its subscription is blocked) — the patient app is refused, not only the staff app. */
export async function assertHospitalOpen(hospitalId: number | null | undefined): Promise<void> {
  if (hospitalId == null) return;
  const access = await hospitalAccess(hospitalId);
  if (!access.open) throw new CodedError(403, access.code ?? "HOSPITAL_DISABLED", access.message ?? "This hospital is not available right now.");
}

export async function issueLoginToken(patient: Pick<PatientRow, "id" | "hospital_id">, phone: string, extra: Record<string, unknown> = {}): Promise<string> {
  await assertHospitalOpen(patient.hospital_id);
  return (await signPayload(LOGIN_PURPOSE, { ...extra, pid: patient.id, hid: patient.hospital_id, phone }, LOGIN_TTL_SECONDS)).token;
}

/** The patient behind a Bearer token, or null. */
export async function patientFromRequest(req: ApiRequest): Promise<{ patient: PatientRow; phone: string } | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const payload = await verifyPayload<{ pid?: number; phone?: string }>(LOGIN_PURPOSE, token);
  if (!payload || typeof payload.pid !== "number") return null;
  const patient = (await patientsRepo.getRow(payload.pid)) as PatientRow | null;
  if (!patient) return null;
  return { patient, phone: String(payload.phone ?? patient.phone ?? "") };
}

/**
 * A response, recognised by what it can do and not by `instanceof`: the server runtime swaps in its own global Response class after this
 * code is loaded, so an `instanceof Response` check passes in tests and fails in the running server.
 */
const isResponse = (v: unknown): v is Response => !!v && typeof v === "object" && typeof (v as Response).arrayBuffer === "function" && typeof (v as Response).status === "number" && !!(v as Response).headers;

type Handler = (ctx: MobileCtx) => Promise<MobileResult> | MobileResult;

/** Wrap a mobile route: app key, login (unless `auth: false`), the response shape, and one place for errors. */
export function mobile(handler: Handler, opts: { auth?: boolean } = {}) {
  const needsLogin = opts.auth !== false;
  return async (req: ApiRequest, routeCtx: { params: Promise<Record<string, string>> }): Promise<Response> => {
    const start = Date.now();
    const log = logger.child({ method: req.method, path: new URL(req.url).pathname });
    try {
      if (!appKeyOk(req)) return failure(403, "This app is not allowed to use the service.");
      let patient: PatientRow | null = null;
      let phone = "";
      if (needsLogin) {
        const who = await patientFromRequest(req);
        if (!who) return failure(401, "Please log in again.");
        patient = who.patient;
        phone = who.phone;
        await assertHospitalOpen(patient.hospital_id);
        // A module the hospital does not have (e.g. appointments, bills) refuses its patient-app routes too.
        const mod = moduleForApiSegment(new URL(req.url, "http://localhost").pathname.split("/")[3] ?? "", true);
        if (mod && patient.hospital_id != null && (await hospitalAccess(patient.hospital_id)).modules[mod.key] === false) {
          throw new CodedError(403, "MODULE_DISABLED", `${mod.label} is not available at this hospital.`);
        }
      }
      const out = await handler({ req, url: new URL(req.url, "http://localhost"), params: await routeCtx.params, patient: patient as PatientRow, phone });
      const res = isResponse(out) ? out : reply((out ?? {}) as Record<string, unknown>);
      log.info("mobile.ok", { status: res.status, ms: Date.now() - start });
      return res;
    } catch (err) {
      if (isAppError(err) && err.status < 500) log.warn("mobile.failed", { status: err.status, message: err.message });
      else log.error("mobile.unhandled", { error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined });
      return failureOf(err);
    }
  };
}

export async function jsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

/** The id from a path or query value, as a positive whole number (else 404, so ids can't be probed). */
export function idOf(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new AppError(404, "NOT_FOUND", "We couldn't find that.");
  return n;
}

/** The patient as the app shows them (ids are strings). */
export async function patientView(p: PatientRow) {
  const photo = await getRec("photo", p.id, "main");
  return {
    id: String(p.id), name: p.name, phone: p.phone ?? "", email: p.email ?? "", gender: p.gender ?? "", age: p.age ?? 0, dob: p.dob ?? null,
    bloodGroup: p.blood_group ?? "", address: [p.address, p.city].filter(Boolean).join(", "), hospitalId: String(p.hospital_id),
    patientCode: p.patient_code ?? "", photoUrl: (photo?.data.url as string | undefined) ?? null,
  };
}
