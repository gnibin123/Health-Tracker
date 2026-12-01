import { useEffect, useState, type ReactNode } from 'react';
import { Button, type ButtonProps } from '../forms/Button';

/** Two-step inline confirmation — avoids a modal for routine destructive actions. */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Tap again to confirm', ...rest }: ButtonProps & { onConfirm: () => void; confirmLabel?: ReactNode }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      {...rest}
      variant={armed ? 'danger' : rest.variant}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}
