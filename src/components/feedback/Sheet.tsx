import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * Bottom sheet on phones, side panel on large screens. Built on <dialog> so focus
 * is trapped and Escape closes it.
 */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    } else if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="sheet-title"
      className={`m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl border border-line bg-surface p-0 text-ink backdrop:bg-black/60 backdrop:backdrop-blur-[2px] open:flex open:animate-rise open:flex-col lg:m-auto lg:max-h-[86vh] lg:rounded-3xl ${wide ? 'lg:max-w-2xl' : 'lg:max-w-lg'}`}
    >
      {open && (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
            <div aria-hidden className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line lg:hidden" />
            <h2 id="sheet-title" className="pt-1 text-lg font-bold">
              {title}
            </h2>
            <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-ink">
              <X size={20} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && <div className="border-t border-line-soft bg-surface px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{footer}</div>}
        </>
      )}
    </dialog>
  );
}
