import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Asks for a character's name, as some files do not have it. */
export function NameForm({
  label,
  save,
  className,
  children,
}: {
  label: string;
  save: (name: string) => void;
  className?: string;
  /** Shown before the input, such as names to pick from. */
  children?: ReactNode;
}) {
  const id = useId();
  const [name, setName] = useState("");
  return (
    <form
      className={className ? "name-form " + className : "name-form"}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) save(name.trim());
      }}
    >
      <label htmlFor={id}>{label}</label>
      {children}
      <Input
        id={id}
        value={name}
        maxLength={12}
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      <Button size="sm" type="submit" disabled={!name.trim()}>
        Save
      </Button>
    </form>
  );
}
