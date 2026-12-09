"use client";

/**
 * Setup → Masters: the hospital's service catalogue and pricing, payers, registration lists, organization, clinical forms and
 * facility. The section is kept in the URL (?section=rate_plans) so a link opens the right list.
 */
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Layers, Search } from "lucide-react";
import { tw } from "@/lib/design-system";
import { useAuth } from "@/lib/auth-context";
import { ServicesView, TaxView } from "@/components/setup/CatalogViews";
import { RatePlansView } from "@/components/setup/RatePlanViews";
import { PackagesView } from "@/components/setup/PackageViews";
import { SponsorsView } from "@/components/setup/SponsorViews";
import { PaymentsView, PayoutRulesView, ReferralsView } from "@/components/setup/PaymentViews";
import { IdFormatsView, ClinicalFormsView } from "@/components/setup/IdFormatViews";
import { DepartmentsView, SIMPLE_SPECS, SimpleMasterView } from "@/components/setup/SimpleMasters";
import { ChiefComplaintsView } from "@/components/setup/ChiefComplaintViews";
import { BillingRemarksView } from "@/components/setup/BillingRemarksView";
import { TeleconsultConsentView } from "@/components/setup/TeleconsultConsentView";
import { ManufacturerMedicines } from "@/components/setup/ManufacturerMedicines";
import { Spinner, LoadingBlock } from "@/components/shared/Spinner";
import { useFetching } from "@/lib/api/useFetching";
import { MedicinesView } from "@/components/setup/MedicinesView";
import { LoyaltyProgramView } from "@/components/setup/LoyaltyProgramView";
import { ConsentTemplates } from "@/components/consents/ConsentTemplates";

const NAV: { group: string; items: [id: string, label: string][] }[] = [
  { group: "Catalog & pricing", items: [["services", "Services"], ["medicines", "Medicines"], ["rate_plans", "Rate plans"], ["packages", "Packages"], ["tax", "Tax & GST"]] },
  { group: "Billing & payers", items: [["sponsors", "Sponsors & contracts"], ["billing_remarks", "Billing remarks"], ["rate_plan_types", "Payer classes"], ["payments", "Payments & banks"], ["payout_rules", "Payout rules"]] },
  { group: "Registration", items: [["patient_categories", "Patient categories"], ["visit_purposes", "Visit purposes"], ["arrival_statuses", "Arrival statuses"], ["income_groups", "Income groups"], ["referrals", "Referral sources"]] },
  { group: "Organization", items: [["departments", "Departments"], ["specialties", "Specialties"], ["org_units", "Org units"], ["human_ids", "ID formats"]] },
  { group: "Clinical", items: [["chief_complaints", "Chief complaints"], ["investigations", "Investigations"], ["clinical_forms", "Clinical forms"], ["consent_forms", "Consent forms"]] },
  { group: "Video consultation", items: [["teleconsult_consent", "Consent form"]] },
  { group: "Loyalty", items: [["loyalty", "Loyalty programme"]] },
  { group: "Pharmacy", items: [["manufacturers", "Manufacturers"], ["suppliers", "Suppliers"]] },
  { group: "Facility", items: [["ward_classes", "Ward classes"], ["consulting_rooms", "Consulting rooms"], ["facility_areas", "Facility areas"], ["service_collection_centers", "Collection centers"], ["collection_centers", "Lab collection centers"], ["drug_racks", "Drug racks"]] },
];
/** Where the masters' data comes from — any request under these paths counts as "the masters are loading". */
const MASTER_PATHS = ["/setup", "/departments", "/medicines", "/pharmacy", "/loyalty", "/admin/users", "/billing/catalog", "/consents/templates"] as const;
const IDS = NAV.flatMap((g) => g.items.map((i) => i[0]));

function Section({ id }: { id: string }) {
  const { can } = useAuth();
  switch (id) {
    case "consent_forms": return <ConsentTemplates canWrite={can("consents", "write")} />;
    case "services": return <ServicesView />;
    case "billing_remarks": return <BillingRemarksView />;
    case "teleconsult_consent": return <TeleconsultConsentView />;
    case "medicines": return <MedicinesView />;
    case "rate_plans": return <RatePlansView />;
    case "packages": return <PackagesView />;
    case "tax": return <TaxView />;
    case "sponsors": return <SponsorsView />;
    case "payments": return <PaymentsView />;
    case "payout_rules": return <PayoutRulesView />;
    case "referrals": return <ReferralsView />;
    case "departments": return <DepartmentsView />;
    case "human_ids": return <IdFormatsView />;
    case "clinical_forms": return <ClinicalFormsView />;
    case "chief_complaints": return <ChiefComplaintsView />;
    case "loyalty": return <LoyaltyProgramView />;
    case "manufacturers": return <><SimpleMasterView key={id} section={id} /><ManufacturerMedicines /></>;
    default: return id in SIMPLE_SPECS ? <SimpleMasterView key={id} section={id} /> : null;
  }
}

function MastersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { can, loading } = useAuth();
  const [find, setFind] = useState("");
  const requested = params.get("section") ?? "";
  const section = IDS.includes(requested) ? requested : "services";
  const busy = useFetching(MASTER_PATHS);
  const f = find.trim().toLowerCase();
  const nav = useMemo(() => NAV.map((g) => ({ ...g, items: g.items.filter(([, label]) => !f || label.toLowerCase().includes(f)) })).filter((g) => g.items.length > 0), [f]);

  if (loading) return null;
  if (!can("admin", "read")) {
    return <div className={`${tw.gutterX} pt-10`}><p className="text-[14px] text-[color:var(--ink-soft)]">Masters are managed by hospital administrators.</p></div>;
  }
  return (
    <div className={`${tw.gutterX} pt-[16px] mb-[30px]`}>
      <div className={`${tw.surface.card} ${tw.radius.card} overflow-hidden`} style={{ minHeight: 520 }}>
        <div className="flex items-baseline gap-3 border-b border-[color:var(--line)] px-5 py-3">
          <Layers size={16} className="self-center text-[color:var(--ink-soft)]" />
          <h1 className="text-[15px] font-semibold text-[color:var(--ink)]">Masters</h1>
          <span className="text-[13px] text-[color:var(--ink-soft)]">Service catalog, organization &amp; facility configuration</span>
        </div>
        <div className="flex items-start max-lg:flex-col">
          <aside className="w-[210px] max-lg:w-full max-lg:max-h-[260px] max-lg:overflow-y-auto shrink-0 border-r max-lg:border-r-0 max-lg:border-b border-[color:var(--line)] px-3 py-3 text-[14px] lg:min-h-[460px]">
            <div className="relative mb-3">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--ink-soft)]" />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a master…" aria-label="Find a master"
                className="h-[34px] w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--surface)] pl-8 pr-2 text-[13px] focus:border-[color:var(--brand)] focus:outline-none" />
            </div>
            {nav.map((g) => (
              <div key={g.group} className="mb-3">
                <p className="px-2 pb-1 text-[11px] text-[color:var(--ink-soft)]">{g.group}</p>
                {g.items.map(([id, label]) => (
                  <button key={id} onClick={() => router.replace(`/masters?section=${id}`)} aria-current={section === id ? "page" : undefined}
                    className={`block w-full rounded-[8px] px-2 py-[6px] text-left cursor-pointer ${section === id ? "bg-[color:var(--subtle)] font-medium text-[color:var(--ink)]" : "text-[color:var(--ink-soft)] hover:bg-[color:var(--faint)] hover:text-[color:var(--ink)]"}`}>{label}</button>
                ))}
              </div>
            ))}
            {nav.length === 0 && <p className="px-2 text-[13px] text-[color:var(--ink-soft)]">No master matches.</p>}
          </aside>
          <div className="relative min-w-0 max-lg:w-full flex-1 px-3 sm:px-5 py-4" aria-busy={busy.fetching}>
            {/* Every master loads its lists from the server: show that it is working, and hold the screen until the first data is in. */}
            {busy.fetching && <div className="absolute inset-x-0 top-0 z-20 h-[2px] overflow-hidden pointer-events-none" role="progressbar" aria-label="Loading"><div className="h-full w-1/3 bg-[color:var(--brand)] animate-[hms-bar_1.1s_ease-in-out_infinite]" /></div>}
            {busy.fetching && !busy.firstLoad && <span className="absolute right-4 top-2 z-20 inline-flex items-center gap-1 rounded-full bg-[color:var(--subtle)] px-2 py-[2px] text-[11px] text-[color:var(--ink-soft)]" role="status"><Spinner size={11} /> Updating…</span>}
            {busy.firstLoad && <div className="absolute inset-0 z-10 flex items-start justify-center bg-[color:var(--surface)]/80 pt-24 backdrop-blur-[1px]"><LoadingBlock label={`Loading ${NAV.flatMap((g) => g.items).find(([id]) => id === section)?.[1]?.toLowerCase() ?? "masters"}…`} className="" /></div>}
            <Section id={section} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><MastersPage /></Suspense>;
}
