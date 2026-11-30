'use client';

import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';

function measureTitleWidth(titleRow: HTMLElement, titleBlock: HTMLElement) {
  const probe = titleRow.cloneNode(true) as HTMLElement;
  probe.removeAttribute('id');
  probe.querySelectorAll('[id]').forEach((element) => {
    element.removeAttribute('id');
  });
  probe.setAttribute('aria-hidden', 'true');
  probe.setAttribute('inert', '');
  Object.assign(probe.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: 'max-content',
    minWidth: 'max-content',
    maxWidth: 'none',
    flexWrap: 'nowrap',
    whiteSpace: 'nowrap',
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  titleBlock.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

export function RecipeDetailHeadingLayout({ children }: { children: ReactNode }) {
  const headingRef = useRef<HTMLDivElement>(null);
  const [actionsStacked, setActionsStacked] = useState(false);

  useLayoutEffect(() => {
    const heading = headingRef.current;
    const titleRow = heading?.querySelector<HTMLElement>('.recipe-detail-title-row');
    const titleBlock = titleRow?.closest<HTMLElement>('.recipe-detail-title');
    const actions = heading?.querySelector<HTMLElement>('.recipe-detail-heading-actions');
    if (!heading || !titleRow || !titleBlock || !actions) {
      return;
    }

    const desktopViewport = window.matchMedia('(min-width: 761px)');
    let pendingFrame: number | null = null;
    let disposed = false;

    const updateLayout = () => {
      pendingFrame = null;
      if (disposed) return;

      const titleWidth = measureTitleWidth(titleRow, titleBlock);
      const actionsWidth = actions.getBoundingClientRect().width;
      const availableWidth = heading.clientWidth;
      const columnGap = Number.parseFloat(getComputedStyle(heading).columnGap) || 0;
      const shouldStack =
        !desktopViewport.matches || titleWidth + actionsWidth + columnGap > availableWidth;
      setActionsStacked((current) => (current === shouldStack ? current : shouldStack));
    };

    const scheduleLayout = () => {
      if (disposed || pendingFrame !== null) return;
      pendingFrame = window.requestAnimationFrame(updateLayout);
    };

    const resizeObserver = new ResizeObserver(scheduleLayout);
    resizeObserver.observe(heading);
    resizeObserver.observe(titleRow);
    resizeObserver.observe(actions);

    const mutationObserver = new MutationObserver(scheduleLayout);
    mutationObserver.observe(titleRow, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    mutationObserver.observe(actions, {
      attributes: true,
      attributeFilter: ['class'],
      characterData: true,
      childList: true,
      subtree: true,
    });

    desktopViewport.addEventListener('change', scheduleLayout);
    window.addEventListener('resize', scheduleLayout);
    void document.fonts.ready.then(scheduleLayout);
    updateLayout();

    return () => {
      disposed = true;
      if (pendingFrame !== null) {
        window.cancelAnimationFrame(pendingFrame);
      }
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      desktopViewport.removeEventListener('change', scheduleLayout);
      window.removeEventListener('resize', scheduleLayout);
    };
  }, []);

  return (
    <div
      className="recipe-page-heading recipe-detail-heading"
      data-actions-stacked={actionsStacked}
      ref={headingRef}
    >
      {children}
    </div>
  );
}
