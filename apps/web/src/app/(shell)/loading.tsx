import { ASkeleton, ASkeletonCard } from "@/components/a";

export default function ShellLoading() {
  return (
    <div
      className="mx-auto w-full max-w-6xl space-y-5 p-5"
      aria-busy="true"
      aria-label="Chargement de la page"
    >
      <div className="space-y-2">
        <ASkeleton className="h-6 w-56" />
        <ASkeleton className="h-3 w-80" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <ASkeletonCard key={index} className="h-24" />
        ))}
      </div>
      <ASkeletonCard className="h-72" />
    </div>
  );
}
