import Link from "next/link";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 24 }}>Sign in</h1>
      {error === "link" && (
        /* /auth/confirm collapses invite and recovery into one ?error=link, so the copy cannot name
           the flow the reader came from. It points at the two things that can actually fix it: the
           link below the form, and an admin. The old ending, "Request a new one", had no target (#471). */
        <p className="alert" role="alert">
          That link has expired or was already used. If you were resetting your password, use the Forgot password
          link below. If you were accepting an invite, ask an admin to send you a new one.
        </p>
      )}
      {error === "no_profile" && (
        <p className="alert" role="alert">
          Your account is no longer active. To have it reactivated, ask an administrator.
        </p>
      )}
      <SignInForm next={next ?? null} />
      <Link href="/forgot-password">Forgot password?</Link>
    </div>
  );
}
