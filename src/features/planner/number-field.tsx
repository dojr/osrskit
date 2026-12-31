import { useState } from "react";
import { Input } from "@/components/ui/input";

/** A number that is only taken once it is typed in full. Empty is no answer. */
export function NumberField({
  id,
  label,
  value,
  placeholder,
  min,
  max = Infinity,
  whole,
  onChange,
}: {
  id?: string;
  /** For screen readers, when nothing else names it. */
  label?: string;
  value?: number;
  placeholder?: string;
  min: number;
  max?: number;
  whole?: boolean;
  onChange: (value?: number) => void;
}) {
  const [typed, setTyped] = useState<string>();
  function commit() {
    if (typed === undefined) return;
    setTyped(undefined);
    const next = typed.trim() ? Number(typed.replace(",", ".")) : undefined;
    if (next === value) return;
    // Anything that is not an answer goes back to what it was.
    if (
      next !== undefined &&
      !(Number.isFinite(next) && next >= min && next <= max)
    )
      return;
    onChange(next !== undefined && whole ? Math.round(next) : next);
  }
  return (
    <Input
      id={id}
      aria-label={label}
      className="planner-number"
      inputMode={whole ? "numeric" : "decimal"}
      autoComplete="off"
      maxLength={7}
      placeholder={placeholder}
      value={typed ?? value ?? ""}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
    />
  );
}
