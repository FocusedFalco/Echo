import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { ensureDbSchema } from "@/db/bootstrap";
import { users } from "@/db/schema";
import { getUserDestinationSummaries } from "@/lib/data/queries";
import { CROWD_BENCHMARK } from "@/lib/similarity";
import { cn } from "@/lib/utils";
import { LiveClockHeader, ProfileSidebarLink, UserAvatar } from "@/components/MapSidebar";
import { GenderField, ProfileNotifications, SignOutButton } from "@/components/ProfileClient";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  await ensureDbSchema();
  const [destinations, dbUserRows] = await Promise.all([
    getUserDestinationSummaries(session.user.id ?? ""),
    session.user.email
      ? db
          .select()
          .from(users)
          .where(eq(users.email, session.user.email.toLowerCase()))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const dbUser = dbUserRows[0];
  const displayName = dbUser?.name ?? session.user.name ?? "Traveler";
  const displayEmail = dbUser?.email ?? session.user.email ?? "";
  const homeCity = dbUser?.homeCity ?? "Bengaluru";
  const gender = dbUser?.gender ?? "Not set";
  const avatarImage = dbUser?.image ?? session.user.image ?? null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#1e222a]">
      {/* Fixed 320px Dark Left Sidebar */}
      <aside className="w-full lg:w-[320px] shrink-0 bg-[#2a2f3a] border-b lg:border-b-0 lg:border-r border-[#404656] flex flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-30">
        <LiveClockHeader />

        <div className="px-5 py-3.5 border-b border-[#404656]">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200 hover:text-[#ff6b35] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="hidden lg:flex px-5 py-4 flex-1 flex-col gap-2 overflow-y-auto">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            Cities
          </span>
          <ul className="space-y-1">
            {destinations.map((d) => {
              const dot =
                d.scoreDay5 >= CROWD_BENCHMARK
                  ? "bg-red-500"
                  : d.scoreDay5 >= 50
                  ? "bg-amber-400"
                  : "bg-emerald-500";
              return (
                <li key={d.id}>
                  <Link
                    href={`/destinations/${d.id}`}
                    className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-slate-400 hover:bg-[#333946] hover:text-slate-100 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", dot)} />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="text-xs font-bold tabular-nums">
                      {Math.round(d.scoreDay5)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <ProfileSidebarLink
          active
          user={{ name: displayName, email: displayEmail, image: avatarImage }}
        />
      </aside>

      {/* Main Profile Canvas */}
      <main className="flex-1 lg:ml-[320px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 cp-content-enter">
        <div className="mx-auto w-full max-w-4xl space-y-6">
          {/* Traveler Identity Header Card */}
          <section className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4 min-w-0">
              <UserAvatar
                src={avatarImage}
                name={displayName}
                className="h-16 w-16 border border-[#ff6b35]/40"
                fallbackClassName="h-16 w-16 border border-[#ff6b35]/40 bg-[#ff6b35]/20 text-xl text-[#ff8c61]"
              />
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold text-white truncate">
                  {displayName}
                </h1>
                <p className="text-sm text-slate-400 mt-0.5 truncate">
                  {displayEmail} • {homeCity}, India
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="flex items-center gap-5 rounded-lg border border-[#404656] bg-[#242832] px-5 py-3">
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tracked
                  </span>
                  <span className="text-lg font-bold text-slate-100 tabular-nums">
                    {destinations.length} Cities
                  </span>
                </div>
                <div className="h-9 w-px bg-[#404656]" />
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Home Base
                  </span>
                  <span className="text-lg font-bold text-slate-100">
                    {homeCity}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Account Details */}
          <section className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-bold text-slate-100">
                Account Details
              </h2>
              <SignOutButton />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-lg border border-[#404656] bg-[#242832] px-4 py-3.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Name
                </span>
                <span className="mt-1 block text-sm font-semibold text-slate-100 truncate">
                  {displayName}
                </span>
              </div>
              <GenderField initialGender={gender} />
              <div className="rounded-lg border border-[#404656] bg-[#242832] px-4 py-3.5 min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Email
                </span>
                <span className="mt-1 block text-sm font-semibold text-slate-100 truncate">
                  {displayEmail}
                </span>
              </div>
            </div>
          </section>

          {/* Alert Notifications */}
          <ProfileNotifications />
        </div>
      </main>
    </div>
  );
}
