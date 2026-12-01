import { Link } from 'react-router-dom';
import { ChevronRight, PencilLine } from 'lucide-react';
import { PageHeader } from '@/components/cards/Card';
import { MORE_LINKS } from '@/components/layout/AppShell';
import { Logo } from '@/components/layout/Logo';
import { useToday } from '@/hooks/useToday';

export function MorePage() {
  const today = useToday();
  return (
    <div>
      <PageHeader title="More" />
      <ul className="grid gap-2 sm:grid-cols-2">
        <li>
          <Link to={`/log/${today}`} className="card flex min-h-16 items-center gap-4 p-4 hover:border-line">
            <span className="flex size-11 items-center justify-center rounded-xl bg-raised text-lime"><PencilLine size={20} /></span>
            <span className="flex-1">
              <span className="block font-semibold">Full daily log</span>
              <span className="block text-sm text-muted">Every metric for any date: body, nutrition, activity, recovery, lifestyle</span>
            </span>
            <ChevronRight size={18} className="text-faint" />
          </Link>
        </li>
        {MORE_LINKS.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="card flex min-h-16 items-center gap-4 p-4 hover:border-line">
              <span className="flex size-11 items-center justify-center rounded-xl bg-raised text-cyan"><l.icon size={20} /></span>
              <span className="flex-1">
                <span className="block font-semibold">{l.label}</span>
                <span className="block text-sm text-muted">{l.desc}</span>
              </span>
              <ChevronRight size={18} className="text-faint" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-10 text-center text-sm text-faint">
        <Logo className="text-lg text-muted" />
        <p className="mt-1">Track smarter. Train stronger. Get leaner.</p>
        <p className="mt-1">Private and offline. Your data never leaves this device.</p>
      </div>
    </div>
  );
}
