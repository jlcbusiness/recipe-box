'use client';

import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState } from 'react';

type StickyHeaderPosition = {
  left: number;
  width: number;
  scrollLeft: number;
  height: number;
};

export function RecipeListScroll({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickyHeaderRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [hasOverflow, setHasOverflow] = useState(false);
  const [stickyHeaderPosition, setStickyHeaderPosition] = useState<StickyHeaderPosition | null>(
    null,
  );

  useEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    const updateOverflow = () => {
      setHasOverflow(scrollElement.scrollWidth > scrollElement.clientWidth + 1);
    };

    updateOverflow();

    const resizeObserver = new ResizeObserver(updateOverflow);
    resizeObserver.observe(scrollElement);
    const table = scrollElement.querySelector('table');
    if (table) resizeObserver.observe(table);

    const mutationObserver = new MutationObserver(updateOverflow);
    mutationObserver.observe(scrollElement, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    const preferencesContent = scrollElement.closest('.explorer-list-preferences-content');
    if (preferencesContent) {
      mutationObserver.observe(preferencesContent, {
        attributeFilter: ['style'],
        attributes: true,
      });
    }

    window.addEventListener('resize', updateOverflow);
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', updateOverflow);
    };
  }, []);

  useEffect(() => {
    const scrollElement = scrollRef.current;
    const table = scrollElement?.querySelector('table');
    const headerRow = table?.querySelector<HTMLElement>('thead tr');
    if (!scrollElement || !table || !headerRow) return;

    let frame = 0;
    const updateStickyHeader = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const headerBounds = headerRow.getBoundingClientRect();
        const tableBounds = table.getBoundingClientRect();
        const scrollBounds = scrollElement.getBoundingClientRect();
        const height = headerBounds.height;
        if (
          window.innerWidth <= 720 ||
          height === 0 ||
          headerBounds.top >= 0 ||
          tableBounds.bottom <= height
        ) {
          setStickyHeaderPosition(null);
          return;
        }

        const nextPosition = {
          left: scrollBounds.left,
          width: scrollElement.clientWidth,
          scrollLeft: scrollElement.scrollLeft,
          height,
        };
        setStickyHeaderPosition((current) =>
          current &&
          current.left === nextPosition.left &&
          current.width === nextPosition.width &&
          current.scrollLeft === nextPosition.scrollLeft &&
          current.height === nextPosition.height
            ? current
            : nextPosition,
        );
      });
    };

    const resizeObserver = new ResizeObserver(updateStickyHeader);
    resizeObserver.observe(scrollElement);
    resizeObserver.observe(table);
    resizeObserver.observe(headerRow);
    window.addEventListener('scroll', updateStickyHeader, { passive: true });
    window.addEventListener('resize', updateStickyHeader);
    scrollElement.addEventListener('scroll', updateStickyHeader, { passive: true });
    updateStickyHeader();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener('scroll', updateStickyHeader);
      window.removeEventListener('resize', updateStickyHeader);
      scrollElement.removeEventListener('scroll', updateStickyHeader);
    };
  }, []);

  const table = Children.toArray(children).find(
    (child): child is ReactElement<ComponentProps<'table'>> =>
      isValidElement<ComponentProps<'table'>>(child) && child.type === 'table',
  );
  const tableHeader = table
    ? Children.toArray(table.props.children).find(
        (child): child is ReactElement => isValidElement(child) && child.type === 'thead',
      )
    : null;
  const stickyTable =
    table && tableHeader && stickyHeaderPosition
      ? cloneElement(
          table,
          {
            'aria-hidden': true,
            style: {
              ...table.props.style,
              transform: `translateX(-${stickyHeaderPosition.scrollLeft}px)`,
            },
          },
          tableHeader,
        )
      : null;

  const hasStickyHeader = stickyHeaderPosition !== null;
  useEffect(() => {
    if (!hasStickyHeader) return;
    const stickyHeader = stickyHeaderRef.current;
    if (!stickyHeader) return;
    const removeTabStops = () => {
      for (const element of stickyHeader.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex]',
      )) {
        element.tabIndex = -1;
      }
    };
    removeTabStops();
    const observer = new MutationObserver(removeTabStops);
    observer.observe(stickyHeader, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [hasStickyHeader]);

  return (
    <div className="recipe-list-scroll-region">
      {hasOverflow && (
        <p className="recipe-list-scroll-hint" id={hintId}>
          More columns are offscreen. Hold Shift while scrolling, or swipe sideways, to see them.
        </p>
      )}
      <section
        aria-describedby={hasOverflow ? hintId : undefined}
        aria-label="Recipe results table"
        className={`recipe-list-scroll${className ? ` ${className}` : ''}`}
        ref={scrollRef}
        tabIndex={hasOverflow ? 0 : undefined}
      >
        {children}
      </section>
      {stickyTable && stickyHeaderPosition && (
        <div
          aria-hidden="true"
          className="recipe-list-sticky-header"
          ref={stickyHeaderRef}
          style={{
            height: stickyHeaderPosition.height,
            left: stickyHeaderPosition.left,
            width: stickyHeaderPosition.width,
          }}
        >
          {stickyTable}
        </div>
      )}
    </div>
  );
}
