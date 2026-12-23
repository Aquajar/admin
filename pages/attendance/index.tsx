import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import toast from "react-hot-toast";
import {
  RefreshCw,
  Loader2,
  Download,
  ChevronDown,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import Wrapper from "@/components/Wrapper";
import useAxiosInstance from "@/lib/hooks/useAxiosInstance";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  STATUS_META,
  exportAttendancePDF,
  exportAttendanceXLSX,
} from "@/components/Attendance/attendanceExport";
import {
  AttendanceResponse,
  AttendanceRow,
  AttendanceStatus,
} from "@/types/types";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const countOf = (days: Record<string, AttendanceStatus>) => {
  let present = 0;
  let absent = 0;
  Object.values(days || {}).forEach((v) => {
    if (v === "P") present += 1;
    else if (v === "A") absent += 1;
    else if (v === "HD") {
      present += 0.5;
      absent += 0.5;
    }
  });
  return { present, absent };
};

const fmtCount = (n: number) => (Number.isInteger(n) ? n : n.toFixed(1));

// Unsaved edits, keyed "employeeID:day". null = Clear (the day goes back to the trips).
type Edits = Record<string, AttendanceStatus | null>;
const editKey = (employeeID: number, day: number) => `${employeeID}:${day}`;

// Hover text for a cell: the mark, the day's trips and whether it was set by hand.
const cellTitle = (row: AttendanceRow, d: number, st: AttendanceStatus | undefined, byHand: boolean) => {
  const t = row.trips?.[String(d)];
  const auto = row.auto?.[String(d)];
  const parts = [st ? STATUS_META[st].name : "Not marked"];
  if (t) {
    const n = t.approved + t.pending;
    parts.push(`${n} trip${n === 1 ? "" : "s"}${t.pending ? ` (${t.pending} waiting for approval)` : ""}`);
  }
  if (byHand) parts.push(auto ? `set by hand (vehicle log says ${STATUS_META[auto].name})` : "set by hand");
  else if (auto) parts.push("from the vehicle log");
  return parts.join(" · ");
};

