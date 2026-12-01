import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OFFER_KEY, addPasskey } from "@/lib/passkey";
import { errMsg, useTrackingApi } from "@/lib/tracking";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";

const SNOOZE_MS = 7 * 24 * 3600 * 1000;

// Asks once per browser, right after sign-in, to create a passkey here. Browsers only create
// one after a click and Face ID / fingerprint, so this is one button rather than silent.
const PasskeyOffer = () => {
  const { api, ready } = useTrackingApi();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !browserSupportsWebAuthn()) return;
    const v = localStorage.getItem(OFFER_KEY);
    if (v === "done" || (v && Date.now() < Number(v))) return;
    setOpen(true);
  }, [ready]);

  const later = () => {
    localStorage.setItem(OFFER_KEY, String(Date.now() + SNOOZE_MS));
    setOpen(false);
  };

  const create = async () => {
    setBusy(true);
    try {
      const r = await addPasskey(api, "");
      if (r === "cancelled") return;
      toast.success(r === "added" ? "Passkey created. Next time, choose “Sign in with a passkey”." : "This device already has a passkey for your account.");
      setOpen(false);
    } catch (e: any) {
      toast.error(e?.response ? errMsg(e) : e?.message || "Couldn't create the passkey");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && later()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sign in faster with a passkey</DialogTitle>
          <DialogDescription>
            Create a passkey on this device and sign in with Face ID, your fingerprint or screen lock instead of waiting for an SMS code.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={later} disabled={busy}>
            Not now
          </Button>
          <Button onClick={create} disabled={busy}>
            {busy ? "Waiting for device…" : "Create passkey"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PasskeyOffer;
