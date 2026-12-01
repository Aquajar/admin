import { startRegistration } from "@simplewebauthn/browser";
import type { AxiosInstance } from "axios";

// This browser's passkey state: "done" once it has one (added here, or used to sign in),
// otherwise a timestamp until which the automatic offer stays hidden ("Not now").
export const OFFER_KEY = "aquajar.passkeyOffer";
export const markPasskeyDone = () => localStorage.setItem(OFFER_KEY, "done");

// "Chrome on Mac", "Safari on iPhone": a default name so passkeys can be told apart.
export function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "this device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

// Create a passkey on this device (the device asks for Face ID / fingerprint / screen lock).
// Returns "added", "exists" (this device already has one for the account) or "cancelled".
export async function addPasskey(api: AxiosInstance, name: string): Promise<"added" | "exists" | "cancelled"> {
  const { data: optionsJSON } = await api.post("/auth/passkey/register/options");
  try {
    const response = await startRegistration({ optionsJSON });
    await api.post("/auth/passkey/register/verify", { response, name: name.trim() || deviceName() });
  } catch (e: any) {
    if (e?.name === "InvalidStateError") return markPasskeyDone(), "exists";
    if (e?.name === "NotAllowedError") return "cancelled";
    throw e;
  }
  markPasskeyDone();
  return "added";
}
