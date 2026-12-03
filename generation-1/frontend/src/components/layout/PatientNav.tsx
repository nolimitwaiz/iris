'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, ClipboardCheck, MoreHorizontal, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/patient', icon: Home, label: 'Home' },
  { href: '/patient/checkin', icon: ClipboardCheck, label: 'Check-in' },
  { href: '/patient/history', icon: MoreHorizontal, label: 'More' },
];

export function PatientNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Top-right menu button */}
      <button
        onClick={() => setOpen(!open)}
        className="fixed top-4 right-4 z-50 w-10 h-10 rounded-full bg-white/60 dark:bg-black/40 backdrop-blur-xl border border-white/40 dark:border-white/15 shadow-md flex items-center justify-center hover:bg-white/80 dark:hover:bg-black/60 transition-all"
      >
        {open ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
      </button>

      {/* Dropdown menu */}
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed top-16 right-4 z-50 w-48 rounded-2xl bg-white/80 dark:bg-black/60 backdrop-blur-2xl border border-white/40 dark:border-white/15 shadow-xl p-2 animate-in fade-in slide-in-from-top-2 duration-200">
            {tabs.map(tab => {
              const active = pathname === tab.href;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors',
                    active
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-muted-foreground hover:bg-white/50 dark:hover:bg-white/10 hover:text-foreground'
                  )}
                >
                  <tab.icon className={cn('w-4 h-4', active && 'text-primary')} />
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
