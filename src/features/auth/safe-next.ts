/** Only allow redirects to paths on this site ("/editor?id=…"), never "//evil.com" or "https://…". */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next.slice(0, 500);
}

/** Friendlier wording for common Supabase auth errors. Never reveals whether an email has an account. */
export function authErrorMessage(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("invalid login credentials")) return "Email or password is incorrect.";
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox for the link.";
  if (m.includes("password should be") || m.includes("weak password")) return "Please choose a stronger password (at least 8 characters).";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a minute and try again.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Couldn't create the account. If you already have one, sign in instead.";
  if (m.includes("fetch") || m.includes("network")) return "Couldn't reach the server. Check your connection.";
  return "Something went wrong. Please try again.";
}
