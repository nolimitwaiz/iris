import React, { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface AuroraBackgroundProps extends React.HTMLProps<HTMLDivElement> {
  children: ReactNode;
  showRadialGradient?: boolean;
}

export const AuroraBackground = ({
  className,
  children,
  showRadialGradient = true,
  ...props
}: AuroraBackgroundProps) => {
  return (
    <main
      className={cn(
        "relative flex flex-col min-h-screen bg-zinc-50 dark:bg-zinc-900 overflow-hidden text-zinc-950 dark:text-zinc-50 transition-bg",
        className
      )}
      {...props}
    >
      <div className="absolute inset-0 overflow-hidden">
        <div
          className={cn(
            "fixed inset-0 opacity-50 dark:opacity-30 will-change-transform pointer-events-none",
            "bg-[conic-gradient(from_90deg_at_50%_50%,#FFF_0%,#F5EDE4_50%,#FFF_100%)] dark:bg-[conic-gradient(from_90deg_at_50%_50%,#202020_0%,#1a1a1a_50%,#202020_100%)]",
            showRadialGradient &&
              "[mask-image:radial-gradient(ellipse_at_100%_0%,black_10%,var(--transparent)_70%)]"
          )}
        >
          {/* Animated colorful blobs */}
          <div className="absolute top-[20%] left-[20%] w-[30vw] h-[30vw] min-w-[300px] min-h-[300px] rounded-full bg-primary/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob" />
          <div className="absolute top-[20%] right-[20%] w-[40vw] h-[40vw] min-w-[400px] min-h-[400px] rounded-full bg-[#5B8A6F]/20 mix-blend-multiply filter blur-[100px] opacity-70 animate-blob animation-delay-2000" />
          <div className="absolute -bottom-[10%] left-[40%] w-[50vw] h-[50vw] min-w-[500px] min-h-[500px] rounded-full bg-[#D4A76A]/20 mix-blend-multiply filter blur-[140px] opacity-70 animate-blob animation-delay-4000" />
        </div>
      </div>
      
      {/* Container for content */}
      <div className="relative z-10 flex flex-col min-h-screen">
        {children}
      </div>
    </main>
  );
};
