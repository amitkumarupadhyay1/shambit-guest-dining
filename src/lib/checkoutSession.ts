import { api, GuestApiError } from "@/lib/api";

export async function openDiningCheckoutSession({
  token,
  name,
  phone,
  saveToken,
}: {
  token: string;
  name: string;
  phone: string;
  saveToken: (token: string) => void;
}) {
  // Recover the open check after a lost session-status response.
  const existing = await api.getSessionStatus().catch((err: unknown) => {
    if (err instanceof GuestApiError && err.status === 404) return null;
    throw err;
  });
  let active = existing;
  if (!active) {
    const created = await api.startSession(token, 1, name, phone);
    saveToken(created.guest_token);
    active = await api.getSessionStatus();
  }
  if (!active.session || active.session.status !== "OPEN") {
    throw new Error("The table is unavailable. Please ask the restaurant team for help.");
  }
  return active.session;
}
