import React, { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import toast from "react-hot-toast";
import { RefreshCw, Loader2, CheckCircle2 } from "lucide-react";
import Wrapper from "@/components/Wrapper";
import useAxiosInstance from "@/lib/hooks/useAxiosInstance";
import { Button } from "@/components/ui/button";
import { inr } from "@/components/dashboard/StatCard";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// GET /attendance/payroll
type PayrollRow = {
  employeeID: number;
  name: string;
  type?: string;
  salary: number;
  full: number;
  half: number;
  holiday: number;
  absent: number;
  earned: number;
  advances: { date: string; amount: number; note?: string }[];
  advance: number;
  carriedIn: number; // shortfall carried from an earlier month
  carriedFrom?: { year: number; month: number } | null;
  net: number;
  closed?: { at: string; by?: string; carry: number }; // this month's shortfall was carried
  // Salary recorded the month after, plus the advances it settled (those are `advances` then).
  paid?: { amount: number; on: string };
  carryOver?: number; // advances given after that salary: deducted next month
};

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

const selectCls =
  "h-11 rounded-xl border border-[#EAEAEA] bg-white pl-3 pr-10 text-[15px] font-medium text-[#0A0A0A] hover:border-[#D4D4D4] focus:border-[#2563EB] focus:outline-none focus:ring-[3px] focus:ring-[#2563EB]/15";
const th = "border-b border-[#EAEAEA] bg-[#FAFAFA] px-2.5 py-3 text-[13px] font-medium text-[#0A0A0A]";
const td = "border-b border-[#EAEAEA] px-2.5 py-2.5";

const nextMonthName = (m: number) => MONTHS[m % 12].slice(0, 3);

const PayrollPage = () => {
  const { data: session } = useSession();
  const axiosInstance = useAxiosInstance(session);
  const base = process.env.NEXT_PUBLIC_API_URL;

  // Default to last month: the one usually being paid.
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [year, setYear] = useState(last.getFullYear());
  const [month, setMonth] = useState(last.getMonth() + 1);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Only the latest request may fill the table (an older month's slower reply is dropped).
  const latest = useRef(0);
  const load = async () => {
    const req = ++latest.current;
    setLoading(true);
    try {
      const { data } = await axiosInstance.get(`${base}/attendance/payroll?year=${year}&month=${month}`);
      if (req === latest.current) setRows(data.rows || []);
    } catch (error) {
      if (req !== latest.current) return;
      console.error(error);
      toast.error("Failed to load payroll");
    } finally {
      if (req === latest.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (session) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, year, month]);

  const [busy, setBusy] = useState<number | null>(null);
  const monthOver = new Date(year, month, 1) <= new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Advances above pay: close the month and deduct the shortfall from the next payroll.
  const carry = async (r: PayrollRow, undo = false) => {
    const msg = undo
      ? `Undo the carry for ${r.name}? ${MONTHS[month - 1]}'s advances go back to being deducted next month.`
      : `Carry ${inr(-r.net)} to next month for ${r.name}? ${MONTHS[month - 1]} is then closed with nothing to pay, and the next payroll deducts ${inr(-r.net)} instead of these advances.`;
    if (!window.confirm(msg)) return;
    setBusy(r.employeeID);
    try {
      const q = { employeeID: r.employeeID, year, month };
      if (undo) await axiosInstance.delete(`${base}/attendance/payroll/carry`, { params: q });
      else await axiosInstance.post(`${base}/attendance/payroll/carry`, q);
      toast.success(undo ? "Carry undone" : "Carried to next month");
      await load();
    } catch (error: any) {
      console.error(error);
      toast.error(error?.response?.data?.error?.message || error?.response?.data?.message || "Failed");
    } finally {
      setBusy(null);
    }
  };

  const deducted = (r: PayrollRow) => r.advance + (r.carriedIn || 0);
  const total = (k: "earned" | "net") => rows.reduce((s, r) => s + r[k], 0);

  return (
    <Wrapper>
      <div className="flex w-full flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">Payroll</h1>
            <p className="text-[15px] text-[#6B7280]">
              {MONTHS[month - 1]} {year} · from the attendance sheet
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={`${selectCls} w-40`}>
              {MONTHS.map((mn, i) => (
                <option key={mn} value={i + 1}>
                  {mn}
                </option>
              ))}
            </select>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${selectCls} w-[104px]`}>
              {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              onClick={load}
              title="Refresh"
              className="h-11 w-11 rounded-xl border-[#EAEAEA] p-0 text-[#6B7280] shadow-none hover:bg-[#FAFAFA]"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="w-full overflow-auto rounded-2xl border border-[#EAEAEA] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <table className="w-full border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                <th className={`${th} text-left`}>Employee</th>
                <th className={`${th} text-right`}>Salary</th>
                <th className={`${th} text-center`}>Full days</th>
                <th className={`${th} text-center`}>Half days</th>
                <th className={`${th} text-center`}>Holidays</th>
                <th className={`${th} text-center`}>Absent</th>
                <th className={`${th} text-right`}>Earned</th>
                <th className={`${th} text-right`}>Advances</th>
                <th className={`${th} text-right`}>Net payable</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.employeeID} className={r.paid && r.net <= 0 ? "bg-[#F0FDF4]" : "hover:bg-[#FAFAFA]"}>
                  <td className={`${td} whitespace-nowrap`}>
                    <div className="font-medium text-[#0A0A0A]">{r.name}</div>
                    <div className="text-[12px] text-[#9CA3AF]">
                      #{r.employeeID}
                      {r.type ? ` · ${r.type}` : ""}
                    </div>
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{r.salary ? inr(r.salary) : "—"}</td>
                  <td className={`${td} text-center tabular-nums`}>{r.full || "—"}</td>
                  <td className={`${td} text-center tabular-nums`}>{r.half || "—"}</td>
                  <td className={`${td} text-center tabular-nums`}>{r.holiday || "—"}</td>
                  <td className={`${td} text-center tabular-nums text-[#990000]`}>{r.absent || "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{inr(r.earned)}</td>
                  <td
                    className={`${td} text-right tabular-nums text-[#B45309]`}
                    title={r.advances.map((a) => `${fmtDate(a.date)}: ${inr(a.amount)}${a.note ? ` (${a.note})` : ""}`).join("\n")}
                  >
                    {deducted(r) ? `− ${inr(deducted(r))}` : "—"}
                    {r.paid && r.advances.length > 0 && (
                      <div className="text-[12px] text-[#9CA3AF]">settled by the salary</div>
                    )}
                    {!!r.carryOver && (
                      <div className="text-[12px] text-[#6B7280]">
                        {inr(r.carryOver)} given after it → {nextMonthName(month)}
                      </div>
                    )}
                    {!r.paid && r.advances.length > 0 && (
                      <div className="text-[12px] text-[#9CA3AF]">
                        {r.advances.length} since {fmtDate(r.advances[0].date)}
                      </div>
                    )}
                    {r.carriedIn > 0 && (
                      <div className="text-[12px] text-[#9CA3AF]">
                        incl. {inr(r.carriedIn)} carried
                        {r.carriedFrom ? ` from ${MONTHS[r.carriedFrom.month - 1].slice(0, 3)}` : ""}
                      </div>
                    )}
                  </td>
                  <td
                    className={`${td} text-right font-semibold tabular-nums ${r.net < 0 && !r.closed && !r.paid ? "text-[#990000]" : "text-[#0A0A0A]"}`}
                  >
                    {r.paid ? (
                      r.net <= 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[13px] text-[#15803D]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Paid
                          </span>
                          <div className="text-[12px] font-normal text-[#6B7280]">
                            {inr(r.paid.amount)} on {fmtDate(r.paid.on)}
                            {r.net < 0 && ` · ${inr(-r.net)} over`}
                          </div>
                        </>
                      ) : (
                        <>
                          {inr(r.net)}
                          <div className="text-[12px] font-normal text-[#B45309]">
                            still due · {inr(r.paid.amount)} paid {fmtDate(r.paid.on)}
                          </div>
                        </>
                      )
                    ) : r.closed ? (
                      <>
                        {inr(0)}
                        <div className="text-[12px] font-normal text-[#6B7280]">
                          {inr(r.closed.carry)} carried to next month ·{" "}
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => carry(r, true)}
                            className="underline hover:text-[#0A0A0A]"
                          >
                            Undo
                          </button>
                        </div>
                      </>
                    ) : r.net < 0 ? (
                      <>
                        − {inr(-r.net)}
                        <div className="text-[12px] font-normal">advance exceeds pay</div>
                        {monthOver && (
                          <Button
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => carry(r)}
                            className="mt-1 h-8 rounded-lg border-[#EAEAEA] px-2.5 text-[12px] font-medium text-[#0A0A0A] shadow-none"
                          >
                            {busy === r.employeeID && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            Carry to next month
                          </Button>
                        )}
                      </>
                    ) : (
                      inr(r.net)
                    )}
                  </td>
                </tr>
              ))}
              {rows.length > 0 && (
                <tr className="bg-[#FAFAFA] font-semibold">
                  <td className={td} colSpan={6}>
                    Total · {rows.length} staff
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{inr(total("earned"))}</td>
                  <td className={`${td} text-right tabular-nums text-[#B45309]`}>
                    − {inr(rows.reduce((s, r) => s + deducted(r), 0))}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>
                    {inr(rows.reduce((s, r) => s + Math.max(r.closed ? 0 : r.net, 0), 0))}
                    <div className="text-[12px] font-normal text-[#6B7280]">to pay</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading…
            </div>
          )}
          {!loading && rows.length === 0 && <div className="py-10 text-center text-[#6B7280]">No staff found.</div>}
        </div>

        <p className="text-[13px] text-[#9CA3AF]">
          Days come from the Attendance page (save any edits there first). Full day and holiday = salary ÷ 30, half
          day = salary ÷ 60, absent = 0, using the salary in force that day. Advances are every advance not yet
          settled by a salary, as of today: recording this salary on the Payouts page turns them into salary.
          Hover the advance to see each one. A month is paid by the salary recorded in the month after it,
          together with the advances that salary settled; advances given after that salary are deducted from
          the next month. When advances exceed the pay, use Carry to next month (once the
          month is over): the month closes with nothing to pay and the next payroll deducts the shortfall instead.
        </p>
      </div>
    </Wrapper>
  );
};

export default PayrollPage;
