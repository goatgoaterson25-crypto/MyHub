import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "quiet" | "rail";
};

export function Button({ variant = "primary", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-copper-deep text-paper hover:bg-ink",
        variant === "ghost" && "border border-line bg-paper text-ink hover:bg-paper-2",
        variant === "quiet" && "bg-transparent text-ink hover:bg-paper-2",
        variant === "rail" && "border border-rail-line bg-rail-2 text-rail-fg hover:bg-rail",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-xs tracking-wide text-muted uppercase">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "min-h-11 w-full border border-line bg-paper px-3 text-base text-ink outline-none placeholder:text-muted focus:border-copper";

export function CopyBlock({ text, label = "Copy" }: { text: string; label?: string }) {
  const [note, setNote] = useState(label);
  return (
    <div className="min-w-0">
      <pre className="overflow-x-auto bg-rail p-4 font-mono text-xs leading-relaxed text-rail-fg">{text}</pre>
      <Button
        variant="ghost"
        className="mt-2"
        onClick={() => {
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setNote("Copied");
              window.setTimeout(() => setNote(label), 1400);
            })
            .catch(() => setNote("Copy blocked"));
        }}
      >
        {note}
      </Button>
    </div>
  );
}
