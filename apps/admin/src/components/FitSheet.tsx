'use client';

import { useEffect, useRef, useState } from 'react';

interface FitSheetProps {
  /** Width in px the sheet is laid out at before being scaled down to fit. */
  designWidth: number;
  children: React.ReactNode;
  className?: string;
  id?: string;
  style?: React.CSSProperties;
}

/**
 * Lays a fixed-width document sheet out at `designWidth` and scales it down
 * (never up) to the width of its container, so the whole sheet is visible
 * without horizontal scrolling. The frame is marked `data-print-root`, and the
 * global print rules drop the transform so the printed sheet uses the page.
 */
export default function FitSheet({ designWidth, children, className = '', id, style }: FitSheetProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const next = Math.min(1, frame.clientWidth / designWidth);
      setScale(next);
      setHeight(content.offsetHeight * next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, [designWidth]);

  return (
    <div
      ref={frameRef}
      data-print-root
      data-fit-frame
      className="w-full overflow-hidden"
      style={height !== undefined ? { height } : undefined}
    >
      <div
        ref={contentRef}
        id={id}
        data-fit-content
        className={`print-sheet ${className}`}
        style={{
          ...style,
          width: designWidth,
          margin: scale < 1 ? 0 : '0 auto',
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </div>
  );
}
