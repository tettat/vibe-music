import { X, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

export function IconButton({
  icon: Icon,
  label,
  className = "",
  mobileLabel,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  label: string;
  mobileLabel?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon size={18} strokeWidth={1.8} />
      {mobileLabel && (
        <span className="mobile-button-label">{mobileLabel}</span>
      )}
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  closeDisabled = false,
  presentation = "sheet",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  closeDisabled?: boolean;
  presentation?: "sheet" | "alert";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal modal-${presentation} ${wide ? "wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            if (!closeDisabled) onClose();
        }
      }}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <IconButton
          icon={X}
          label="关闭"
          disabled={closeDisabled}
          onClick={onClose}
        />
      </header>
      {children}
    </dialog>
  );
}
export function timeLabel(seconds: number, precise = false) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(safe % 60)
    .toString()
    .padStart(2, "0")}${precise ? `.${Math.floor((safe % 1) * 10)}` : ""}`;
}
export const trackColors = [
  "#178078",
  "#c95743",
  "#7266a5",
  "#ac7b22",
  "#3476a4",
  "#b9517d",
];
export const nativeTrackColors = [
  "#7a8ec9",
  "#cd866f",
  "#4fa67b",
  "#b28b46",
  "#9272a3",
  "#418b96",
];

export function NumberField({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel: string;
}) {
  const [text, setText] = useState(String(value)),
    focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  return (
    <input
      type="number"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        setText(e.target.value);
        const next = Number(e.target.value);
        if (e.target.value && next >= min && next <= max) onChange(next);
      }}
      onBlur={() => {
        focused.current = false;
        const parsed = text.trim() === "" ? value : Number(text);
        const next = Number(
          Math.max(
            min,
            Math.min(max, Number.isFinite(parsed) ? parsed : value),
          ).toFixed(step < 1 ? 3 : 0),
        );
        setText(String(next));
        if (next !== value) onChange(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
