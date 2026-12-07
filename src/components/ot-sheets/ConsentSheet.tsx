"use client";

/**
 * A consent sheet of an OT file. The wording comes from the consent master (Masters → Consent forms) in English, Hindi or
 * Gujarati; making one copies it for this surgery. It is then printed on the paper layout, signed on paper or on a phone
 * with the same buttons as any other consent, and the checklist ticks itself once it is signed.
 */
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { api } from "@/lib/api/client";
import { useList, useMutation } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { ConsentRow } from "@/components/consents/ConsentRow";
import { patientLanguage } from "@/components/consents/NewConsentDrawer";
import { FormRow, FormSelect } from "@/components/shared/FormRow";
import { ErrorNote, attempt, outlineBtn, primaryBtn } from "@/components/mrd/shared";
import { useOtPrinter } from "@/components/ot-sheets/OtPrint";
import { CONSENT_LANGUAGES, LANGUAGE_NAME, LANGUAGE_TAG, type ConsentLanguage } from "@/types/consent-catalog";
import type { ConsentDTO, ConsentTemplateDTO } from "@/types/api";
import { BUILT_IN_OT_ROLES, OT_CONSENT_ROLE_LABEL, type OtConsentRole, type OtFileDTO } from "@/types/ot-sheets";

const POLL_MS = 5000;

const rolesOf = (t: ConsentTemplateDTO): string[] => BUILT_IN_OT_ROLES[t.key] ?? (t.otRole ? [t.otRole] : []);

export function ConsentSheet({ file, role, reload }: { file: OtFileDTO; role: "surgery" | "anaesthesia"; reload: () => void }) {
  const { can } = useAuth();
  const canSee = can("consents", "read");
  const canMake = can("consents", "write");
  // The surgery sheet also holds the blood and high-risk consents.
  const roles: OtConsentRole[] = role === "surgery" ? ["surgery", "blood", "high-risk"] : ["anaesthesia"];
  const { items: templates, loading: loadingForms } = useList<ConsentTemplateDTO>(canSee ? "/consents/templates" : null);
  const { items: all, reload: reloadConsents } = useList<ConsentDTO>(canSee && file.patientId ? `/patients/${file.patientId}/consents` : null);
  const refs = file.consents.filter((c) => c.roles.some((r) => roles.includes(r)));
  const mine = all.filter((c) => refs.some((r) => r.id === c.id));
  const offered = templates.filter((t) => t.active && rolesOf(t).some((r) => (roles as string[]).includes(r)));
  const preferred = offered.find((t) => t.key === `ot-${role}`) ?? offered[0];

  const [key, setKey] = useState("");
  const [lang, setLang] = useState<ConsentLanguage | null>(null);
  const [english, setEnglish] = useState(false);
  const form = offered.find((t) => t.key === key) ?? preferred;
  const languages = CONSENT_LANGUAGES.filter((l) => form?.languages.includes(l));
  const theirs = patientLanguage(file.patient.language);
  const language: ConsentLanguage = lang && languages.includes(lang) ? lang : languages.includes(theirs) ? theirs : "English";
  const { run, loading, error } = useMutation();
  const printer = useOtPrinter();
  const waiting = mine.some((c) => c.status === "Waiting");
  // The id just made, until the lists have caught up: the button stays busy, so the form isn't made twice.
  const [madeId, setMadeId] = useState<number | null>(null);
  const arriving = madeId != null && !mine.some((c) => c.id === madeId);

  // A patient signing on their phone changes nothing here, so look again while a link is out.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { reloadConsents(); reload(); }, POLL_MS);
    return () => clearInterval(t);
  }, [waiting, reload, reloadConsents]);

  // A consent belongs to a patient record; some old admissions were entered by name only.
  if (file.patientId == null) {
    return <p className="rounded-[10px] border border-[#f3cf7d] bg-[#fff2d6] px-4 py-3 text-[13px] text-[#8a5300]">This admission isn&apos;t linked to a registered patient, so a consent can&apos;t be made or signed here. Admissions made from a registered patient can. The rest of the sheets work as usual.</p>;
  }
  if (!canSee) return <p className="text-[13px] text-[color:var(--ink-soft)]">Your role cannot see consent forms. The checklist still shows whether they are signed.</p>;

  const make = () => attempt(run(async () => {
    const made = await api.post<OtFileDTO>(`/ot/files/${file.id}/consents`, { template: form!.key, language, includeEnglish: english && language !== "English" });
    setMadeId(made.consents.find((c) => !refs.some((r) => r.id === c.id))?.id ?? null);
  }));
  const printOnForm = (c: ConsentDTO) => void printer.printConsent(file, c.id, role);

  return (
    <div className="flex flex-col gap-4">
      {mine.length > 0 && (
        <div className="divide-y divide-[color:var(--line)] rounded-[10px] border border-[color:var(--line)]">
          {mine.map((c) => (
            <div key={c.id}>
              <ConsentRow consent={c} canWrite={canMake} onChanged={() => { reloadConsents(); reload(); }} />
              <div className="-mt-2 px-5 pb-3"><button type="button" onClick={() => printOnForm(c)} className={outlineBtn}><Printer size={14} /> Print on the hospital form</button></div>
            </div>
          ))}
        </div>
      )}
      {mine.length === 0 && <p className="text-[13px] text-[color:var(--ink-soft)]">No {role === "surgery" ? "surgery" : "anaesthesia"} consent has been made for this surgery yet.</p>}

      {canMake && (
        <section className="rounded-[10px] border border-[color:var(--line)]">
          <h3 className="border-b border-[color:var(--line)] bg-[color:var(--subtle)] px-4 py-2 text-[13px] font-semibold">Make a consent</h3>
          <div className="flex flex-col gap-3 px-4 py-3">
            {loadingForms ? <p className="text-[13px] text-[color:var(--ink-soft)]">Loading the consent forms…</p> : !form ? <p className="text-[13px] text-[#8a5300]">No active consent form for this in the consent master. Add or switch one on under Masters → Consent forms.</p> : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormRow label="Form (from the consent master)"><FormSelect value={form.key} onChange={setKey} options={offered.map((t) => ({ value: t.key, label: `${t.titles.English} — ${rolesOf(t).map((r) => OT_CONSENT_ROLE_LABEL[r as OtConsentRole]).join(", ")}` }))} /></FormRow>
                  <FormRow label="Language the family reads"><FormSelect value={language} onChange={(v) => setLang(v as ConsentLanguage)} options={languages.map((l) => ({ value: l, label: LANGUAGE_NAME[l] }))} /></FormRow>
                </div>
                {language !== "English" && <label className="flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} className="h-4 w-4 accent-[color:var(--brand)]" /> Print the English text after it too</label>}
                <details className="rounded-[8px] border border-[color:var(--line)] bg-[color:var(--faint)] px-3 py-2">
                  <summary className="cursor-pointer text-[13px] text-[color:var(--ink)]">Read the wording (the case details are filled in when it is made)</summary>
                  <p lang={LANGUAGE_TAG[language]} className="mt-2 max-h-[320px] overflow-y-auto whitespace-pre-line text-[13px] leading-[22px]">{form.bodies[language]}</p>
                </details>
                {role === "surgery" && !file.header.risks && <p className="text-[12px] text-[#8a5300]">Tip: write the risks explained to the family in the case details first; the form prints them.</p>}
                <ErrorNote message={error?.message} />
                <div><button type="button" onClick={() => void make()} disabled={loading || arriving} className={primaryBtn}>{loading || arriving ? "Making…" : "Create consent"}</button></div>
              </>
            )}
          </div>
        </section>
      )}
      {printer.node}
    </div>
  );
}
