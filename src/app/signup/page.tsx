import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isGoogleOAuthConfigured } from "@/lib/auth-utils";
import { AuthForm } from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const session = await auth();
  if (session?.user) {
    redirect("/");
  }

  return (
    <AuthForm mode="signup" googleEnabled={isGoogleOAuthConfigured()} />
  );
}
