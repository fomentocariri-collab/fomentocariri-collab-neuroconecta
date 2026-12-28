import React, { useEffect, useRef, useState } from "react";

interface ChatMenuProps {
  title: string;
  button: React.ReactNode;
  buttonLabel: string;
  buttonClassName: string;
  align: "left" | "right";
  side: "top" | "bottom";
  isDark: boolean;
  children: (close: () => void) => React.ReactNode;
}

/** Menu suspenso do chat. Fecha com Esc, ao clicar fora ou ao sair dele pelo teclado. */
export const ChatMenu: React.FC<ChatMenuProps> = ({
  title, button, buttonLabel, buttonClassName, align, side, isDark, children,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setIsOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={buttonLabel}
        aria-expanded={isOpen}
        title={buttonLabel}
        onClick={() => setIsOpen((open) => !open)}
        className={buttonClassName}
      >
        {button}
      </button>
      {isOpen && (
        <div
          role="group"
          aria-label={title}
          className={`absolute z-30 w-72 max-w-[calc(100vw-1.5rem)] max-h-[70dvh] overflow-y-auto rounded-2xl border p-1.5 shadow-xl ${
            align === "left" ? "left-0" : "right-0"
          } ${side === "top" ? "bottom-full mb-2" : "top-full mt-2"} ${
            isDark ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"
          }`}
        >
          <p className={`px-3 pt-1.5 pb-1 text-xs font-semibold ${isDark ? "text-slate-400" : "text-slate-600"}`}>{title}</p>
          {children(close)}
        </div>
      )}
    </div>
  );
};

interface ChatMenuItemProps {
  isDark: boolean;
  checked?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}

export const ChatMenuItem: React.FC<ChatMenuItemProps> = ({ isDark, checked, disabled, onSelect, children }) => (
  <button
    type="button"
    aria-pressed={checked}
    disabled={disabled}
    onClick={onSelect}
    className={`w-full min-h-11 px-3 py-2 rounded-xl text-left text-sm flex items-center gap-2.5 transition disabled:opacity-50 ${
      isDark ? "text-slate-100 hover:bg-slate-700" : "text-slate-800 hover:bg-slate-100"
    } ${checked ? "font-semibold" : ""}`}
  >
    {children}
  </button>
);
