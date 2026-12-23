import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

// Same blue / amber as the Salary and Advance badges, so a colour means one thing across the page.
export const SALARY_COLOR = "#2563EB";
export const ADVANCE_COLOR = "#D97706";

const config = {
  salary: { label: "Salary", color: SALARY_COLOR },
  advance: { label: "Advance", color: ADVANCE_COLOR },
} satisfies ChartConfig;

const inr = (n: number) => "₹" + Math.round(n || 0).toLocaleString("en-IN");
const short = (n: number) => (n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${Math.round(n / 1000)}k` : `₹${n}`);

// Tooltip row: colour key, series name, rupee value.
const money = (value: unknown, name: unknown) => (
  <div className="flex w-full items-center gap-2">
    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: name === "advance" ? ADVANCE_COLOR : SALARY_COLOR }} />
    <span className="text-muted-foreground">{name === "advance" ? "Advance" : "Salary"}</span>
    <span className="ml-auto font-medium tabular-nums text-foreground">{inr(Number(value))}</span>
  </div>
);

export type MonthPoint = { month: number; label: string; salary: number; advance: number; total: number };

// Salary vs advance per month of the year; the month on screen is drawn solid, the rest faded. Click a bar to open that month.
export function MonthTrend({ data, selected, onSelect }: { data: MonthPoint[]; selected: number; onSelect: (m: number) => void }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
      <BarChart data={data} margin={{ top: 8, left: 4, right: 4 }} onClick={(e: any) => {
          const i = e?.activeTooltipIndex;
          if (i != null && data[i]) onSelect(data[i].month);
        }}>
        <CartesianGrid vertical={false} stroke="#E5E7EB" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={short} />
        <ChartTooltip
          cursor={{ fill: "#F3F4F6" }}
          content={<ChartTooltipContent formatter={money} labelFormatter={(l, p) => `${l} · ${inr(p?.[0]?.payload?.total)}`} />}
        />
        <ChartLegend content={<ChartLegendContent />} />
        {(["salary", "advance"] as const).map((k) => (
          <Bar key={k} dataKey={k} stackId="a" fill={config[k].color} radius={k === "advance" ? [4, 4, 0, 0] : 0} className="cursor-pointer">
            {data.map((d) => (
              <Cell key={d.month} fillOpacity={d.month === selected ? 1 : 0.35} />
            ))}
          </Bar>
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export type StaffPoint = { name: string; salary: number; advance: number; total: number };

// Who was paid what this month, largest first, with the total printed at the end of each bar.
export function StaffBreakdown({ data }: { data: StaffPoint[] }) {
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(140, data.length * 34 + 40) }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 56, top: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={104} tick={{ fontSize: 12 }} />
        <ChartTooltip cursor={{ fill: "#F3F4F6" }} content={<ChartTooltipContent formatter={money} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="salary" stackId="s" fill={SALARY_COLOR} barSize={18} />
        <Bar dataKey="advance" stackId="s" fill={ADVANCE_COLOR} barSize={18} radius={[0, 4, 4, 0]}>
          <LabelList dataKey="total" position="right" formatter={inr} className="fill-gray-700 text-xs font-medium" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
