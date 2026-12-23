import { SidebarSkeleton, SkeletonBlock } from "@/components/Skeletons";

export default function HomeLoading() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#1e222a]">
      <SidebarSkeleton />
      <main className="relative flex-1 h-[56vh] min-h-[420px] lg:h-screen lg:ml-[320px] bg-[#1e222a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <SkeletonBlock className="h-12 w-12 rounded-full" />
          <SkeletonBlock className="h-3.5 w-32" />
        </div>
      </main>
    </div>
  );
}
