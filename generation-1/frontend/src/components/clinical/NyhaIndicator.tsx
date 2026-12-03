import { cn } from '@/lib/utils';

interface Props {
  nyhaClass: number | null;
}

const NYHA_INFO: Record<number, { label: string; color: string; bg: string; description: string }> = {
  1: { label: 'NYHA I', color: 'text-[#5B8A6F]', bg: 'bg-[#5B8A6F]/10', description: 'No symptoms with ordinary activity' },
  2: { label: 'NYHA II', color: 'text-[#D4A76A]', bg: 'bg-[#D4A76A]/10', description: 'Mild symptoms with ordinary activity' },
  3: { label: 'NYHA III', color: 'text-[#E8783A]', bg: 'bg-[#E8783A]/10', description: 'Symptoms with minimal activity' },
  4: { label: 'NYHA IV', color: 'text-[#D4776B]', bg: 'bg-[#D4776B]/10', description: 'Symptoms at rest' },
};

export function NyhaIndicator({ nyhaClass }: Props) {
  const info = NYHA_INFO[nyhaClass || 0];
  if (!info) {
    return (
      <div className="text-sm text-muted-foreground">NYHA class unknown</div>
    );
  }

  return (
    <div className={cn('rounded-xl p-3', info.bg)}>
      <div className={cn('text-lg font-bold', info.color)}>{info.label}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{info.description}</div>
    </div>
  );
}
