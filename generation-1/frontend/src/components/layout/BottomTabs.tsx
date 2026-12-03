'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Activity, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/patient', icon: Home, label: 'Home' },
  { href: '/patient/health', icon: Activity, label: 'Health' },
  { href: '/patient/settings', icon: Settings, label: 'Settings' },
];

export function BottomTabs({ hidden = false }: { hidden?: boolean }) {
  const pathname = usePathname();

  if (hidden) return null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-background/80 backdrop-blur-xl border-t border-border/30 safe-area-bottom">
      <div className="flex items-center justify-around max-w-md mx-auto h-14">
        {tabs.map(tab => {
          const isActive = tab.href === '/patient'
            ? pathname === '/patient'
            : pathname?.startsWith(tab.href);

          return (
            <Link key={tab.href} href={tab.href}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 flex-1 py-1.5 transition-colors',
                isActive ? 'text-primary' : 'text-muted-foreground/50'
              )}>
              <tab.icon className={cn('w-5 h-5', isActive && 'stroke-[2.5]')} />
              <span className={cn('text-[10px] font-medium', isActive ? 'opacity-100' : 'opacity-50')}>
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
