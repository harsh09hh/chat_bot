import * as Popover from "@radix-ui/react-popover";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * A small anchored dropdown built on Radix Popover: closes on outside click and
 * Escape, and does not pull focus back to the trigger on close, so an item can hand
 * focus to an inline editor.
 */
export function Menu({
  open,
  onOpenChange,
  trigger,
  children,
  align = "start",
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          side="bottom"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "z-50 min-w-48 rounded-xl border border-chat-border bg-popover p-1 text-popover-foreground shadow-2xl",
            "animate-in fade-in-0 zoom-in-95 duration-100",
            className,
          )}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function MenuItem({
  icon,
  children,
  destructive,
  trailing,
  className,
  ...props
}: ComponentProps<"button"> & { icon?: ReactNode; destructive?: boolean; trailing?: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
        "hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        destructive ? "text-destructive dark:text-pink-400" : "text-foreground",
        className,
      )}
      {...props}
    >
      {icon && <span className="flex size-4 shrink-0 items-center justify-center [&>svg]:size-4">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-chat-border" role="separator" />;
}

/**
 * A text field that edits in place: Enter or blur saves, Escape cancels.
 * Saving with an empty or unchanged value counts as a cancel.
 */
export function InlineEdit({
  initial,
  onSave,
  onCancel,
  placeholder,
  maxLength,
  className,
}: {
  initial: string;
  onSave: (value: string) => void;
  onCancel: () => void;
  placeholder?: string;
  maxLength?: number;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const next = value.trim();
    if (save && next && next !== initial) onSave(next);
    else onCancel();
  };

  return (
    <input
      ref={ref}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      className={cn(
        "w-full min-w-0 rounded-md border border-chat-border bg-background/60 px-2 py-1.5 text-sm text-foreground outline-none focus:border-ring",
        className,
      )}
    />
  );
}
