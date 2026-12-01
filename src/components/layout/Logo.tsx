export function Logo({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-baseline font-black tracking-tight wide ${className}`} aria-label="CUT//TRACK">
      <span aria-hidden>CUT</span>
      <span aria-hidden className="mx-[0.06em] italic">
        <span className="text-lime">/</span>
        <span className="text-cyan">/</span>
      </span>
      {!compact && <span aria-hidden>TRACK</span>}
    </span>
  );
}
