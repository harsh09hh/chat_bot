import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Monitor, Moon, Settings2, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "../lib/theme";
import { cn } from "../lib/utils";

/** Mirrors t3.chat's settings popover: a three-way theme control. */
const THEME_OPTIONS: { value: ThemePreference; icon: typeof Sun; label: string }[] = [
  { value: "light", icon: Sun, label: "Switch to light theme" },
  { value: "system", icon: Monitor, label: "Use system theme" },
  { value: "dark", icon: Moon, label: "Switch to dark theme" },
];

export default function SettingsMenu() {
  const { preference, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // clientWidth, not innerWidth: fixed positioning excludes the scrollbar.
    const viewportWidth = document.documentElement.clientWidth;
    setPosition({ top: rect.bottom + 8, right: Math.max(8, viewportWidth - rect.right) });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "rounded-md p-1.5 transition-colors hover:bg-muted/40 hover:text-foreground",
          open ? "bg-muted/40 text-foreground" : "text-muted-foreground",
        )}
      >
        <Settings2 className="size-4" aria-hidden="true" />
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Settings"
            style={{ top: position.top, right: position.right }}
            className="fixed z-50 w-48 rounded-xl border border-chat-border bg-popover/90 p-2 text-popover-foreground shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
              <span className="text-sm font-medium">Theme</span>
              <div className="flex items-center gap-0.5 rounded-full border border-chat-border p-0.5">
                {THEME_OPTIONS.map(({ value, icon: Icon, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={preference === value}
                    onClick={() => setPreference(value)}
                    className={cn(
                      "rounded-full p-1.5 transition-colors",
                      preference === value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
