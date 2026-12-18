import { LoginForm } from "@/components/auth/LoginForm";

type Props = { searchParams: Promise<{ next?: string; mode?: string; error?: string }> };

/** /login?next=/editor&mode=sign-up */
export default async function LoginPage({ searchParams }: Props) {
  const { next, mode, error } = await searchParams;
  return <LoginForm next={next} initialMode={mode === "sign-up" ? "sign-up" : "sign-in"} linkError={error === "link"} />;
}
