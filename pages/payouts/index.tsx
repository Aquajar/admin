import Wrapper from "@/components/Wrapper";
import useAxiosInstance from "@/lib/hooks/useAxiosInstance";
import { useSession } from "next-auth/react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wallet,
  Banknote,
  HandCoins,
  Plus,
  Loader2,
  CheckCircle2,
  Clock,
  MapPin,
  Download,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MonthTrend, StaffBreakdown, SALARY_COLOR, ADVANCE_COLOR, type MonthPoint } from "@/components/Payouts/PayoutCharts";
import {
  ADVANCE_RULE,
  daysAfter,
  exportAdvancePDF,
  exportAdvanceXLSX,
  type AdvanceReport,
} from "@/components/Payouts/advanceReport";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type Payout = {
  _id: string;
  employeeID: number;
  name: string;
  date: string;
  amount: number;
  note?: string;
  type?: PayType;
  settledBy?: string | null;
  notifiedAt?: string | null;
  receipt?: {
    at?: string | null;
    lat?: number | null;
    lng?: number | null;
    accuracy?: number | null;
    fixAt?: string | null;
    mocked?: boolean;
    deviceId?: string;
    model?: string;
    platform?: string;
    osVersion?: string;
    appVersion?: string;
    ip?: string;
    userAgent?: string;
  };
};
type PayType = "salary" | "advance";
type StaffTotal = {
  employeeID: number;
  name: string;
  role: string;
  active: boolean;
  salary: number;
  advance: number;
  total: number;
  count: number;
  pending: number;
};

const inr = (n: number) => "₹" + Math.round(n || 0).toLocaleString("en-IN");
const dayLabel = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

const timeLabel = (d: string) =>
  new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const isPending = (p: Payout) => !!p.notifiedAt && !p.receipt?.at;
const typeOf = (p: Payout): PayType => p.type || "salary";
const MON = MONTHS.map((m) => m.slice(0, 3));
// Month in India, whatever the browser's time zone.
const istMonth = (d: string) => new Date(new Date(d).getTime() + 5.5 * 3600000).getUTCMonth() + 1;
const sumBy = (ps: Payout[], t: PayType) => ps.reduce((s, p) => s + (typeOf(p) === t ? p.amount || 0 : 0), 0);
const shortDate = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// Text + colour, never colour alone.
const TypeBadge = ({ p }: { p: Payout }) =>
  typeOf(p) === "advance" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
      <HandCoins size={12} /> Advance
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200">
      <Banknote size={12} /> Salary
    </span>
  );

// Money cell: right-aligned tabular figures; zero shows a quiet dash so rows line up.
const Money = ({ n, strong, tone }: { n: number; strong?: boolean; tone?: string }) =>
  n ? (
    <span className={`tabular-nums ${strong ? "font-semibold text-gray-900" : tone || "text-gray-700"}`}>{inr(n)}</span>
  ) : (
    <span className="text-gray-300" aria-label="none">—</span>
  );

// Whether the staff member confirmed receipt, with the proof they left.
const ReceiptStatus = ({ p }: { p: Payout }) => {
  const r = p.receipt;
  if (r?.at) {
    const device = [r.model, r.platform && `${r.platform} ${r.osVersion || ""}`.trim(), r.appVersion && `app ${r.appVersion}`]
      .filter(Boolean)
      .join(" · ");
    return (
      <div className="mt-1 text-sm text-gray-500">
        <span className="inline-flex items-center gap-1 font-medium text-green-700">
          <CheckCircle2 size={14} /> Received · confirmed {timeLabel(r.at)}
        </span>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {r.lat != null && r.lng != null ? (
            <a
              href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:underline"
            >
              <MapPin size={13} /> Location{r.accuracy != null ? ` (±${Math.round(r.accuracy)} m)` : ""}
              {r.fixAt && Math.abs(new Date(r.at).getTime() - new Date(r.fixAt).getTime()) > 120000
                ? `, fix from ${timeLabel(r.fixAt)}`
                : ""}
            </a>
          ) : (
            <span>No location</span>
          )}
          {r.mocked && <span className="font-medium text-red-600">Mock location</span>}
          {device && <span>{device}</span>}
          {r.ip && <span title={[r.deviceId && `Device ID ${r.deviceId}`, r.userAgent].filter(Boolean).join("\n")}>IP {r.ip}</span>}
        </div>
      </div>
    );
  }
  if (isPending(p))
    return (
      <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-amber-600">
        <Clock size={14} /> Awaiting confirmation
      </span>
    );
  return null;
};

