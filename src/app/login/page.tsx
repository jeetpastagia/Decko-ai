import { LoginForm } from "@/components/auth/LoginForm";

type Props = { searchParams: Promise<{ next?: string; mode?: string; error?: string }> };

/** /login?next=/editor&mode=sign-up */
export default async function LoginPage({ searchParams }: Props) {
  const { next, mode, error } = await searchParams;
  const linkError = error === "reset" ? "reset" : error === "link" ? "link" : null;
  const initialMode = linkError === "reset" ? "forgot" : mode === "sign-up" ? "sign-up" : "sign-in";
  return <LoginForm next={next} initialMode={initialMode} linkError={linkError} />;
}
