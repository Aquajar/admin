// "Advances since last salary" report: every advance still open per staff member,
// i.e. paid after that person's most recent salary. Data comes from GET /payout/advances.

export type OpenAdvance = {
  _id: string;
  date: string;
  amount: number;
  note?: string;
  beforeSalary: boolean;
  notifiedAt?: string | null;
  receivedAt?: string | null;
};
export type StaffAdvances = {
  employeeID: number;
  name: string;
  role: string;
  active: boolean;
  lastSalary: { date: string; amount: number } | null;
  advances: OpenAdvance[];
  total: number;
};
export type AdvanceReport = { asOf: string; total: number; count: number; staff: StaffAdvances[] };

export const ADVANCE_RULE =
  "Advances paid after each staff member's most recent salary. Recording a salary settles every advance dated on or before it (same day included), so only later advances are open.";

const BRAND = "#1C63B0";
const AMBER = "#B45309";
const DAY = 86400000;
const IST = 5.5 * 3600000;

// Calendar day in India, so a 00:00 UTC row and a 12:00 IST row on the same date count as one day.
const istDay = (d: string) => Math.floor((new Date(d).getTime() + IST) / DAY);
export const daysAfter = (d: string, from: string) => istDay(d) - istDay(from);
export const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const generatedLabel = (d: string) =>
  new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const receiptLabel = (a: OpenAdvance) =>
  a.receivedAt ? `Confirmed ${fmtDate(a.receivedAt)}` : a.notifiedAt ? "Awaiting confirmation" : "Not required";

const withAdvances = (r: AdvanceReport) => r.staff.filter((s) => s.advances.length > 0);
const withoutAdvances = (r: AdvanceReport) => r.staff.filter((s) => s.advances.length === 0);

export const reportFileBase = (r: AdvanceReport) =>
  `aquajar-advances-since-last-salary-${new Date(r.asOf).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}`;

// ── XLSX (sheetjs-style): Summary sheet + one row per advance ─────────────────
export async function exportAdvanceXLSX(r: AdvanceReport) {
  const mod: any = await import("sheetjs-style");
  const XLSX = mod.default || mod;

  const fill = (hex: string) => ({ patternType: "solid", fgColor: { rgb: hex.slice(1) } });
  const color = (hex: string) => ({ rgb: "FF" + hex.slice(1) });
  const thin = { style: "thin", color: color("#E5E7EB") };
  const grid = { top: thin, bottom: thin, left: thin, right: thin };
  const money = "#,##0";

  const build = (
    title: string,
    headers: string[],
    rows: (string | number)[][],
    totalRow: (string | number)[],
    widths: number[],
    moneyCols: number[]
  ) => {
    const last = headers.length - 1;
    const aoa: (string | number)[][] = [
      [`AQUAJAR  ·  ${title}  ·  as of ${fmtDate(r.asOf)}`],
      [ADVANCE_RULE],
      [],
      headers,
      ...rows,
      totalRow,
      [],
      [`Generated ${generatedLabel(r.asOf)}`],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const style = (R: number, C: number, s: Record<string, any>) => {
      const k = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[k]) ws[k] = { t: "s", v: "" };
      ws[k].s = { ...s, font: { name: "Arial", sz: 10, ...(s.font || {}) } };
      if (moneyCols.includes(C) && typeof ws[k].v === "number") { ws[k].z = money; ws[k].s.numFmt = money; }
    };
    const HEAD = 3;
    const TOTAL = HEAD + rows.length + 1;
    for (let c = 0; c <= last; c++) {
      style(0, c, { fill: fill(BRAND), font: { bold: true, sz: 13, color: color("#FFFFFF") }, alignment: { vertical: "center", indent: 1 } });
      style(1, c, { font: { sz: 9, color: color("#6B7280") }, alignment: { vertical: "center", wrapText: true, indent: 1 } });
      style(HEAD, c, {
        fill: fill("#F3F4F6"),
        border: grid,
        font: { bold: true, sz: 10 },
        alignment: { horizontal: moneyCols.includes(c) ? "right" : "left", vertical: "center" },
      });
      for (let R = HEAD + 1; R < TOTAL; R++)
        style(R, c, { border: grid, alignment: { horizontal: moneyCols.includes(c) ? "right" : "left", vertical: "center" } });
      style(TOTAL, c, {
        fill: fill("#FEF3C7"),
        border: { ...grid, top: { style: "medium", color: color(AMBER) } },
        font: { bold: true, color: color(AMBER) },
        alignment: { horizontal: moneyCols.includes(c) ? "right" : "left", vertical: "center" },
      });
    }
    style(TOTAL + 2, 0, { font: { sz: 9, color: color("#9CA3AF") } });
    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: last } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: last } },
    ];
    ws["!cols"] = widths.map((wch) => ({ wch }));
    const heights: { hpt: number }[] = [];
    heights[0] = { hpt: 26 };
    heights[1] = { hpt: 30 };
    ws["!rows"] = heights;
    return ws;
  };

  const staff = withAdvances(r);
  const summary = build(
    "Advances since last salary",
    ["Staff", "ID", "Last salary on", "Last salary (Rs)", "Advances", "Total advance (Rs)"],
    [
      ...staff.map((s) => [
        s.name,
        s.employeeID,
        s.lastSalary ? fmtDate(s.lastSalary.date) : "No salary on record",
        s.lastSalary?.amount ?? "",
        s.advances.length,
        s.total,
      ]),
      ...withoutAdvances(r).map((s) => [
        s.name,
        s.employeeID,
        s.lastSalary ? fmtDate(s.lastSalary.date) : "No salary on record",
        s.lastSalary?.amount ?? "",
        0,
        0,
      ]),
    ],
    ["TOTAL", "", "", "", r.count, r.total],
    [24, 8, 18, 16, 10, 18],
    [3, 5]
  );

  const details = build(
    "Advance payments since last salary",
    ["Staff", "ID", "Last salary on", "Advance date", "Days after salary", "Amount (Rs)", "Receipt", "Note"],
    staff.flatMap((s) =>
      s.advances.map((a) => [
        s.name,
        s.employeeID,
        s.lastSalary ? fmtDate(s.lastSalary.date) : "None",
        fmtDate(a.date),
        s.lastSalary ? daysAfter(a.date, s.lastSalary.date) : "",
        a.amount,
        receiptLabel(a),
        [a.beforeSalary ? "Dated on/before last salary: check type" : "", a.note || ""].filter(Boolean).join(" · "),
      ])
    ),
    ["TOTAL", "", "", "", "", r.total, "", ""],
    [24, 8, 16, 16, 16, 14, 24, 30],
    [5]
  );

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, summary, "Summary");
  XLSX.utils.book_append_sheet(wb, details, "Advances");
  XLSX.writeFile(wb, `${reportFileBase(r)}.xlsx`);
}

