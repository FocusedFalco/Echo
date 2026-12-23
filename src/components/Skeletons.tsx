import { cn } from "@/lib/utils";

/** Single reusable pulse block tuned to Echo's dark matte slate palette */
export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-[#333946]/80", className)}
    />
  );
}

/** Fixed 320px sidebar skeleton matching LiveClockHeader + list + profile card */
export function SidebarSkeleton({ showBack = false }: { showBack?: boolean }) {
  return (
    <aside className="w-full lg:w-[320px] shrink-0 bg-[#2a2f3a] border-b lg:border-b-0 lg:border-r border-[#404656] flex flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-30">
      <div className="px-5 py-5 border-b border-[#404656] space-y-2">
        <SkeletonBlock className="h-7 w-28" />
        <SkeletonBlock className="h-3.5 w-36" />
      </div>

      {showBack ? (
        <div className="px-5 py-3.5 border-b border-[#404656]">
          <SkeletonBlock className="h-5 w-16" />
        </div>
      ) : (
        <div className="px-5 py-3.5 border-b border-[#404656] space-y-2.5">
          <SkeletonBlock className="h-9 w-full rounded-lg" />
          <div className="flex gap-1.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-12 flex-1 rounded-lg" />
            ))}
          </div>
        </div>
      )}

      <div className="hidden lg:flex px-5 py-4 flex-1 flex-col gap-2.5">
        <SkeletonBlock className="h-3 w-20" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between px-3 py-2"
          >
            <div className="flex items-center gap-2.5">
              <SkeletonBlock className="h-2.5 w-2.5 rounded-full" />
              <SkeletonBlock className="h-4 w-24" />
            </div>
            <SkeletonBlock className="h-3.5 w-6" />
          </div>
        ))}
      </div>

      <div className="px-4 py-2.5 border-t border-[#404656] mt-auto">
        <div className="flex items-center gap-3 rounded-xl px-3 py-2.5 bg-[#333946] border border-[#404656]">
          <SkeletonBlock className="h-9 w-9 rounded-full shrink-0" />
          <div className="space-y-1.5 flex-1">
            <SkeletonBlock className="h-3.5 w-24" />
            <SkeletonBlock className="h-3 w-20" />
          </div>
        </div>
      </div>
    </aside>
  );
}