const now = new Date();

const Payouts = () => {
  const { data: session } = useSession();
  const axiosInstance = useAxiosInstance(session);
  const api = process.env.NEXT_PUBLIC_API_URL;

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [loading, setLoading] = useState(true);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [byStaff, setByStaff] = useState<StaffTotal[]>([]);
  const [yearPayouts, setYearPayouts] = useState<Payout[]>([]);
  const [adv, setAdv] = useState<AdvanceReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Payout | null>(null);

  // record-payout dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formStaff, setFormStaff] = useState<string>("");
  const [formType, setFormType] = useState<PayType>("advance");
  const [formAmount, setFormAmount] = useState("");
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const [m, y, a] = await Promise.all([
        axiosInstance.get(`${api}/payout?year=${year}&month=${month}`),
        axiosInstance.get(`${api}/payout?year=${year}`),
        // Kept apart so the page still loads if the backend has no /advances yet.
        axiosInstance.get(`${api}/payout/advances`).catch(() => ({ data: null })),
      ]);
      setPayouts(m.data.payouts || []);
      setByStaff(m.data.byStaff || []);
      setYearPayouts(y.data.payouts || []);
      setAdv(a.data);
    } catch (e) {
      toast.error("Failed to load payouts");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, year, month]);

  useEffect(() => {
    load();
  }, [load]);

  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;
  const shift = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    if (y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1)) return;
    setYear(y);
    setMonth(m);
    setOpenId(null);
  };

  const payoutsFor = useMemo(() => {
    const map = new Map<number, Payout[]>();
    for (const p of payouts) {
      const arr = map.get(p.employeeID) || [];
      arr.push(p);
      map.set(p.employeeID, arr);
    }
    return map;
  }, [payouts]);

  const activeStaff = byStaff.filter((s) => s.active);
  const formStaffName = activeStaff.find((s) => String(s.employeeID) === formStaff)?.name;

  const record = async () => {
    if (!formStaff) return toast.error("Pick a staff member");
    if (!formAmount || Number(formAmount) <= 0) return toast.error("Enter an amount");
    setSaving(true);
    try {
      const { data } = await axiosInstance.post(`${api}/payout`, {
        employeeID: Number(formStaff),
        amount: Number(formAmount),
        type: formType,
        date: new Date(formDate).toISOString(),
      });
      toast.success(
        formType === "salary"
          ? `Salary recorded${data.settled ? ` · ${data.settled} advance${data.settled === 1 ? "" : "s"} settled` : ""}`
          : "Advance recorded"
      );
      setDialogOpen(false);
      setFormStaff("");
      setFormAmount("");
      setFormType("advance");
      setFormDate(new Date().toISOString().slice(0, 10));
      load();
    } catch (e) {
      toast.error("Failed to record payout");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Payout) => {
    setChanging(p._id);
    try {
      const { data } = await axiosInstance.delete(`${api}/payout/${p._id}`);
      toast.success(`Payout deleted${data.released ? ` · ${data.released} payment${data.released === 1 ? "" : "s"} re-checked` : ""}`);
      load();
    } catch (e) {
      toast.error("Could not delete the payout");
    } finally {
      setChanging(null);
      setToDelete(null);
    }
  };

  const changeType = async (p: Payout, type: PayType) => {
    setChanging(p._id);
    try {
      const { data } = await axiosInstance.patch(`${api}/payout/${p._id}`, { type });
      if (data.payout?.type !== type) toast("Kept as salary: a later salary already covers this payment.");
      else if (type === "salary")
        toast.success(`Marked as salary${data.settled ? ` · ${data.settled} advance${data.settled === 1 ? "" : "s"} settled` : ""}`);
      else toast.success("Marked as advance");
      load();
    } catch (e) {
      toast.error("Could not change the payment type");
    } finally {
      setChanging(null);
    }
  };

  // This month by type: an advance settled by a salary counts as salary (user's choice).
  const split = useMemo(() => {
    const map = new Map<number, { salary: number; advance: number }>();
    for (const p of payouts) {
      const e = map.get(p.employeeID) || { salary: 0, advance: 0 };
      e[typeOf(p)] += p.amount || 0;
      map.set(p.employeeID, e);
    }
    return map;
  }, [payouts]);
  const salaryTotal = sumBy(payouts, "salary");
  const advanceTotal = sumBy(payouts, "advance");
  const total = salaryTotal + advanceTotal;
  const confirmed = payouts.filter((p) => p.receipt?.at).length;
  const awaiting = payouts.filter(isPending).length;
  const asked = confirmed + awaiting;

  // Month-by-month for the selected year, up to the current month.
  const trend: MonthPoint[] = useMemo(() => {
    const last = year === now.getFullYear() ? now.getMonth() + 1 : 12;
    const pts = Array.from({ length: last }, (_, i) => ({ month: i + 1, label: MON[i], salary: 0, advance: 0, total: 0 }));
    for (const p of yearPayouts) {
      const pt = pts[istMonth(p.date) - 1];
      if (!pt) continue;
      pt[typeOf(p)] += p.amount || 0;
      pt.total += p.amount || 0;
    }
    return pts;
  }, [yearPayouts, year]);
  // shortcut: no comparison for January (would need last year's data), add a second fetch if it matters.
  const prev = month > 1 ? trend[month - 2]?.total : undefined;
  const paidStaff = byStaff
    .map((s) => ({ name: s.name, ...(split.get(s.employeeID) || { salary: 0, advance: 0 }) }))
    .map((s) => ({ ...s, total: s.salary + s.advance }))
    .filter((s) => s.total > 0)
    .sort((x, y) => y.total - x.total);

  const openStaff = (adv?.staff || []).filter((s) => s.advances.length > 0);
  const noAdvance = (adv?.staff || []).filter((s) => s.advances.length === 0 && s.active);
  const maxOpen = Math.max(1, ...openStaff.map((s) => s.total));

  const download = async (kind: "xlsx" | "pdf") => {
    if (!adv) return;
    setExporting(true);
    try {
      await (kind === "xlsx" ? exportAdvanceXLSX(adv) : exportAdvancePDF(adv));
    } catch (e) {
      toast.error("Could not build the report");
    } finally {
      setExporting(false);
    }
  };
  const reportMenu = (label: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-11 gap-2" disabled={!adv || exporting}>
          {exporting ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => download("xlsx")} className="cursor-pointer gap-2">
          <FileSpreadsheet size={16} /> Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => download("pdf")} className="cursor-pointer gap-2">
          <FileText size={16} /> PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const val = (v: React.ReactNode) => (loading ? <Skeleton className="mt-2 h-8 w-28" /> : v);
  const tile = "rounded-2xl border border-gray-200 bg-white p-4";
  const monthName = MONTHS[month - 1];

  return (
    <Wrapper>
      {/* Header: month nav + record */}
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => shift(-1)}
            aria-label="Previous month"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-gray-200 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ChevronLeft size={20} />
          </button>
          <h1 className="min-w-[150px] text-center text-lg font-semibold text-gray-900">
            {MONTHS[month - 1]} {year}
          </h1>
          <button
            onClick={() => shift(1)}
            disabled={isCurrentMonth}
            aria-label="Next month"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-gray-200 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="flex gap-2">
          {reportMenu("Advance report")}
          <Button onClick={() => setDialogOpen(true)} className="h-11 gap-2">
            <Plus size={18} />
            Record payout
          </Button>
        </div>
      </div>

      {/* Summary: this month, plus the advances still open today */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <div className="col-span-2 rounded-2xl bg-blue-600 p-4 text-white md:col-span-1">
          <div className="flex items-center gap-2 text-sm font-medium text-blue-100">
            <Wallet size={18} /> Paid in {monthName}
          </div>
          {val(<p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{inr(total)}</p>)}
          <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-blue-100">
            {payouts.length} payment{payouts.length === 1 ? "" : "s"}
            {prev !== undefined && !loading && (
              <>
                <span aria-hidden>·</span>
                {/* A month in progress is compared by amount, not %, so it doesn't read as a drop. */}
                {isCurrentMonth ? (
                  <span>{MON[month - 2]} was {inr(prev)}</span>
                ) : (
                  <>
                    {total >= prev ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    {inr(Math.abs(total - prev))} {total >= prev ? "more" : "less"} than {MON[month - 2]}
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className={tile}>
          <div className="flex items-center gap-2 text-sm font-medium text-gray-500">
            <Banknote size={18} style={{ color: SALARY_COLOR }} /> Salary paid
          </div>
          {val(<p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-gray-900">{inr(salaryTotal)}</p>)}
          <p className="mt-1 text-xs text-gray-500">
            Paid as salary in {monthName}
          </p>
        </div>
        <div className={tile}>
          <div className="flex items-center gap-2 text-sm font-medium text-gray-500">
            <HandCoins size={18} style={{ color: ADVANCE_COLOR }} /> Advances given
          </div>
          {val(<p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-gray-900">{inr(advanceTotal)}</p>)}
          <p className="mt-1 text-xs text-gray-500">
            Paid in {monthName}, not yet settled by a salary
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 md:col-span-1">
          <div className="flex items-center gap-2 text-sm font-medium text-amber-800">
            <HandCoins size={18} /> Open advances
          </div>
          {val(<p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-amber-800">{inr(adv?.total || 0)}</p>)}
          <p className="mt-1 text-xs text-amber-800">Today · {openStaff.length} staff, since their last salary</p>
        </div>
        <div className={`${tile} col-span-2 md:col-span-1`}>
          <div className="flex items-center gap-2 text-sm font-medium text-gray-500">
            <CheckCircle2 size={18} className={awaiting ? "text-amber-600" : "text-green-600"} /> Receipts
          </div>
          {val(
            <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-gray-900">
              {confirmed}
              <span className="text-sm font-normal tracking-normal text-gray-500"> of {asked} confirmed</span>
            </p>
          )}
          {asked > 0 && (
            <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
              <div className="bg-green-600" style={{ width: `${(confirmed / asked) * 100}%` }} />
              <div className="bg-amber-400" style={{ width: `${(awaiting / asked) * 100}%` }} />
            </div>
          )}
          <p className="mt-1.5 text-xs text-gray-500">
            {awaiting ? `${awaiting} awaiting` : asked ? "All confirmed" : "None asked to confirm"}
            {payouts.length - asked > 0 ? ` · ${payouts.length - asked} need no confirmation` : ""}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="mb-6 grid gap-3 lg:grid-cols-5">
        <section className={`${tile} lg:col-span-3`} aria-labelledby="trend-title">
          <h2 id="trend-title" className="text-[15px] font-semibold text-gray-900">Payouts by month, {year}</h2>
          <p className="mb-3 text-[13px] text-gray-500">Salary and advances paid each month. Click a bar to open that month.</p>
          {loading ? (
            <Skeleton className="h-[260px] w-full" />
          ) : (
            <MonthTrend
              data={trend}
              selected={month}
              onSelect={(m) => {
                setMonth(m);
                setOpenId(null);
              }}
            />
          )}
        </section>
        <section className={`${tile} lg:col-span-2`} aria-labelledby="staff-title">
          <h2 id="staff-title" className="text-[15px] font-semibold text-gray-900">Who was paid in {monthName}</h2>
          <p className="mb-3 text-[13px] text-gray-500">Per staff member, largest first.</p>
          {loading ? (
            <Skeleton className="h-[260px] w-full" />
          ) : paidStaff.length ? (
            <StaffBreakdown data={paidStaff} />
          ) : (
            <p className="py-16 text-center text-sm text-gray-500">No payouts in {monthName} {year} yet.</p>
          )}
        </section>
      </div>

      {/* Advances still open: the report */}
      <section className="mb-6 rounded-2xl border border-amber-200 bg-white" aria-labelledby="open-title">
        <div className="flex flex-col gap-3 border-b border-amber-100 p-4 md:flex-row md:items-start md:justify-between md:p-5">
          <div>
            <h2 id="open-title" className="text-[15px] font-semibold text-gray-900">
              Advances since last salary <span className="font-normal text-gray-500">· as of today</span>
            </h2>
            <p className="mt-1 max-w-2xl text-[13px] text-gray-500">{ADVANCE_RULE}</p>
          </div>
          {reportMenu("Download report")}
        </div>
        {loading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : openStaff.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">No open advances: every advance has been settled by a salary.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {openStaff.map((s) => (
              <li
                key={s.employeeID}
                className="grid gap-2 px-4 py-3 md:grid-cols-[minmax(0,16rem)_1fr_8rem] md:items-center md:gap-4 md:px-5"
              >
                <div>
                  <p className="text-sm font-semibold capitalize text-gray-900">{s.name}</p>
                  <p className="text-xs text-gray-500">
                    {s.lastSalary
                      ? `Last salary ${shortDate(s.lastSalary.date)} (${inr(s.lastSalary.amount)}) · ${daysAfter(adv!.asOf, s.lastSalary.date)} days ago`
                      : "No salary on record"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.advances.map((a) => (
                    <span
                      key={a._id}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs tabular-nums ring-1 ring-inset ${
                        a.beforeSalary ? "bg-red-50 text-red-800 ring-red-200" : "bg-amber-50 text-amber-900 ring-amber-200"
                      }`}
                      title={a.beforeSalary ? "Dated on or before the last salary but still an advance: check its type" : undefined}
                    >
                      {a.beforeSalary && <AlertTriangle size={12} />}
                      {shortDate(a.date)} · <span className="font-semibold">{inr(a.amount)}</span>
                      {a.receivedAt ? (
                        <CheckCircle2 size={12} className="text-green-700" aria-label="confirmed" />
                      ) : a.notifiedAt ? (
                        <Clock size={12} className="text-amber-600" aria-label="awaiting confirmation" />
                      ) : null}
                    </span>
                  ))}
                </div>
                <div className="md:text-right">
                  <p className="text-sm font-semibold tabular-nums text-amber-800">{inr(s.total)}</p>
                  <div className="mt-1 h-1.5 rounded-full bg-amber-100 md:ml-auto md:w-28" aria-hidden>
                    <div className="h-full rounded-full bg-amber-500" style={{ width: `${(s.total / maxOpen) * 100}%` }} />
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {s.advances.length} advance{s.advances.length === 1 ? "" : "s"}
                  </p>
                </div>
              </li>
            ))}
            <li className="flex items-center justify-between bg-amber-50/60 px-4 py-3 text-sm font-semibold md:px-5">
              <span className="text-gray-900">Total open</span>
              <span className="tabular-nums text-amber-800">{inr(adv?.total || 0)}</span>
            </li>
          </ul>
        )}
        {!loading && (
          <div className="flex flex-col gap-1 border-t border-gray-100 px-4 py-3 text-xs text-gray-500 md:flex-row md:justify-between md:px-5">
            <span>{noAdvance.length > 0 && `No advance since last salary: ${noAdvance.map((s) => s.name).join(", ")}`}</span>
            <span className="inline-flex shrink-0 items-center gap-3">
              <span className="inline-flex items-center gap-1"><CheckCircle2 size={12} className="text-green-700" /> Confirmed</span>
              <span className="inline-flex items-center gap-1"><Clock size={12} className="text-amber-600" /> Awaiting confirmation</span>
            </span>
          </div>
        )}
      </section>

      <h2 className="mb-3 text-[15px] font-semibold text-gray-900">Every staff member, {monthName} {year}</h2>

      {/* All staff, one uniform table */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50 hover:bg-gray-50">
              <TableHead className="text-gray-600">Staff</TableHead>
              <TableHead className="text-right text-gray-600">Salary</TableHead>
              <TableHead className="text-right text-gray-600" title="Advances not yet settled by a salary">Advance</TableHead>
              <TableHead className="text-right text-gray-600">Total</TableHead>
              <TableHead className="hidden text-right text-gray-600 sm:table-cell">Payments</TableHead>
              <TableHead className="hidden text-gray-600 md:table-cell">Confirmation</TableHead>
              <TableHead className="hidden w-10 sm:table-cell"><span className="sr-only">Details</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-9 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              : byStaff.map((s) => {
                  const open = openId === s.employeeID;
                  const list = payoutsFor.get(s.employeeID) || [];
                  const asked = list.some((p) => p.notifiedAt);
                  const paid = split.get(s.employeeID) || { salary: 0, advance: 0 };
                  return (
                    <React.Fragment key={s.employeeID}>
                      <TableRow
                        className={`cursor-pointer ${open ? "bg-blue-50/40" : ""}`}
                        onClick={() => s.count && setOpenId(open ? null : s.employeeID)}
                      >
                        <TableCell className="py-3">
                          <p className="text-sm font-semibold capitalize text-gray-900">{s.name}</p>
                          <p className="text-xs text-gray-500">
                            ID {s.employeeID}
                            {s.role ? ` · ${s.role}` : ""}
                            {!s.active && (
                              <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 font-medium text-gray-600">inactive</span>
                            )}
                          </p>
                          {s.pending > 0 && (
                            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700 md:hidden">
                              <Clock size={12} /> {s.pending} awaiting
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-right"><Money n={paid.salary} /></TableCell>
                        <TableCell className="text-right"><Money n={paid.advance} tone="font-medium text-amber-700" /></TableCell>
                        <TableCell className="text-right"><Money n={s.total} strong /></TableCell>
                        <TableCell className="hidden text-right tabular-nums text-gray-600 sm:table-cell">
                          {s.count || <span className="text-gray-300">—</span>}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {s.pending > 0 ? (
                            <span className="inline-flex items-center gap-1 text-sm font-medium text-amber-700">
                              <Clock size={14} /> {s.pending} awaiting
                            </span>
                          ) : asked ? (
                            <span className="inline-flex items-center gap-1 text-sm font-medium text-green-700">
                              <CheckCircle2 size={14} /> All confirmed
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {s.count > 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenId(open ? null : s.employeeID);
                              }}
                              aria-expanded={open}
                              aria-label={`${open ? "Hide" : "Show"} ${s.name}'s payments`}
                              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                            >
                              <ChevronDown size={18} className={`text-gray-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                            </button>
                          )}
                        </TableCell>
                      </TableRow>
                      {open && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={7} className="bg-gray-50/70 px-3 py-2 md:px-6">
                            <ul className="divide-y divide-gray-200">
                              {list.map((p) => (
                                <li key={p._id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="w-14 text-sm font-medium text-gray-700">{dayLabel(p.date)}</span>
                                      <TypeBadge p={p} />
                                      <span className="text-sm font-semibold tabular-nums text-gray-900">{inr(p.amount)}</span>
                                    </div>
                                    <ReceiptStatus p={p} />
                                  </div>
                                  <div className="flex shrink-0 gap-2 self-start">
                                    {/* A payment on or before a salary is salary by rule, so it has no type to change. */}
                                    {!p.settledBy && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={changing !== null}
                                        onClick={() => changeType(p, typeOf(p) === "advance" ? "salary" : "advance")}
                                        className="h-9"
                                      >
                                        {changing === p._id && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                                        Mark as {typeOf(p) === "advance" ? "salary" : "advance"}
                                      </Button>
                                    )}
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      disabled={changing !== null}
                                      onClick={() => setToDelete(p)}
                                      aria-label={`Delete ${inr(p.amount)} paid on ${dayLabel(p.date)}`}
                                      className="h-9 gap-1.5 text-red-600 hover:bg-red-50 hover:text-red-700"
                                    >
                                      <Trash2 size={15} /> Delete
                                    </Button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })}
            {!loading && byStaff.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-gray-500">
                  No active staff, and no payouts in {MONTHS[month - 1]} {year}.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {!loading && byStaff.length > 0 && (
            <TableFooter>
              <TableRow className="bg-gray-50 font-semibold hover:bg-gray-50">
                <TableCell>Total</TableCell>
                <TableCell className="text-right"><Money n={salaryTotal} /></TableCell>
                <TableCell className="text-right"><Money n={advanceTotal} tone="text-amber-700" /></TableCell>
                <TableCell className="text-right"><Money n={total} strong /></TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{payouts.length}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {awaiting > 0 ? <span className="text-amber-700">{awaiting} awaiting</span> : null}
                </TableCell>
                <TableCell className="hidden sm:table-cell" />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      {/* Delete payout confirmation */}
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this payout?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-gray-600">
                {toDelete && (
                  <p>
                    {inr(toDelete.amount)} {typeOf(toDelete)} paid to <span className="font-medium capitalize text-gray-900">{toDelete.name}</span> on{" "}
                    {dayLabel(toDelete.date)}. This can&rsquo;t be undone.
                  </p>
                )}
                {toDelete && typeOf(toDelete) === "salary" && !toDelete.settledBy && (
                  <p>Payments it had turned into salary become advances again, unless an earlier salary covers them.</p>
                )}
                {toDelete?.receipt?.at && <p>The staff member&rsquo;s receipt confirmation is deleted with it.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={changing !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={changing !== null}
              onClick={(e) => {
                e.preventDefault();
                if (toDelete) remove(toDelete);
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              {changing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Record payout dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record a payout</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-sm text-gray-600">Staff</Label>
              <Select value={formStaff} onValueChange={setFormStaff}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select staff" />
                </SelectTrigger>
                <SelectContent>
                  {activeStaff.map((s) => (
                    <SelectItem key={s.employeeID} value={String(s.employeeID)}>
                      {s.name} · {s.employeeID}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label id="pay-type" className="text-sm text-gray-600">Type</Label>
              <div role="radiogroup" aria-labelledby="pay-type" className="mt-1 grid grid-cols-2 gap-2">
                {(["advance", "salary"] as PayType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={formType === t}
                    onClick={() => setFormType(t)}
                    className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
                      formType === t
                        ? t === "salary"
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-amber-500 bg-amber-50 text-amber-800"
                        : "border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {t === "salary" ? <Banknote size={16} /> : <HandCoins size={16} />}
                    {t === "salary" ? "Salary" : "Advance"}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-gray-500">
                {formType === "salary"
                  ? `All advances paid to ${formStaffName || "this staff member"} on or before this date will count as salary.`
                  : "Stays an advance until a salary is recorded on or after this date."}
              </p>
            </div>
            <div>
              <Label htmlFor="pay-amount" className="text-sm text-gray-600">Amount (₹)</Label>
              <Input
                id="pay-amount"
                type="number"
                inputMode="numeric"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                className="mt-1"
                placeholder="0"
              />
            </div>
            <div>
              <Label htmlFor="pay-date" className="text-sm text-gray-600">Date</Label>
              <Input
                id="pay-date"
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={record} disabled={saving} className="w-full sm:w-auto">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Record {formType}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Wrapper>
  );
};

export default Payouts;
