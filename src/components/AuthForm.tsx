"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Loader2, Mail, Lock, User, MapPin } from "lucide-react";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.4 7.4l3.2 2.3C7.4 7.9 9.5 6.4 12 6.4c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2c-3.8 0-7.1 2.2-8.6 5.2z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.8c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.4c1.6 3.2 4.9 5.5 8.8 5.5z"
      />
      <path
        fill="#4285F4"
        d="M21.4 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.2 2.6-2.5 3.4l3 2.5c1.8-1.7 3.4-4.2 3.4-8.2z"
      />
    </svg>
  );
}

export function AuthForm({
  mode,
  googleEnabled,
  callbackUrl = "/",
}: {
  mode: "signup" | "login";
  googleEnabled: boolean;
  callbackUrl?: string;
}) {
  const router = useRouter();
  const isSignup = mode === "signup";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [homeCity, setHomeCity] = useState("Bengaluru");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setGoogleNotice(null);
    if (!googleEnabled) {
      setGoogleNotice(
        "Google OAuth isn't configured yet. Add AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET to your .env file and restart the server."
      );
      return;
    }
    setGoogleLoading(true);
    try {
      await signIn("google", { callbackUrl });
    } catch {
      setError("Could not start Google sign-in. Please try again.");
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGoogleNotice(null);
    setLoading(true);

    try {
      if (isSignup) {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password, homeCity }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Could not create account.");
          setLoading(false);
          return;
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError(
          isSignup
            ? "Account created, but auto sign-in failed. Please sign in manually."
            : "Invalid email or password."
        );
        setLoading(false);
        return;
      }

      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1e222a] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] space-y-6">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {isSignup ? "Create your account" : "Welcome back"}
          </h1>
          <p className="text-sm text-slate-400">
            {isSignup
              ? "Sign up to explore live crowd maps & 7-day forecasts."
              : "Sign in to view live India crowd maps & forecasts."}
          </p>
        </div>

        {/* Auth card */}
        <div className="rounded-2xl border border-[#404656] bg-[#2a2f3a] p-6 shadow-2xl space-y-5">
          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={handleGoogle}
            disabled={googleLoading || loading}
            className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-[#404656] bg-[#242832] hover:bg-[#333946] hover:border-slate-500 px-4 py-2.5 text-sm font-semibold text-slate-100 transition cursor-pointer disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
            ) : (
              <GoogleIcon />
            )}
            Continue with Google
          </button>

          {googleNotice && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
              {googleNotice}
            </div>
          )}

          {/* Divider */}
          <div className="relative flex items-center">
            <div className="flex-1 border-t border-[#404656]" />
            <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              or with email
            </span>
            <div className="flex-1 border-t border-[#404656]" />
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isSignup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-xl border border-[#404656] bg-[#1e222a] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#ff6b35] transition"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-300"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#404656] bg-[#1e222a] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#ff6b35] transition"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-300"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignup ? "At least 6 characters" : "Enter your password"}
                  className="w-full rounded-xl border border-[#404656] bg-[#1e222a] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#ff6b35] transition"
                />
              </div>
            </div>

            {isSignup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-city"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Home City
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-city"
                    type="text"
                    value={homeCity}
                    onChange={(e) => setHomeCity(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full rounded-xl border border-[#404656] bg-[#1e222a] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#ff6b35] transition"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#ff6b35] hover:bg-[#ff7d4d] px-4 py-2.5 text-sm font-bold text-white transition cursor-pointer disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSignup ? "Create Account" : "Sign In"}
            </button>
          </form>

          {/* Footer link */}
          <p className="text-center text-xs text-slate-400">
            {isSignup ? (
              <>
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#ff6b35] hover:underline"
                >
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to Echo?{" "}
                <Link
                  href="/signup"
                  className="font-semibold text-[#ff6b35] hover:underline"
                >
                  Create an account
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
