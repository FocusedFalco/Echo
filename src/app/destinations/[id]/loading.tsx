import { SidebarSkeleton, SkeletonBlock } from "@/components/Skeletons";

export default function DestinationLoading() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#1e222a]">
      <SidebarSkeleton showBack />

      <main className="flex-1 lg:ml-[320px] px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-8">
        <div className="mx-auto w-full max-w-5xl space-y-5">
          {/* Hero Verdict Skeleton */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2.5">
              <SkeletonBlock className="h-8 w-44" />
              <SkeletonBlock className="h-4 w-64" />
            </div>
            <div className="flex items-center gap-4">
              <SkeletonBlock className="h-[76px] w-[76px] rounded-full" />
              <SkeletonBlock className="h-4 w-4 rounded-full" />
              <SkeletonBlock className="h-[76px] w-[76px] rounded-full" />
            </div>
          </div>

          {/* 7-Day Selector Skeleton */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-3.5 sm:p-4">
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-[72px] rounded-lg" />
              ))}
            </div>
          </div>

          {/* Trajectory Chart Skeleton */}
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-5 w-44" />
                <SkeletonBlock className="h-3.5 w-32" />
              </div>
              <SkeletonBlock className="h-4 w-16" />
            </div>
            <SkeletonBlock className="h-60 sm:h-68 w-full rounded-lg" />
          </div>

          {/* Top 4 Alternatives Skeleton */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
