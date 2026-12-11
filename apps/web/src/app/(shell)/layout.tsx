import { redirect } from "next/navigation";
import { AuthApiUnavailable } from "@/components/a/auth-api-unavailable";
import { EntryReveal } from "@/components/brand/entry-experience";
import { AppShell } from "@/components/shell";
import { ForcedPasswordChange } from "@/components/shell/forced-password-change";
import {
  BUSINESS_LOGIN_PATH,
  fetchBusinessMe,
  isAuthApiUnavailable,
  shouldHideShell,
} from "@/lib/business-auth";

export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status, data } = await fetchBusinessMe();
  if (shouldHideShell(status)) {
    redirect(BUSINESS_LOGIN_PATH);
  }
  if (isAuthApiUnavailable(status) || status !== 200) {
    return <AuthApiUnavailable />;
  }

  if (data?.mustChangePassword) {
    return (
      <ForcedPasswordChange
        email={data.email}
        displayName={data.displayName}
        minPasswordLength={data.minPasswordLength ?? 8}
      />
    );
  }

  return (
    <AppShell>
      <EntryReveal />
      {children}
    </AppShell>
  );
}
