"use client";

import { memo, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Users,
  Stethoscope,
  FileText,
  Calendar,
  Pill,
  FlaskConical,
  BedDouble,
  Scissors,
  LayoutGrid,
  Users2,
  BarChart3,
  Settings2,
  Settings,
  ChevronDown,
  Inbox,
  ClipboardCheck,
  ChevronLeft,
  ChevronRight,
  ScanLine,
  Droplets,
  Ambulance,
  Boxes,
  Baby,
  Receipt,
  Wallet,
  ShieldCheck,
  House,
  ClipboardList,
  QrCode,
  CalendarCheck,
  CalendarClock,
  Video,
  HeartPulse,
  ListChecks,
  FolderSearch,
  FolderOpen,
  FileSignature,
  Biohazard,
  CalendarOff,
  Banknote,
  CalendarRange,
  BriefcaseBusiness,
  Layers,
  Building2,
  GitBranch,
  BadgeCheck,
  MessageCircle,
  MessagesSquare,
  Gift,
  PillBottle,
  Cpu,
  FileBarChart,
  ScrollText,
  SprayCan,
  UtensilsCrossed,
  Recycle,
  GraduationCap,
  Zap,
  Award,
  FileCheck2,
  Megaphone,
} from "lucide-react";
import { type LucideIcon } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { hasStaffChat } from "@/types/team-chat";
import { useCollapsedGroups } from "@/lib/sidebar-groups";
import { FULL_SCREEN_ROUTES } from "@/lib/layout-routes";
import { moduleForNav } from "@/types/modules";
import Image from "next/image";
import logo from "../../../public/favicon.svg";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** RBAC resource gating this item; omit for always-visible items. */
  resource?: string;
  /**
   * Roles that have API-level access to `resource` for some other purpose
   * (e.g. populating a picker elsewhere) but shouldn't see this as its own
   * nav destination.
   */
  hiddenForRoles?: string[];
  /** Visible to anyone who can write to at least one of these resources (a page shared by several departments). */
  anyResource?: string[];
  /** Show only to these roles (a personal page that isn't a permission on a shared resource). */
  onlyForRoles?: string[];
  /** Active only on this exact path (not on pages below it): an overview page that sits above its siblings. */
  exact?: boolean;
  /** Where a Doctor account lands when it opens this item (the item still shows as active on its own pages). */
  doctorHref?: string;
  /** Show only to accounts that have the staff chat. */
  staffChat?: boolean;
  /** Single-key shortcut that opens this page (shown as a badge). Must be unique. */
  key?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const groups: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/home",               label: "Home",              icon: House, key: "H" },
      { href: "/attendance-kiosk",    label: "Attendance QR",     icon: QrCode,      resource: "attendance", key: "Q" },
      { href: "/training",            label: "Training",          icon: GraduationCap },
      { href: "/messages",            label: "Messages",          icon: MessagesSquare, staffChat: true },
    ],
  },
  {
    label: "Clinical",
    items: [
      { href: "/opd",                label: "OPD",               icon: Activity,        resource: "opd", key: "O" },
      { href: "/patients",           label: "Patients",          icon: Users,           resource: "patients", key: "P" },
      { href: "/loyalty",            label: "Loyalty",           icon: Award,          resource: "admin" },
      { href: "/awareness",          label: "Awareness",         icon: Megaphone,      resource: "awareness" },
      { href: "/enquiries",          label: "Enquiries",         icon: Inbox,           resource: "enquiries", key: "3" },
      { href: "/followups",          label: "Follow-ups",        icon: ClipboardCheck,  resource: "followups", key: "4" },
      { href: "/doctors",            label: "Doctors",           icon: Stethoscope,     resource: "doctors", key: "D" },
      { href: "/prescriptions",      label: "Prescriptions",     icon: FileText,        resource: "prescriptions", key: "R", doctorHref: "/prescriptions/new" },
      { href: "/my-schedule",        label: "My Schedule",       icon: CalendarClock,   onlyForRoles: ["Doctor"], key: "Y" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/appointments",  label: "Appointments",  icon: Calendar,     resource: "appointments", key: "A" },
      { href: "/teleconsult",   label: "Video Consults", icon: Video,       resource: "teleconsult", key: "V" },
      { href: "/pharmacy",      label: "Pharmacy",      icon: Pill,         resource: "pharmacy", exact: true, key: "M" },
      { href: "/lab",           label: "Lab",           icon: FlaskConical, resource: "lab", key: "L" },
      { href: "/radiology",     label: "Radiology",     icon: ScanLine,     resource: "radiology", key: "X" },
      { href: "/clearances",    label: "Discharge clearance", icon: ClipboardCheck, anyResource: ["pharmacy", "lab", "radiology", "bloodbank", "ot", "ambulance"] },
      { href: "/tasks",         label: "Task Board",    icon: ClipboardList, resource: "tasks", key: "T" },
    ],
  },
  {
    label: "Inpatient",
    items: [
      { href: "/discharge-summaries", label: "Discharge summaries", icon: ClipboardCheck, resource: "ipd" },
      { href: "/ipd",           label: "IPD",           icon: BedDouble,  resource: "ipd", key: "I" },
      { href: "/nurse-station", label: "Nurse Station", icon: HeartPulse, resource: "nursing", key: "6" },
      { href: "/nurse-tasks",   label: "Nurse tasks",   icon: ClipboardCheck, resource: "nursing" },
      { href: "/case-files",    label: "IPD case file",    icon: FolderOpen, resource: "casefile" },
      { href: "/checklists",    label: "Checklists",    icon: ListChecks, resource: "nursing", key: "5" },
      { href: "/ot",            label: "OT",            icon: Scissors,   resource: "ot", key: "U" },
      { href: "/ot-checklists", label: "OT sheets",     icon: ClipboardList, anyResource: ["nursing", "ot"] },
      { href: "/beds",          label: "Beds & Wards",  icon: LayoutGrid, resource: "beds", key: "B" },
    ],
  },
  {
    label: "Services",
    items: [
      { href: "/blood-bank",    label: "Blood Bank",    icon: Droplets,  resource: "bloodbank", key: "K" },
      { href: "/records",       label: "Birth & Death", icon: Baby,      resource: "records", key: "W" },
    ],
  },
  {
    label: "Housekeeping",
    items: [
      { href: "/housekeeping",  label: "Housekeeping",  icon: SprayCan,  resource: "beds" },
      { href: "/dietary",       label: "Dietary",       icon: UtensilsCrossed, resource: "ipd" },
      { href: "/waste",         label: "Waste & IC",    icon: Recycle, resource: "cssd" },
      { href: "/ambulance",     label: "Ambulance",     icon: Ambulance, resource: "ambulance", key: "E" },
    ],
  },
  {
    label: "Stores",
    items: [
      { href: "/inventory",     label: "Inventory",     icon: Boxes,     resource: "inventory", key: "N" },
      { href: "/cssd",          label: "CSSD",          icon: Biohazard, resource: "cssd", key: "-" },
      { href: "/pharmacy/dispense", label: "Dispense",  icon: PillBottle, resource: "pharmacy" },
    ],
  },
  {
    label: "MRD",
    items: [
      { href: "/file-tracking", label: "File tracking", icon: FolderSearch,   resource: "mrd", key: "7" },
      { href: "/documents",     label: "Documents",     icon: FolderOpen,     resource: "mrd", key: "8" },
      { href: "/signatures",    label: "Signatures",    icon: FileSignature,  resource: "consents", key: "9" },
      { href: "/mrd",           label: "MRD coding",    icon: ClipboardCheck, resource: "mrd", key: "0" },
      { href: "/mrd-checklist", label: "MRD file",      icon: ClipboardList,  resource: "mrd" },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/billing",       label: "Billing",          icon: Receipt,     resource: "billing", key: "G" },
      { href: "/finance",       label: "Income & Expense", icon: Wallet,      resource: "finance", key: "F" },
      { href: "/tpa",           label: "TPA / Insurance",  icon: ShieldCheck, resource: "tpa", key: "J" },
      { href: "/preauth",       label: "Pre-auth forms",   icon: FileCheck2,  resource: "tpa" },
      { href: "/claim-forms",   label: "Claim forms",      icon: ClipboardList, resource: "tpa" },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/analytics",     label: "Analytics",     icon: BarChart3,    resource: "reports", key: "S" },
      { href: "/ai-monitor",    label: "KAYA AI monitor",    icon: Cpu,          resource: "reports" },
      { href: "/reports",       label: "Reports",       icon: FileBarChart, resource: "reports" },
      { href: "/audit",         label: "Register",         icon: ScrollText,   resource: "admin" },
    ],
  },
  {
    label: "KAYA AI",
    items: [
      { href: "/ai", label: "KAYA AI usage & access", icon: Zap, onlyForRoles: ["Super Admin", "IT Admin"] },
    ],
  },
  {
    label: "HR",
    items: [
      { href: "/hr",            label: "HR overview",   icon: BriefcaseBusiness, resource: "hr", exact: true },
      { href: "/staff",         label: "Staff",         icon: Users2,    resource: "staff", hiddenForRoles: ["Head Nurse"], key: "Z" },
      { href: "/attendance",    label: "Attendance",    icon: CalendarCheck, resource: "staff", hiddenForRoles: ["Head Nurse"], key: "1" },
      { href: "/hr/leave",      label: "Leave",         icon: CalendarOff,   resource: "hr" },
      { href: "/hr/roster",     label: "Shifts & roster", icon: CalendarRange, resource: "hr" },
      { href: "/hr/payroll",    label: "Payroll",       icon: Banknote,  resource: "payroll" },
      { href: "/roles",         label: "Roles & access", icon: ShieldCheck, resource: "admin", onlyForRoles: ["Super Admin"] },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/admin",         label: "Admin Panel",   icon: Settings2, resource: "admin", key: "2" },
    ],
  },
  {
    label: "Setup",
    items: [
      { href: "/settings",       label: "Settings",       icon: Settings,   resource: "admin", key: "," },
      { href: "/masters",        label: "Masters",        icon: Layers,     resource: "admin" },
      { href: "/hospital-setup", label: "Hospital setup", icon: Building2,  resource: "admin" },
      { href: "/branches",       label: "Branches",       icon: GitBranch,  resource: "admin" },
      { href: "/whatsapp",       label: "WhatsApp",       icon: MessageCircle, resource: "admin" },
      { href: "/plan",           label: "Plan & licence", icon: BadgeCheck, resource: "admin" },
      { href: "/refer",          label: "Refer & earn",   icon: Gift,       resource: "admin" },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  /** Phones and tablets: the sidebar slides over the page instead of sitting beside it. */
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

export const Sidebar = memo(function Sidebar({ collapsed, onToggle, drawerOpen, onCloseDrawer }: SidebarProps) {
  const pathname = usePathname();
  const { user, can } = useAuth();
  const { collapsed: folded, toggle } = useCollapsedGroups();

  // Until the session loads, show only the always-visible items to avoid a
  // full-navigation flash for restricted roles.
  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              (!item.resource || (user ? can(item.resource) : false)) &&
              (!item.anyResource || (user ? item.anyResource.some((r) => can(r, "write")) : false)) &&
              (!item.staffChat || (!!user && hasStaffChat(user))) &&
              // A module the root admin has switched off for this hospital leaves the menu (the API refuses it too).
              !((m) => !!m && !!user?.disabledModules?.includes(m.key))(moduleForNav(item.href)) &&
              !item.hiddenForRoles?.includes(user?.role ?? "") &&
              (!item.onlyForRoles || item.onlyForRoles.includes(user?.role ?? "")),
          ),
        }))
        .filter((group) => group.items.length > 0),
    [user, can],
  );

  // Quick access: press an item's key (shown as its badge) to open it. Never while typing, with a dialog open,
  // with a modifier held, or on a full-screen form that has keys of its own.
  const router = useRouter();
  useEffect(() => {
    if (FULL_SCREEN_ROUTES.includes(pathname)) return;
    const targets = new Map<string, string>();
    for (const g of visibleGroups) for (const item of g.items) if (item.key) targets.set(item.key.toLowerCase(), user?.role === "Doctor" && item.doctorHref ? item.doctorHref : item.href);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const href = targets.get(e.key.toLowerCase());
      if (!href) return;
      e.preventDefault();
      if (pathname !== href) router.push(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visibleGroups, pathname, router]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && onCloseDrawer();
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [drawerOpen, onCloseDrawer]);

  return (
    <>
    {/* Backdrop behind the drawer (compact screens only). */}
    <div
      aria-hidden
      onClick={onCloseDrawer}
      className={`lg:hidden fixed inset-0 z-[55] bg-black/40 transition-opacity duration-200 ${drawerOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`}
    />
    <aside
      className={`fixed left-0 top-0 bottom-0 bg-[color:var(--chrome)] z-[60] lg:z-50 flex flex-col overflow-hidden w-[min(280px,85vw)] lg:w-[var(--sb-w)] transition-[width,transform] duration-[220ms] ease-in-out border-r border-[color:var(--chrome-line)] ${
        drawerOpen ? "translate-x-0 shadow-2xl" : "max-lg:-translate-x-full"
      }`}
    >
      {/* Logo + toggle */}
      <div
        className="h-[52px] flex items-center shrink-0 px-[18px]"
        style={{ borderBottom: "1px solid var(--chrome-line)" }}
      >
        {collapsed ? (
          <Link href="/home" className="w-full flex items-center justify-center">
            <div className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center shrink-0">
              {/* <span className="text-white text-[13px] font-medium">S</span> */}
            <Image width={28} height={28} className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center shrink-0" src={logo} alt="header logo" />
            </div>
          </Link>
        ) : (
          <Link href="/home" className="flex items-center gap-[8px] flex-1 min-w-0">
            {/* <div className="w-[28px] h-[28px] rounded-[8px] bg-[color:var(--brand)] flex items-center justify-center shrink-0">
              <span className="text-white text-[13px] font-medium">S</span>
            </div> */}

            <Image width={28} height={28} className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center shrink-0" src={logo} alt="header logo" />
            <span className="text-[17px] font-medium text-[color:var(--ink)] leading-tight whitespace-nowrap">
              Samvaad <span className="text-[color:var(--brand)]">HMS</span>
            </span>
          </Link>
        )}
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 overflow-y-auto no-scrollbar py-4 flex flex-col gap-[6px]" style={{ padding: collapsed ? "16px 8px" : "16px 12px" }}>
        {visibleGroups.map((group) => {
          const isFolded = !collapsed && folded.has(group.label);
          // A folded section still shows the page you are on, so you never lose your place.
          const shown = isFolded ? group.items.filter((item) => pathname === item.href || (!item.exact && pathname.startsWith(item.href + "/"))) : group.items;
          return (
          <div key={group.label} className="flex flex-col gap-[2px]">
            {!collapsed && (
              <button
                type="button"
                onClick={() => toggle(group.label)}
                aria-expanded={!isFolded}
                title={isFolded ? `Show ${group.label}` : `Hide ${group.label}`}
                className="group/head flex items-center justify-between rounded-[6px] text-[12px] font-bold text-[color:var(--ink)] uppercase tracking-wider px-[14px] py-[7px] whitespace-nowrap cursor-pointer hover:text-[color:var(--brand)] transition-colors"
              >
                {group.label}
                <ChevronDown size={14} strokeWidth={1.5} className={`transition-transform duration-200 ${isFolded ? "-rotate-90" : ""}`} />
              </button>
            )}
            {collapsed && <div className="h-[1px] bg-[color:var(--line)] my-[6px] mx-1" />}
            {shown.map((item) => {
              const isActive = pathname === item.href || (!item.exact && pathname.startsWith(item.href + "/"));
              const Icon = item.icon;
              return (
                <div key={item.href} className="relative group/nav">
                  <Link
                    href={user?.role === "Doctor" && item.doctorHref ? item.doctorHref : item.href}
                    className={`flex items-center rounded-[8px] transition-colors ${
                      collapsed
                        ? "justify-center p-[9px]"
                        : "gap-[10px] px-[14px] py-[9px] text-[14px] font-normal leading-[19px]"
                    } ${
                      isActive
                        ? "bg-[color:var(--brand)] text-white"
                        : "text-[color:var(--ink-soft)] hover:bg-[color:var(--subtle)] hover:text-[color:var(--ink)]"
                    }`}
                  >
                    <Icon size={20} strokeWidth={1.5} className="shrink-0" />
                    {!collapsed && <span className="whitespace-nowrap">{item.label}</span>}
                    {!collapsed && item.key && (
                      <kbd className={`max-lg:hidden ml-auto min-w-[18px] text-center text-[10px] leading-[16px] font-mono rounded-[4px] px-[4px] border ${
                        isActive ? "border-white/40 text-white/90" : "border-[color:var(--chrome-line)] text-[color:var(--ink-soft)] bg-[color:var(--surface)]/60"
                      }`}>{item.key}</kbd>
                    )}
                  </Link>
                  {/* Tooltip when collapsed */}
                  {collapsed && (
                    <div className="absolute left-full top-1/2 -translate-y-1/2 ml-3 px-[10px] py-[6px] bg-[#11111c] text-white text-[12px] rounded-[6px] whitespace-nowrap pointer-events-none opacity-0 group-hover/nav:opacity-100 transition-opacity duration-150 z-[60] shadow-md">
                      {item.label}{item.key && <kbd className="ml-2 text-[10px] font-mono opacity-80">{item.key}</kbd>}
                      <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-[color:var(--ink)]" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          );
        })}
      </nav>

      {/* Collapse toggle button */}
      <div className="shrink-0 px-3 pb-4 max-lg:hidden">
        <button
          onClick={onToggle}
          className={`flex items-center rounded-[8px] text-[color:var(--ink-soft)] hover:bg-[color:var(--subtle)] hover:text-[color:var(--ink)] transition-colors ${
            collapsed ? "w-full justify-center p-[9px]" : "w-full gap-[10px] px-[14px] py-[9px] text-[14px]"
          }`}
        >
          {collapsed ? (
            <ChevronRight size={20} strokeWidth={1.5} />
          ) : (
            <>
              <ChevronLeft size={20} strokeWidth={1.5} />
              <span className="whitespace-nowrap">Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
    </>
  );
});
