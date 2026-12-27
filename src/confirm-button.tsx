import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** A button for what cannot be undone, which has to be pressed twice. */
export function ConfirmButton({
  onConfirm,
  confirm,
  disabled,
  label,
  children,
}: {
  onConfirm: () => void;
  /** What it says once it was pressed. */
  confirm: string;
  disabled?: boolean;
  /** What it does, for screen readers. */
  label?: string;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <Button
      size="sm"
      variant="tile"
      tone={asking ? "destructive" : undefined}
      disabled={disabled}
      aria-label={label && (asking ? confirm + " " + label : label)}
      onBlur={() => setAsking(false)}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
    >
      {asking ? confirm : children}
    </Button>
  );
}
