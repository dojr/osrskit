import { useState } from "react";
import { Input } from "@/components/ui/input";

/** A day that is only taken once it is typed in full. Empty is no answer. */
export function DateField({
  id,
  value,
  min,
  onChange,
}: {
  id: string;
  /** Such as "2027-01-24". */
  value?: string;
  min: string;
  onChange: (value?: string) => void;
}) {
  const [typed, setTyped] = useState<string>();
  return (
    <Input
      id={id}
      type="date"
      className="planner-number"
      min={min}
      max="9999-12-31"
      value={typed ?? value ?? ""}
      onChange={({ target }) => {
        // Typing a year goes through years like 0002.
        if (target.value && target.value >= min) {
          setTyped(undefined);
          onChange(target.value);
        } else setTyped(target.value);
      }}
      onBlur={() => {
        // It is also empty while only a part of it is typed.
        if (typed === "") onChange(undefined);
        setTyped(undefined);
      }}
    />
  );
}
