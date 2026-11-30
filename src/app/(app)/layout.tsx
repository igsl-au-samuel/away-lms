import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Nav } from "../../components/nav";
import { createClient } from "../../lib/supabase/server";
import { getRequestViewer } from "../../server/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const viewer = await getRequestViewer();
  if (!viewer) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    const authCookies = (await cookies())
      .getAll()
      .map((cookie) => cookie.name)
      .filter((name) => name.includes("-auth-token"));
    console.error(
      `[diag] layout redirect: getUser=${data.user ? "user" : "no-user"} ${
        error
          ? `${error.name} code=${(error as { code?: string }).code ?? "-"} status=${(error as { status?: number }).status ?? "-"} ${error.message}`
          : "no-error"
      } cookies=[${authCookies.join(",")}]`,
    );
    // Signed in without an active profile: the next sign-in replaces the inert session.
    redirect(data.user ? "/sign-in?error=no_profile" : "/sign-in");
  }
  return (
    <div className="shell">
      <Nav name={viewer.full_name} role={viewer.role} />
      <div>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
