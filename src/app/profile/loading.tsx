import { SidebarSkeleton, SkeletonBlock } from "@/components/Skeletons";

export default function ProfileLoading() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#1e222a]">
      <SidebarSkeleton showBack />

      <main className="flex-1 lg:ml-[320px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10">
        <div className="mx-auto w-full max-w-4xl space-y-6">
          {/* Identity Card */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <SkeletonBlock className="h-16 w-16 rounded-full shrink-0" />
              <div className="space-y-2">
                <SkeletonBlock className="h-7 w-40" />
                <SkeletonBlock className="h-4 w-56" />
              </div>
            </div>
            <SkeletonBlock className="h-16 w-56 rounded-lg" />
          </div>

          {/* Account Details Card */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-5 w-36" />
              <SkeletonBlock className="h-4 w-16" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <SkeletonBlock className="h-[68px] rounded-lg" />
              <SkeletonBlock className="h-[68px] rounded-lg" />
              <SkeletonBlock className="h-[68px] rounded-lg" />
            </div>
          </div>

          {/* Notifications Card */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 space-y-4">
            <SkeletonBlock className="h-5 w-40" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-2">
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-4 w-48" />
                  <SkeletonBlock className="h-3 w-72" />
                </div>
                <SkeletonBlock className="h-6 w-11 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