// ── PDF (jsPDF vector, A4 portrait) ───────────────────────────────────────────
// Standard fonts are WinAnsi, so amounts use "Rs" (no rupee glyph) and "..." not an ellipsis char.
export async function exportAdvancePDF(r: AdvanceReport) {
  const jspdf = await import("jspdf");
  const JsPDF = (jspdf as any).jsPDF || (jspdf as any).default;
  const pdf = new JsPDF({ unit: "pt", format: "a4", orientation: "portrait" });

  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 36;
  const limit = H - M - 20;
  const rs = (n: number) => "Rs " + Math.round(n || 0).toLocaleString("en-IN");

  const font = (style: "normal" | "bold", size: number, hex = "#111827") => {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
    pdf.setTextColor(hex);
  };
  const box = (x: number, y: number, w: number, h: number, bg: string) => {
    pdf.setFillColor(bg);
    pdf.rect(x, y, w, h, "F");
  };
  const rule = (y: number, hex = "#E5E7EB", w = 0.5) => {
    pdf.setDrawColor(hex);
    pdf.setLineWidth(w);
    pdf.line(M, y, W - M, y);
  };

  // Columns of the advance rows.
  const col = { date: M + 14, days: M + 120, receipt: M + 220, note: M + 345, amount: W - M - 8 };
  const rowH = 17;

  const masthead = () => {
    font("bold", 20, BRAND);
    pdf.text("AQUAJAR", M, M + 14);
    font("normal", 8, "#6B7280");
    pdf.text("Rupsing, Lower Bagdogra, Siliguri, WB - 734014  ·  GSTIN: 19FNQPR3260F2ZG", M, M + 28);
    font("bold", 13, "#111827");
    pdf.text("ADVANCES SINCE LAST SALARY", W - M, M + 12, { align: "right" });
    font("normal", 9, "#6B7280");
    pdf.text(`As of ${fmtDate(r.asOf)}`, W - M, M + 26, { align: "right" });
    rule(M + 38, BRAND, 2);

    const staff = withAdvances(r);
    const tiles = [
      { label: "TOTAL OPEN ADVANCE", value: rs(r.total), hex: AMBER },
      { label: "STAFF WITH ADVANCES", value: String(staff.length), hex: "#111827" },
      { label: "ADVANCE PAYMENTS", value: String(r.count), hex: "#111827" },
    ];
    const tw = (W - 2 * M - 16) / 3;
    const ty = M + 50;
    tiles.forEach((t, i) => {
      const x = M + i * (tw + 8);
      pdf.setFillColor(i === 0 ? "#FFFBEB" : "#F8FAFC");
      pdf.setDrawColor(i === 0 ? "#FCD34D" : "#E5E7EB");
      pdf.setLineWidth(0.75);
      pdf.roundedRect(x, ty, tw, 42, 5, 5, "FD");
      font("bold", 6.5, "#6B7280");
      pdf.text(t.label, x + 10, ty + 14);
      font("bold", 15, t.hex);
      pdf.text(t.value, x + 10, ty + 33);
    });
    font("normal", 8, "#4B5563");
    const lines = pdf.splitTextToSize(ADVANCE_RULE, W - 2 * M);
    pdf.text(lines, M, ty + 60);
    return ty + 60 + lines.length * 10 + 8;
  };

  const runningHead = () => {
    font("bold", 10, BRAND);
    pdf.text("AQUAJAR", M, M + 8);
    font("normal", 9, "#6B7280");
    pdf.text(`Advances since last salary  ·  as of ${fmtDate(r.asOf)}`, W - M, M + 8, { align: "right" });
    rule(M + 15);
    return M + 26;
  };

  const colHead = (y: number) => {
    box(M, y, W - 2 * M, 18, "#F3F4F6");
    font("bold", 7.5, "#374151");
    pdf.text("Advance date", col.date, y + 12);
    pdf.text("Days after salary", col.days, y + 12);
    pdf.text("Receipt", col.receipt, y + 12);
    pdf.text("Note", col.note, y + 12);
    pdf.text("Amount", col.amount, y + 12, { align: "right" });
    return y + 18;
  };

  let y = colHead(masthead());
  const ensure = (h: number) => {
    if (y + h <= limit) return;
    pdf.addPage();
    y = colHead(runningHead());
  };
  const fit = (text: string, maxW: number) => {
    if (pdf.getTextWidth(text) <= maxW) return text;
    let t = text;
    while (t.length > 1 && pdf.getTextWidth(t + "...") > maxW) t = t.slice(0, -1);
    return t.trimEnd() + "...";
  };

  for (const s of withAdvances(r)) {
    ensure(22 + rowH * Math.min(s.advances.length, 3) + 18); // keep a group head with some of its rows
    // Staff group head.
    box(M, y, W - 2 * M, 22, "#EFF6FF");
    font("bold", 9.5, "#111827");
    pdf.text(s.name, M + 6, y + 14.5);
    const nameW = pdf.getTextWidth(s.name);
    font("normal", 7.5, "#6B7280");
    pdf.text(
      `#${s.employeeID}  ·  last salary ${s.lastSalary ? `${fmtDate(s.lastSalary.date)} (${rs(s.lastSalary.amount)})` : "none on record"}`,
      M + 12 + nameW,
      y + 14.5
    );
    y += 22;
    for (const a of s.advances) {
      ensure(rowH);
      font("normal", 8.5, "#111827");
      pdf.text(fmtDate(a.date), col.date, y + 11.5);
      pdf.text(s.lastSalary ? `${daysAfter(a.date, s.lastSalary.date)} days` : "-", col.days, y + 11.5);
      font("normal", 8, a.receivedAt ? "#15803D" : a.notifiedAt ? AMBER : "#6B7280");
      pdf.text(receiptLabel(a), col.receipt, y + 11.5);
      font("normal", 8, a.beforeSalary ? "#B91C1C" : "#4B5563");
      const note = [a.beforeSalary ? "Dated on/before last salary" : "", a.note || ""].filter(Boolean).join(" · ");
      pdf.text(fit(note, col.amount - 60 - col.note), col.note, y + 11.5);
      font("bold", 8.5, "#111827");
      pdf.text(rs(a.amount), col.amount, y + 11.5, { align: "right" });
      y += rowH;
      rule(y);
    }
    ensure(18);
    font("bold", 8.5, AMBER);
    pdf.text(`Total for ${s.name}`, col.date, y + 12);
    pdf.text(rs(s.total), col.amount, y + 12, { align: "right" });
    y += 26;
  }

  ensure(30);
  box(M, y, W - 2 * M, 24, "#FEF3C7");
  pdf.setDrawColor(AMBER);
  pdf.setLineWidth(1.25);
  pdf.line(M, y, W - M, y);
  font("bold", 10, AMBER);
  pdf.text(`TOTAL OPEN ADVANCE  ·  ${r.count} payments`, M + 6, y + 15.5);
  pdf.text(rs(r.total), col.amount, y + 15.5, { align: "right" });
  y += 36;

  const none = withoutAdvances(r);
  if (none.length) {
    font("normal", 8, "#4B5563");
    const lines = pdf.splitTextToSize(`No advance since last salary: ${none.map((s) => s.name).join(", ")}.`, W - 2 * M);
    ensure(lines.length * 10 + 4);
    pdf.text(lines, M, y);
  }

  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    font("normal", 7, "#9CA3AF");
    pdf.text(`Generated ${generatedLabel(r.asOf)}`, M, H - M + 8);
    pdf.text(`Page ${p} of ${pages}`, W - M, H - M + 8, { align: "right" });
  }
  pdf.save(`${reportFileBase(r)}.pdf`);
}
