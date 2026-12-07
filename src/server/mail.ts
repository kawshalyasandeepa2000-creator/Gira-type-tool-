import "server-only";
import { ActionError } from "./errors";

const messages = {
  verify: { subject: "Verify your Sandy Velora email", path: "/verify" },
  reset: { subject: "Reset your Sandy Velora password", path: "/reset" },
};

export function authMailer() {
  const { APP_URL, RESEND_API_KEY, AUTH_EMAIL_FROM } = process.env;
  const unavailable = "Email delivery is currently unavailable. Please contact your workspace administrator.";
  if (!APP_URL || !RESEND_API_KEY || !AUTH_EMAIL_FROM) throw new ActionError(unavailable);
  const origin = new URL(APP_URL);
  if (origin.username || origin.password || !["https:", "http:"].includes(origin.protocol)
      || (process.env.NODE_ENV === "production" && origin.protocol !== "https:")) {
    throw new ActionError(unavailable);
  }

  return async (kind: keyof typeof messages, to: string, token: string) => {
    const { subject, path } = messages[kind];
    const url = new URL(path, origin);
    url.searchParams.set("token", token);
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: AUTH_EMAIL_FROM, to: [to], subject, text: `${subject}\n\n${url}\n\nIf you did not request this, you can ignore this email.` }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new ActionError(unavailable);
  };
}
