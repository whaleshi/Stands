import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import "./select.css";

type Option<T> = { value: T; label: string };
type Props<T extends string | number> = {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  menuWidth?: number;
};

export default function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  menuWidth = 128,
}: Props<T>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const selected = options.findIndex((option) => option.value === value);
  const choose = (index: number) => {
    onChange(options[index].value);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const expand = (index = selected) => {
    setActive(Math.max(0, index));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(menuWidth, rect.width), innerWidth - 16);
      const height = Math.min(
        innerHeight - 16,
        options.length *
          (matchMedia("(max-width:760px), (pointer:coarse)").matches
            ? 44
            : 36) +
          10,
      );
      const below = innerHeight - rect.bottom;
      const top =
        below < height + 8 && rect.top > below
          ? rect.top - height - 6
          : rect.bottom + 6;
      setPosition({
        left: Math.max(8, Math.min(rect.right - width, innerWidth - width - 8)),
        top: Math.max(8, Math.min(top, innerHeight - height - 8)),
        width,
      });
    };
    const outside = (e: PointerEvent) => {
      if (
        !trigger.current?.contains(e.target as Node) &&
        !menu.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const scroll = () => {
      const el = trigger.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const header =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--header-height",
          ),
        ) || 0;
      if (rect.bottom <= header || rect.top >= innerHeight) {
        setOpen(false);
        return;
      }
      for (
        let parent = el.parentElement;
        parent && parent !== document.body;
        parent = parent.parentElement
      ) {
        if (/auto|scroll|hidden/.test(getComputedStyle(parent).overflowY)) {
          const bounds = parent.getBoundingClientRect();
          if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) {
            setOpen(false);
            return;
          }
        }
      }
      place();
    };
    place();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open, options.length, menuWidth]);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={`select-trigger ${open ? "is-open" : ""}`}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : expand())}
        onBlur={(e) => {
          if (!menu.current?.contains(e.relatedTarget as Node)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const direction = e.key === "ArrowDown" ? 1 : -1;
            if (open)
              setActive(
                (i) => (i + direction + options.length) % options.length,
              );
            else expand();
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (open) choose(active);
            else expand();
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "Tab") setOpen(false);
          else if (open && (e.key === "Home" || e.key === "End")) {
            e.preventDefault();
            setActive(e.key === "Home" ? 0 : options.length - 1);
          } else if (/^\d$/.test(e.key)) {
            const index = options.findIndex((option) =>
              option.label.startsWith(e.key),
            );
            if (index >= 0) {
              e.preventDefault();
              if (open) setActive(index);
              else expand(index);
            }
          }
        }}
      >
        <span>{options[selected]?.label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        position &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="listbox"
            aria-label={label}
            className="select-menu"
            style={position}
            onPointerDown={(e) => e.preventDefault()}
          >
            {options.map((option, index) => (
              <button
                type="button"
                role="option"
                tabIndex={-1}
                id={`${id}-${index}`}
                key={option.value}
                aria-selected={value === option.value}
                data-active={index === active}
                className="select-option"
                onPointerMove={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {value === option.value ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <span className="select-check-space" />
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
