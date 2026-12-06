'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getFindGridPageSize } from '../../../lib/recipes/find-grid-page-size';

const resizeSettleDelay = 250;

export function useFindGridPageSize() {
  const measurementRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState<number | null>(null);
  const measurePageSize = useCallback(() => {
    const element = measurementRef.current;
    if (!element) return null;

    const { top, width } = element.getBoundingClientRect();
    const availableHeight = Math.max(0, window.innerHeight - Math.max(0, top));
    return getFindGridPageSize(width, availableHeight);
  }, []);

  useEffect(() => {
    const initialSize = measurePageSize();
    if (initialSize !== null) setPageSize(initialSize);

    let resizeTimeout: number | undefined;
    const updateEstimateAfterResize = () => {
      window.clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(() => {
        const nextSize = measurePageSize();
        if (nextSize !== null) setPageSize(nextSize);
      }, resizeSettleDelay);
    };

    window.addEventListener('resize', updateEstimateAfterResize);
    return () => {
      window.clearTimeout(resizeTimeout);
      window.removeEventListener('resize', updateEstimateAfterResize);
    };
  }, [measurePageSize]);

  return { measurementRef, measurePageSize, pageSize };
}
