'use client';

export default function PatientLayout({ children }: { children: React.ReactNode }) {
  return (
    // h-dvh + overflow-hidden on both wrappers gave every sub-page exactly one viewport
    // and clipped the rest with no scrollbar and no body-level fallback. Only /patient
    // and /patient/chat supplied their own scroller, which masked it — everywhere else
    // content below the fold was unreachable, including Sign Out on Settings.
    <div className="relative w-full h-dvh flex flex-col bg-background overflow-hidden">
      <main className="flex-1 overflow-y-auto overscroll-contain">
        {children}
      </main>
    </div>
  );
}
