import React, { useLayoutEffect, useRef } from 'react';

interface FitTextProps {
  children: React.ReactNode;
  className?: string;
  maxPx?: number;
  minPx?: number;
  as?: 'span' | 'div';
  title?: string;
}

/**
 * 单行自动缩放文本组件：
 * 当文字超出容器宽度时，自动等比缩小字号保持在单行显示，避免换行或挤成一团。
 * 通过 requestAnimationFrame 调度避免触发 ResizeObserver loop 警告。
 */
export default function FitText({
  children,
  className = '',
  maxPx = 13,
  minPx = 9,
  as = 'span',
  title,
}: FitTextProps) {
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;
    let lastClientWidth = -1;

    const fit = (force = false) => {
      const cw = el.clientWidth;
      if (cw <= 0) return;
      if (!force && Math.abs(cw - lastClientWidth) < 0.5) return;
      lastClientWidth = cw;

      el.style.fontSize = `${maxPx}px`;
      if (el.scrollWidth <= cw + 0.5) return;

      let low = minPx;
      let high = maxPx;
      let best = minPx;

      for (let i = 0; i < 6; i++) {
        const mid = (low + high) / 2;
        el.style.fontSize = `${mid}px`;
        if (el.scrollWidth <= cw + 0.5) {
          best = mid;
          low = mid;
        } else {
          high = mid;
        }
      }
      el.style.fontSize = `${Math.max(minPx, Math.floor(best * 10) / 10)}px`;
    };

    fit(true);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      const target = el.parentElement || el;
      ro = new ResizeObserver(() => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          fit(false);
        });
      });
      ro.observe(target);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
    };
  }, [children, maxPx, minPx]);

  const Tag = as;
  return (
    <Tag
      ref={ref as any}
      title={title}
      className={`block whitespace-nowrap overflow-hidden text-ellipsis leading-tight ${className}`}
      style={{ fontSize: `${maxPx}px` }}
    >
      {children}
    </Tag>
  );
}
