import Wrapper from "@/components/Wrapper";
import { PageTitle } from "@/components/Tracking/Bits";
import { Button } from "@/components/ui/button";
import { errMsg, useTrackingApi } from "@/lib/tracking";
import { deviceName } from "@/lib/passkey";
import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

type Row = {
  sid?: string;
  method: string;
  ok: boolean;
  reason: string;
  ip: string;
  userAgent: string;
  device: string;
  at: string;
  lastUsedAt?: string;
  endedAt?: string | null;
  endReason?: string;
  active: boolean;
  current: boolean;
};

const when = (d?: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
// deviceName says "this device" when it can't tell the OS; here that would point at the wrong device.
const label = (r: Row) => r.device || deviceName(r.userAgent || "").replace(/^Browser on this device$/, "Unknown device").replace("this device", "unknown OS");
const METHOD: Record<string, string> = { otp: "SMS code", passkey: "Passkey", staff: "Staff app", legacy: "Earlier sign-in" };

const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => (
  <div className="mb-8 max-w-4xl overflow-x-auto rounded-lg border border-gray-200">
    <table className="w-full text-sm">
      <thead className="bg-gray-50 text-left text-gray-500">
        <tr>
          {head.map((h, i) => (
            <th key={i} className="px-3 py-2 font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

const Empty = ({ cols, text }: { cols: number; text: string }) => (
  <tr>
    <td colSpan={cols} className="px-3 py-6 text-center text-gray-500">
      {text}
    </td>
  </tr>
);

// Every device signed in to this account, and the latest sign-in attempts.
const SessionsPage = () => {
  const { api, ready } = useTrackingApi();
  const [data, setData] = useState<{ sessions: Row[]; activity: Row[] } | null>(null);

  const load = useCallback(async () => {
    if (!ready) return;
    try {
      setData((await api.get("/auth/sessions")).data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [api, ready]);

  useEffect(() => {
    load();
  }, [load]);

  const signOutDevice = async (r: Row) => {
    if (!window.confirm(`Sign out ${label(r)}? It will need to sign in again.`)) return;
    try {
      await api.delete(`/auth/sessions/${r.sid}`);
      toast.success("Signed out");
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Wrapper>
      <PageTitle title="Sessions" sub="Devices signed in to your account. A device unused for 7 days is signed out on its own." />

      <h2 className="mb-2 text-sm font-semibold text-gray-700">Signed-in devices</h2>
      <Table head={["Device", "Signed in", "Last active", "IP", ""]}>
        {data?.sessions.map((r) => (
          <tr key={r.sid} className="border-t border-gray-100">
            <td className="px-3 py-2">
              {label(r)}
              <span className="ml-2 text-xs text-gray-400">{METHOD[r.method] || r.method}</span>
            </td>
            <td className="px-3 py-2">{when(r.at)}</td>
            <td className="px-3 py-2">{when(r.lastUsedAt)}</td>
            <td className="px-3 py-2 text-gray-500">{r.ip || "—"}</td>
            <td className="px-3 py-2 text-right">
              {r.current ? (
                <span className="text-xs font-medium text-green-700">This device</span>
              ) : (
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => signOutDevice(r)}>
                  Sign out
                </Button>
              )}
            </td>
          </tr>
        ))}
        {data?.sessions.length === 0 && <Empty cols={5} text="No signed-in devices." />}
        {!data && <Empty cols={5} text="Loading…" />}
      </Table>

      <h2 className="mb-2 text-sm font-semibold text-gray-700">Recent sign-ins</h2>
      <Table head={["When", "Result", "Device", "IP"]}>
        {data?.activity.map((r, i) => (
          <tr key={r.sid || i} className="border-t border-gray-100">
            <td className="px-3 py-2">{when(r.at)}</td>
            <td className="px-3 py-2">
              {r.ok ? (
                <span className="text-green-700">{METHOD[r.method] || r.method}</span>
              ) : (
                <span className="text-red-600">Failed: {r.reason}</span>
              )}
              {r.endedAt && <span className="ml-2 text-xs text-gray-400">ended {when(r.endedAt)}</span>}
            </td>
            <td className="px-3 py-2">{label(r)}</td>
            <td className="px-3 py-2 text-gray-500">{r.ip || "—"}</td>
          </tr>
        ))}
        {data?.activity.length === 0 && <Empty cols={4} text="No sign-ins recorded yet." />}
        {!data && <Empty cols={4} text="Loading…" />}
      </Table>
    </Wrapper>
  );
};

export default SessionsPage;
