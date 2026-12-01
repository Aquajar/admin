import Wrapper from "@/components/Wrapper";
import { PageTitle } from "@/components/Tracking/Bits";
import { Button } from "@/components/ui/button";
import { errMsg, useTrackingApi } from "@/lib/tracking";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

type Passkey = { _id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean };

const day = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Never");

// The signed-in admin's passkeys: add one per device (or password manager), remove lost ones.
const PasskeysPage = () => {
  const { api, ready } = useTrackingApi();
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);

  const load = useCallback(async () => {
    if (!ready) return;
    try {
      const { data } = await api.get("/auth/passkey");
      setKeys(data.passkeys);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [api, ready]);

  useEffect(() => {
    setSupported(browserSupportsWebAuthn());
    load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    try {
      const { data: optionsJSON } = await api.post("/auth/passkey/register/options");
      const response = await startRegistration({ optionsJSON });
      await api.post("/auth/passkey/register/verify", { response, name: name.trim() || "Passkey" });
      toast.success("Passkey added. You can sign in with it next time.");
      setName("");
      load();
    } catch (e: any) {
      if (e?.name === "NotAllowedError") toast("Cancelled");
      else if (e?.name === "InvalidStateError") toast.error("This device already has a passkey for your account.");
      else toast.error(e?.response ? errMsg(e) : e?.message || "Couldn't add the passkey");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (k: Passkey) => {
    if (!window.confirm(`Remove "${k.name}"? It won't sign you in any more. Also delete it from that device's password manager.`)) return;
    try {
      await api.delete(`/auth/passkey/${k._id}`);
      toast.success("Passkey removed");
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Wrapper>
      <PageTitle title="Passkeys" sub="Sign in with Face ID, a fingerprint or your screen lock instead of an SMS code." />

      <div className="mb-6 max-w-xl rounded-lg border border-gray-200 p-4">
        <label htmlFor="pk-name" className="mb-1 block text-sm font-medium">
          Add a passkey on this device
        </label>
        <p className="mb-3 text-sm text-gray-500">Name it after the device so you can tell your passkeys apart.</p>
        <div className="flex gap-2">
          <input
            id="pk-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Office laptop, My iPhone"
            maxLength={60}
            className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <Button onClick={add} disabled={busy || !ready || !supported}>
            {busy ? "Waiting for device…" : "Add passkey"}
          </Button>
        </div>
        {!supported && <p className="mt-2 text-sm text-red-600">This browser doesn&apos;t support passkeys.</p>}
      </div>

      <div className="max-w-xl overflow-hidden rounded-lg border border-gray-200">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Added</th>
              <th className="px-3 py-2">Last used</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {keys?.map((k) => (
              <tr key={k._id} className="border-t border-gray-100">
                <td className="px-3 py-2">
                  {k.name}
                  {k.backedUp && <span className="ml-2 text-xs text-gray-400">synced</span>}
                </td>
                <td className="px-3 py-2">{day(k.createdAt)}</td>
                <td className="px-3 py-2">{day(k.lastUsedAt)}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(k)}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
            {keys?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                  No passkeys yet.
                </td>
              </tr>
            )}
            {!keys && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-400">
                  Loading…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Wrapper>
  );
};

export default PasskeysPage;
