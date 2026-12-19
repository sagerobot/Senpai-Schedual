import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

const GAP = 8;
const EDGE_PAD = 8;

export interface TooltipRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface TooltipSize {
  width: number;
  height: number;
}

export interface TooltipViewport {
  width: number;
  height: number;
}

/**
 * Pure viewport-aware placement: prefer above the trigger, flip below when
 * there isn't room above (or when below clearly has more space), and clamp
 * horizontally and vertically inside the viewport with a small edge margin.
 */
export function computeTooltipPosition(
  triggerRect: TooltipRect,
  tipSize: TooltipSize,
  viewport: TooltipViewport,
  align: 'start' | 'center' | 'end' = 'center',
): { top: number; left: number } {
  const spaceAbove = triggerRect.top - EDGE_PAD;
  const spaceBelow = viewport.height - triggerRect.bottom - EDGE_PAD;
  const aboveTop = triggerRect.top - tipSize.height - GAP;
  const belowTop = triggerRect.bottom + GAP;

  let top = aboveTop;
  if (aboveTop < EDGE_PAD && (belowTop + tipSize.height <= viewport.height - EDGE_PAD || spaceBelow > spaceAbove)) {
    top = belowTop;
  }
  const maxTop = Math.max(EDGE_PAD, viewport.height - tipSize.height - EDGE_PAD);
  top = Math.min(Math.max(top, EDGE_PAD), maxTop);

  let left: number;
  if (align === 'start') {
    left = triggerRect.left;
  } else if (align === 'end') {
    left = triggerRect.right - tipSize.width;
  } else {
    left = triggerRect.left + (triggerRect.width - tipSize.width) / 2;
  }
  const maxLeft = Math.max(EDGE_PAD, viewport.width - tipSize.width - EDGE_PAD);
  left = Math.min(Math.max(left, EDGE_PAD), maxLeft);

  return { top: Math.round(top), left: Math.round(left) };
}

/**
 * The Tooltip primitive (docs/design-language.md §9). The native title
 * attribute is banned — OS-rendered, delayed, invisible on touch. This one
 * appears on hover AND keyboard focus, portals into `document.body` so
 * `overflow-hidden` cards and dialogs can never clip it, and keeps the wrapped
 * content linked via aria-describedby while open.
 */
export function Tooltip({
  label,
  children,
  align = 'center',
  className,
}: {
  label: string;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    const triggerRect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    setPos(
      computeTooltipPosition(
        triggerRect,
        { width: tipRect.width, height: tipRect.height },
        { width: window.innerWidth, height: window.innerHeight },
        align,
      ),
    );
  }, [align]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    reposition();
  }, [open, label, reposition]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      reposition();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open, reposition]);

  const handleBlur = (e: FocusEvent<HTMLSpanElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setOpen(false);
    }
  };

  return (
    <span
      ref={triggerRef}
      className={cn('inline-flex', className)}
      aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={handleBlur}
    >
      {children}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            ref={tipRef}
            id={id}
            role="tooltip"
            style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0 }}
            className={cn(
              'pointer-events-none fixed z-[70] w-max max-w-64 rounded-field border border-edge-strong',
              'bg-surface-3 px-2.5 py-1.5 text-caption text-fg-secondary shadow-e2',
              'transition-opacity duration-150',
              pos ? 'opacity-100' : 'opacity-0',
            )}
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
