import Panzoom from '@panzoom/panzoom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { normalizeSvg } from '@/lib/svg';

interface SvgViewerProps {
  content: string;
}

/**
 * Pre-process SVG for the full-page viewer.
 * Uses shared normalization then adds viewer-specific overrides.
 */
function prepareSvgContent(raw: string): string {
  // Use shared normalization (viewBox, preserveAspectRatio, strip sizing)
  const normalized = normalizeSvg(raw);
  const parser = new DOMParser();
  const doc = parser.parseFromString(normalized, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) return normalized;

  // Viewer-specific: fill container in both dimensions
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('height', '100%');
  svg.style.display = 'block';

  return new XMLSerializer().serializeToString(doc);
}

export function SvgViewer({ content }: SvgViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const panzoomRef = useRef<ReturnType<typeof Panzoom> | null>(null);
  const wheelCleanupRef = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);

  const html = useMemo(() => prepareSvgContent(content), [content]);

  const initPanzoom = useCallback(() => {
    // Clean up previous instance
    wheelCleanupRef.current?.();
    wheelCleanupRef.current = null;
    if (panzoomRef.current) {
      panzoomRef.current.destroy();
      panzoomRef.current = null;
    }
    if (!innerRef.current || !containerRef.current) return;

    const container = containerRef.current;
    const inner = innerRef.current;
    const cw = container.clientWidth;
    const ch = container.clientHeight;

    if (cw === 0 || ch === 0) return;

    // Inner div fills the container; the SVG inside zoom-to-fits via
    // viewBox + preserveAspectRatio. Panzoom then handles user zoom/pan
    // starting from this natural fit.
    inner.style.width = `${String(cw)}px`;
    inner.style.height = `${String(ch)}px`;

    const pz = Panzoom(inner, {
      maxScale: 20,
      minScale: 0.1,
      startScale: 1,
    });
    panzoomRef.current = pz;

    const wheelHandler = (e: WheelEvent) => {
      pz.zoomWithWheel(e);
    };
    container.addEventListener('wheel', wheelHandler, { passive: false });
    wheelCleanupRef.current = () => {
      container.removeEventListener('wheel', wheelHandler);
    };

    setReady(true);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      initPanzoom();
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      wheelCleanupRef.current?.();
      panzoomRef.current?.destroy();
    };
  }, [html, initPanzoom]);

  return (
    <div className="relative bg-white rounded-lg border border-border overflow-hidden">
      <div
        ref={containerRef}
        className="overflow-hidden cursor-grab active:cursor-grabbing w-full h-[calc(100vh-8rem)]"
      >
        <div
          ref={innerRef}
          className={ready ? '' : 'invisible'}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
}
