import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isGoogleOAuthConfigured } from "@/lib/auth-utils";
import { AuthForm } from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const session = await auth();
  if (session?.user) {
    redirect("/");
  }
  const params = await searchParams;
  const callbackUrl =
    params.callbackUrl && params.callbackUrl.startsWith("/")
      ? params.callbackUrl
      : "/";

  return (
    <AuthForm
      mode="login"
      googleEnabled={isGoogleOAuthConfigured()}
      callbackUrl={callbackUrl}
    />
  );
}
