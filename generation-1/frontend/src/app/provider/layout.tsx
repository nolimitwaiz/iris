'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard, AlertTriangle, Shield, LogOut, Sun, Moon, Monitor
} from 'lucide-react';
import { useTheme, type ThemeChoice } from '@/lib/theme';

const THEME_OPTIONS: Array<{ v: ThemeChoice; icon: typeof Sun; label: string }> = [
  { v: 'system', icon: Monitor, label: 'System' },
  { v: 'light', icon: Sun, label: 'Light' },
  { v: 'dark', icon: Moon, label: 'Dark' },
];

const navItems = [
  { href: '/provider', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/provider/escalations', icon: AlertTriangle, label: 'Escalations' },
  { href: '/provider/sentry', icon: Shield, label: 'Sentry' },
];

export default function ProviderLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { choice, resolved, choose } = useTheme();

  return (
    <div className="flex h-dvh w-full bg-background overflow-hidden">
      {/* Sidebar — hidden on mobile, shown on md+ */}
      <aside className="hidden md:flex flex-col w-56 border-r border-border/50 bg-card/50 backdrop-blur-sm">
        {/* Wordmark. The shield badge that sat here was a stock security glyph with no
            relationship to Iris — it read as a trust seal the product has not earned.
            Shield stays on the Sentry nav item, where it actually means something. */}
        <div className="px-5 pt-6 pb-5">
          <div className="text-sm font-bold tracking-tight">Iris</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Provider</div>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 px-3 space-y-1">
          {navItems.map(item => {
            const active = item.href === '/provider'
              ? pathname === '/provider'
              : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                )}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Appearance. The provider side has no settings page, so the control lives here
            rather than being patient-only. */}
        <div className="px-3 pb-2">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground px-3 mb-1.5">Appearance</div>
          <div className="flex gap-1 px-1">
            {THEME_OPTIONS.map(t => (
              <button
                key={t.v}
                onClick={() => choose(t.v)}
                title={t.v === 'system' ? `System — currently ${resolved}` : t.label}
                aria-label={t.label}
                className={cn('flex-1 h-8 rounded-lg grid place-items-center transition-colors',
                  choice === t.v ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50')}
              >
                <t.icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Sign Out */}
        <div className="px-3 pb-6">
          <button
            onClick={() => { localStorage.clear(); window.location.href = '/'; }}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all w-full"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-background/80 backdrop-blur-xl border-b border-border/50">
        <div className="flex items-center justify-between px-4 h-14">
          <span className="text-sm font-bold">Iris Provider</span>
          <div className="flex items-center gap-1">
            {navItems.map(item => {
              const active = item.href === '/provider'
                ? pathname === '/provider'
                : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'w-9 h-9 rounded-xl flex items-center justify-center transition-all',
                    active ? 'bg-primary/10 text-primary' : 'text-muted-foreground'
                  )}
                >
                  <item.icon className="w-4 h-4" />
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto md:pt-0 pt-14">
        {children}
      </main>
    </div>
  );
}