const AttendancePage = () => {
  const { data: session } = useSession();
  const axiosInstance = useAxiosInstance(session);
  const base = process.env.NEXT_PUBLIC_API_URL;
  const router = useRouter();

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [daysInMonth, setDaysInMonth] = useState(31);
  const [loading, setLoading] = useState(false);
  // Period the loaded rows belong to, so an export never mislabels data while
  // a month switch is still loading.
  const [loaded, setLoaded] = useState<{ year: number; month: number } | null>(null);
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(edits).length;
  const [menu, setMenu] = useState<{
    employeeID: number;
    day: number;
    x: number;
    y: number;
  } | null>(null);

  // Only the latest request may fill the grid: switching month while one loads must not
  // let the slower, older reply land under the new month's name.
  const latest = useRef(0);
  const fetchData = useCallback(
    async (y: number, m: number) => {
      if (!session) return;
      const req = ++latest.current;
      setLoading(true);
      try {
        const { data } = await axiosInstance.get<AttendanceResponse>(
          `${base}/attendance?year=${y}&month=${m}`
        );
        if (req !== latest.current) return;
        setRows(data.rows || []);
        setDaysInMonth(data.daysInMonth || 31);
        setLoaded({ year: data.year || y, month: data.month || m });
      } catch (error) {
        if (req !== latest.current) return;
        console.error(error);
        toast.error("Failed to load attendance");
      } finally {
        if (req === latest.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session]
  );

  useEffect(() => {
    if (session) fetchData(year, month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, year, month]);

  // Rows as shown: the server's marks with the unsaved edits on top.
  const view = useMemo(
    () =>
      rows.map((r) => {
        let days: Record<string, AttendanceStatus> | null = null;
        for (let d = 1; d <= daysInMonth; d++) {
          const k = editKey(r.employeeID, d);
          if (!(k in edits)) continue;
          days = days || { ...(r.days || {}) };
          const v = edits[k] ?? r.auto?.[String(d)];
          if (v) days[String(d)] = v;
          else delete days[String(d)];
        }
        return days ? { ...r, days, ...countOf(days) } : r;
      }),
    [rows, edits, daysInMonth]
  );

  // Leaving with unsaved edits asks first (page reload/close and in-app navigation).
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onRoute = (url: string) => {
      if (url === router.asPath || window.confirm(`Discard ${dirty} unsaved change${dirty === 1 ? "" : "s"}?`)) return;
      router.events.emit("routeChangeError");
      throw "Route change cancelled: unsaved attendance changes";
    };
    window.addEventListener("beforeunload", onUnload);
    router.events.on("routeChangeStart", onRoute);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      router.events.off("routeChangeStart", onRoute);
    };
  }, [dirty, router]);

  // Month switch / refresh: confirm, then drop the edits.
  const okToDiscard = () => {
    if (!dirty) return true;
    if (!window.confirm(`Discard ${dirty} unsaved change${dirty === 1 ? "" : "s"}?`)) return false;
    setEdits({});
    return true;
  };

  const dayList = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
    [daysInMonth]
  );

  // Weekend flags for the day headers.
  const isWeekend = (d: number) => {
    const wd = new Date(year, month - 1, d).getDay();
    return wd === 0 || wd === 6;
  };

  // Hold an edit locally; picking what is already saved drops it.
  const applyStatus = (row: AttendanceRow, day: number, next: AttendanceStatus | null) => {
    const k = editKey(row.employeeID, day);
    const byHand = !!row.manual?.[String(day)];
    const unchanged = next === null ? !byHand : byHand && row.days?.[String(day)] === next;
    setEdits((e) => {
      const copy = { ...e };
      if (unchanged) delete copy[k];
      else copy[k] = next;
      return copy;
    });
  };

  const saveEdits = async () => {
    const entries = Object.entries(edits);
    if (!entries.length || !loaded) return;
    setSaving(true);
    const results = await Promise.allSettled(
      entries.map(([k, status]) => {
        const [employeeID, day] = k.split(":").map(Number);
        const row = rows.find((r) => r.employeeID === employeeID);
        return axiosInstance.put(`${base}/attendance/mark`, {
          employeeID,
          name: row?.name,
          year: loaded.year,
          month: loaded.month,
          day,
          status,
        });
      })
    );
    // Keep only the edits that failed, so nothing is lost.
    const failed = entries.filter((_, i) => results[i].status === "rejected");
    await fetchData(loaded.year, loaded.month); // reload first so saved cells don't flash back
    setEdits(Object.fromEntries(failed));
    if (failed.length) toast.error(`${failed.length} change${failed.length === 1 ? "" : "s"} failed to save. Try again.`);
    else toast.success("Attendance saved");
    setSaving(false);
  };

  // Open the status picker anchored to the clicked cell.
  const openMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    row: AttendanceRow,
    day: number
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ employeeID: row.employeeID, day, x: rect.left, y: rect.bottom + 4 });
  };

  const pick = (status: AttendanceStatus | null) => {
    if (!menu) return;
    const row = rows.find((r) => r.employeeID === menu.employeeID);
    if (row) applyStatus(row, menu.day, status);
    setMenu(null);
  };

  const handleExport = async (kind: "xlsx" | "pdf") => {
    if (!loaded || rows.length === 0) {
      toast.error("Nothing to export for this month");
      return;
    }
    setExporting(kind);
    try {
      const sheet = { ...loaded, daysInMonth, rows: view };
      const fileBase = `Aquajar-Attendance-${loaded.year}-${String(loaded.month).padStart(2, "0")}`;
      if (kind === "xlsx") await exportAttendanceXLSX(sheet, fileBase);
      else await exportAttendancePDF(sheet, fileBase);
      toast.success(kind === "xlsx" ? "Excel downloaded" : "PDF downloaded");
    } catch (error) {
      console.error(error);
      toast.error(`Failed to export ${kind === "xlsx" ? "Excel" : "PDF"}`);
    } finally {
      setExporting(null);
    }
  };

  const canExport = !loading && rows.length > 0 && exporting === null;

  const totalPresent = view.reduce((s, r) => s + r.present, 0);
  const totalAbsent = view.reduce((s, r) => s + r.absent, 0);

  return (
    <Wrapper>
      <div className="flex w-full flex-col gap-4">
        {/* Header */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">
              Attendance
            </h1>
            <p className="text-[15px] text-[#6B7280]">
              {MONTHS[month - 1]} {year} · from the vehicle log · click a cell to change
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={(e) => okToDiscard() && setMonth(Number(e.target.value))}
              className="h-11 w-40 rounded-xl border border-[#EAEAEA] bg-white pl-3 pr-10 text-[15px] font-medium text-[#0A0A0A] hover:border-[#D4D4D4] focus:border-[#2563EB] focus:outline-none focus:ring-[3px] focus:ring-[#2563EB]/15"
            >
              {MONTHS.map((mn, i) => (
                <option key={mn} value={i + 1}>
                  {mn}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => okToDiscard() && setYear(Number(e.target.value))}
              className="h-11 w-[104px] rounded-xl border border-[#EAEAEA] bg-white pl-3 pr-10 text-[15px] font-medium text-[#0A0A0A] hover:border-[#D4D4D4] focus:border-[#2563EB] focus:outline-none focus:ring-[3px] focus:ring-[#2563EB]/15"
            >
              {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map(
                (y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                )
              )}
            </select>
            <Button
              variant="outline"
              onClick={() => okToDiscard() && fetchData(year, month)}
              title="Refresh"
              className="h-11 w-11 rounded-xl border-[#EAEAEA] p-0 text-[#6B7280] shadow-none hover:bg-[#FAFAFA]"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  disabled={!canExport}
                  className="h-11 rounded-xl bg-[#2563EB] px-4 text-[15px] font-medium text-white shadow-none hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {exporting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" />
                  )}
                  {exporting ? "Preparing…" : "Download"}
                  <ChevronDown className="ml-1.5 h-4 w-4 opacity-80" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-[260px] rounded-xl border-[#EAEAEA] bg-white p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.10)]"
              >
                <DropdownMenuLabel className="px-2.5 pb-1.5 pt-1 text-[12px] font-medium uppercase tracking-wide text-[#9CA3AF]">
                  {MONTHS[month - 1]} {year} · {rows.length} staff
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => handleExport("xlsx")}
                  className="cursor-pointer gap-3 rounded-lg px-2.5 py-2 focus:bg-[#F5F7FA]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8F5EC] text-[#15803D]">
                    <FileSpreadsheet className="h-[18px] w-[18px]" />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-[14px] font-medium text-[#0A0A0A]">
                      Excel (.xlsx)
                    </span>
                    <span className="text-[12px] text-[#6B7280]">
                      Colour-coded sheet with totals
                    </span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleExport("pdf")}
                  className="cursor-pointer gap-3 rounded-lg px-2.5 py-2 focus:bg-[#F5F7FA]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FDECEC] text-[#DC2626]">
                    <FileText className="h-[18px] w-[18px]" />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-[14px] font-medium text-[#0A0A0A]">
                      PDF
                    </span>
                    <span className="text-[12px] text-[#6B7280]">
                      Print-ready, A4 landscape
                    </span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#6B7280]">
          <span className="font-medium text-[#0A0A0A]">Legend:</span>
          {(Object.keys(STATUS_META) as AttendanceStatus[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span
                className="inline-flex h-5 w-6 items-center justify-center rounded text-[11px] font-semibold"
                style={{
                  background: STATUS_META[k].bg,
                  color: STATUS_META[k].text,
                }}
              >
                {STATUS_META[k].label}
              </span>
              {STATUS_META[k].name}
            </span>
          ))}
          <span className="ml-auto text-[13px] text-[#6B7280]">
            Total present{" "}
            <span className="font-semibold text-[#274E13]">
              {fmtCount(totalPresent)}
            </span>{" "}
            · absent{" "}
            <span className="font-semibold text-[#990000]">
              {fmtCount(totalAbsent)}
            </span>
          </span>
        </div>

        {/* Grid */}
        <div className="relative w-full overflow-auto rounded-2xl border border-[#EAEAEA] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <table className="border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 w-52 min-w-52 border-b border-r border-[#EAEAEA] bg-[#FAFAFA] px-4 py-3 text-left text-[13px] font-medium text-[#0A0A0A]">
                  Employee
                </th>
                <th className="sticky top-0 z-20 w-16 border-b border-r border-[#EAEAEA] bg-[#FAFAFA] px-2 py-3 text-center text-[13px] font-medium text-[#0A0A0A]">
                  Present
                </th>
                <th className="sticky top-0 z-20 w-16 border-b border-r border-[#EAEAEA] bg-[#FAFAFA] px-2 py-3 text-center text-[13px] font-medium text-[#0A0A0A]">
                  Absent
                </th>
                {dayList.map((d) => (
                  <th
                    key={d}
                    className={`sticky top-0 z-20 w-10 min-w-10 border-b border-r border-[#EAEAEA] px-0 py-3 text-center text-[13px] font-medium ${
                      isWeekend(d)
                        ? "bg-[#F1F5F9] text-[#6B7280]"
                        : "bg-[#FAFAFA] text-[#0A0A0A]"
                    }`}
                  >
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((row) => (
                <tr key={row.employeeID} className="group">
                  <td className="sticky left-0 z-10 w-52 min-w-52 border-b border-r border-[#EAEAEA] bg-white px-4 py-2 group-hover:bg-[#FAFAFA]">
                    <div className="font-medium text-[#0A0A0A]">{row.name}</div>
                    <div className="text-[12px] text-[#9CA3AF]">
                      #{row.employeeID}
                    </div>
                  </td>
                  <td className="border-b border-r border-[#EAEAEA] bg-[#EDF6EA] px-2 py-2 text-center font-semibold text-[#274E13]">
                    {fmtCount(row.present)}
                  </td>
                  <td className="border-b border-r border-[#EAEAEA] bg-[#FBECEC] px-2 py-2 text-center font-semibold text-[#990000]">
                    {fmtCount(row.absent)}
                  </td>
                  {dayList.map((d) => {
                    const st = row.days?.[String(d)];
                    const meta = st ? STATUS_META[st] : null;
                    const k = editKey(row.employeeID, d);
                    const edited = k in edits;
                    const byHand = edited ? edits[k] !== null : !!row.manual?.[String(d)];
                    // Dot = a hand-set mark that differs from what the vehicle log says.
                    const overrides = byHand && !!row.auto?.[String(d)] && row.auto[String(d)] !== st;
                    return (
                      <td
                        key={d}
                        className="border-b border-r border-[#EAEAEA] p-0"
                      >
                        <button
                          type="button"
                          onClick={(e) => openMenu(e, row, d)}
                          title={cellTitle(row, d, st, byHand) + (edited ? " · not saved" : "")}
                          className={`relative flex h-9 w-10 items-center justify-center text-[12px] font-semibold transition hover:brightness-95 ${
                            !meta ? "hover:bg-[#F5F5F5]" : ""
                          } ${
                            menu?.employeeID === row.employeeID && menu?.day === d
                              ? "ring-2 ring-inset ring-[#2563EB]"
                              : edited
                              ? "ring-2 ring-inset ring-[#F59E0B]"
                              : ""
                          }`}
                          style={
                            meta
                              ? { background: meta.bg, color: meta.text }
                              : undefined
                          }
                        >
                          {meta ? meta.label : ""}
                          {overrides && (
                            <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#0A0A0A]/60" />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading…
            </div>
          )}
          {!loading && rows.length === 0 && (
            <div className="py-10 text-center text-[#6B7280]">
              No staff found.
            </div>
          )}
        </div>

        <p className="text-[13px] text-[#9CA3AF]">
          Marks come from the vehicle log: 3 or more trips in a day = Present,
          1–2 trips = Half day, no trip = Absent once the shift is over. Trips
          waiting for approval count; rejected ones and trips with 10 or fewer
          jars out don&apos;t. Managers and
          days before 1 Nov 2026 are marked by hand. A mark you set by hand
          wins (a dot shows where it differs from the trips); Clear hands the
          day back to the vehicle log. Hover a cell to see its trips.
        </p>

        {dirty > 0 && (
          <div className="sticky bottom-4 z-30 mx-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl border border-[#EAEAEA] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
            <span className="text-[14px] font-medium text-[#0A0A0A]">
              {dirty} unsaved change{dirty === 1 ? "" : "s"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => setEdits({})}
                className="h-10 rounded-xl border-[#EAEAEA] px-4 text-[14px] shadow-none"
              >
                Discard
              </Button>
              <Button
                disabled={saving}
                onClick={saveEdits}
                className="h-10 rounded-xl bg-[#2563EB] px-4 text-[14px] font-medium text-white shadow-none hover:bg-[#1D4ED8]"
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save changes
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Status picker */}
      {menu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenu(null)}
          />
          <div
            className="fixed z-50 w-44 rounded-xl border border-[#EAEAEA] bg-white p-1 shadow-[0_8px_24px_rgba(0,0,0,0.10)]"
            style={{
              left: Math.min(
                menu.x,
                (typeof window !== "undefined" ? window.innerWidth : 1000) - 188
              ),
              top: menu.y,
            }}
          >
            {(Object.keys(STATUS_META) as AttendanceStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => pick(s)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[#0A0A0A] hover:bg-[#FAFAFA]"
              >
                <span
                  className="inline-flex h-5 w-6 items-center justify-center rounded text-[11px] font-semibold"
                  style={{
                    background: STATUS_META[s].bg,
                    color: STATUS_META[s].text,
                  }}
                >
                  {STATUS_META[s].label}
                </span>
                {STATUS_META[s].name}
              </button>
            ))}
            <button
              onClick={() => pick(null)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[#6B7280] hover:bg-[#FAFAFA]"
            >
              <span className="inline-flex h-5 w-6 items-center justify-center rounded border border-[#EAEAEA] text-[11px] text-[#9CA3AF]">
                —
              </span>
              {rows.find((r) => r.employeeID === menu.employeeID)?.auto?.[String(menu.day)]
                ? "Use vehicle log"
                : "Clear"}
            </button>
          </div>
        </>
      )}
    </Wrapper>
  );
};

export default AttendancePage;
