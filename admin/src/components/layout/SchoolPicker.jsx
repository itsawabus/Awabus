import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Landmark,
  Search,
  X,
} from "lucide-react";
import { listSchools } from "../../api/superadmin.js";
import { useViewSchoolStore } from "../../store/viewSchoolStore.js";
import Badge from "../ui/Badge.jsx";
import Spinner from "../ui/Spinner.jsx";
import { cn } from "../../lib/utils.js";

export const useSchoolList = () =>
  useQuery({
    queryKey: ["superadmin", "schools"],
    queryFn: listSchools,
    select: (d) => d.schools || [],
  });

const GROUPS = [
  {
    type: "School",
    title: "Schools",
    one: "school",
    icon: GraduationCap,
    tone: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
  },
  {
    type: "Other",
    title: "Other organizations",
    one: "organization",
    icon: Landmark,
    tone: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
  },
];

/**
 * "My sites": first two cards (Schools, Other organizations), then the sites
 * of the chosen kind as cards. Shared by the top-bar picker and the
 * "choose a site" screen.
 */
export function SchoolList({ onPick, current, className, wide = false }) {
  const { data: sites = [], isLoading, isError, refetch } = useSchoolList();
  const [group, setGroup] = useState(null); // 'School' | 'Other' | null
  const [q, setQ] = useState("");

  const inGroup = useMemo(
    () => sites.filter((s) => (s.type || "School") === group),
    [sites, group],
  );
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? inGroup.filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(t))
      : inGroup;
  }, [inGroup, q]);

  if (isLoading)
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  if (isError)
    return (
      <div className="px-4 py-6 text-center" role="alert">
        <p className="text-sm text-red-600">Couldn&apos;t load your sites.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-2 text-sm font-semibold text-brand-600 hover:underline"
        >
          Try again
        </button>
      </div>
    );

  if (!group) {
    return (
      <div
        className={cn(
          "grid gap-3 p-4",
          wide ? "sm:grid-cols-2" : "grid-cols-1",
          className,
        )}
      >
        {GROUPS.map((g) => {
          const count = sites.filter(
            (s) => (s.type || "School") === g.type,
          ).length;
          const Icon = g.icon;
          return (
            <button
              key={g.type}
              type="button"
              onClick={() => {
                setGroup(g.type);
                setQ("");
              }}
              className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-brand-400 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 sm:p-4 dark:border-slate-700 dark:bg-navy"
            >
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                  g.tone,
                )}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-slate-900 dark:text-white">
                  {g.title}
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {count} {count === 1 ? g.one : `${g.one}s`}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-brand-500" />
            </button>
          );
        })}
      </div>
    );
  }

  const g = GROUPS.find((x) => x.type === group);
  return (
    <div className={className}>
      <div className="flex items-center gap-2 px-4 pt-3">
        <button
          type="button"
          onClick={() => setGroup(null)}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
        >
          <ChevronLeft className="h-4 w-4" /> My sites
        </button>
        <span className="text-sm text-slate-400">/</span>
        <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
          {g.title}
        </span>
      </div>
      {inGroup.length > 4 && (
        <div className="relative px-4 pt-3">
          <Search className="pointer-events-none absolute left-7 top-1/2 mt-1.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${g.title.toLowerCase()}`}
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-navy dark:text-slate-100"
          />
        </div>
      )}
      <div
        className={cn(
          "grid max-h-80 gap-3 overflow-y-auto p-4",
          wide ? "sm:grid-cols-2" : "grid-cols-1",
        )}
      >
        {shown.map((s) => {
          const id = String(s._id || s.id);
          const Icon = g.icon;
          const selected = current === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick({ id, name: s.name })}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3 text-left transition hover:border-brand-400 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300",
                selected
                  ? "border-brand-400 bg-brand-50/60 dark:bg-brand-500/10"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-navy",
              )}
            >
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                  g.tone,
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {s.name}
                </span>
                <span className="block truncate text-xs text-slate-400">
                  {s.code}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {s.status !== "Active" && <Badge>{s.status}</Badge>}
                {selected && <Check className="h-4 w-4 text-brand-600" />}
              </span>
            </button>
          );
        })}
        {!inGroup.length && (
          <p className="py-4 text-center text-sm text-slate-500">
            No {g.title.toLowerCase()} yet.
            {group === "School" ? " Create one on the Platform page." : ""}
          </p>
        )}
        {inGroup.length > 0 && !shown.length && (
          <p className="py-3 text-sm text-slate-500">Nothing matches “{q}”.</p>
        )}
      </div>
    </div>
  );
}

/** Superadmin only: top-bar control showing which school the school pages are showing. */
export default function SchoolPicker() {
  const school = useViewSchoolStore((s) => s.school);
  const setSchool = useViewSchoolStore((s) => s.setSchool);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) =>
      ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (s) => {
    setOpen(false);
    setSchool(s);
    if (pathname.startsWith("/platform")) navigate("/");
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={school ? `My sites: viewing ${school.name}` : 'My sites'}
        title={
          school ? `Viewing ${school.name}` : "My sites: choose a site to view"
        }
        className={cn(
          "flex h-10 max-w-[11rem] items-center gap-2 rounded-full border px-3 text-sm font-semibold sm:max-w-[16rem]",
          school
            ? "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
            : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300",
        )}
      >
        <Building2 className="h-4 w-4 shrink-0" />
        <span className="hidden truncate sm:inline">
          {school ? school.name : "My sites"}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0" />
      </button>

      {open && (
        <div className="fixed inset-x-4 top-20 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[26rem] dark:border-slate-700 dark:bg-navy-light">
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              My sites
            </p>
            <p className="text-xs text-slate-400">
              Pick a site. The site pages (Dashboard, Live Tracking, ...) then
              show that site only.
            </p>
          </div>
          <SchoolList onPick={pick} current={school?.id} />
          {school && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setSchool(null);
                navigate("/platform");
              }}
              className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-navy"
            >
              <X className="h-4 w-4" /> Stop viewing {school.name}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
