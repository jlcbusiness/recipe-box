'use client';

import { Filter } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ExplorerTagResultMode } from '../../../lib/explorer-state';
import type {
  RecipeSearchColumnSelections,
  RecipeSearchFilter,
  RecipeSearchSortKey,
} from '../../../lib/recipes/search';
import { getViewportBounds, Picklist } from '../../picklist';

const tagTypeOptions = [
  { value: 'food_type', label: 'Food Type' },
  { value: 'meal_type', label: 'Meal Type' },
  { value: 'cuisine', label: 'Cuisine' },
  { value: 'ordinary', label: 'Ordinary' },
  { value: 'none', label: 'None' },
] as const;
const operatorOptions = [
  { value: 'contains_any', label: 'Has Any' },
  { value: 'contains_all', label: 'Has All' },
  { value: 'does_not_contain', label: "Doesn't Have" },
] as const;
type TagType = (typeof tagTypeOptions)[number]['value'];
type TagTypeOperator = (typeof operatorOptions)[number]['value'];

function isTagType(value: string): value is TagType {
  return tagTypeOptions.some((option) => option.value === value);
}

function isTagTypeOperator(value: string): value is TagTypeOperator {
  return operatorOptions.some((option) => option.value === value);
}

export function RecipeTagTypeFilter({
  action,
  columnSelections,
  direction,
  filters,
  tagResultMode = 'any',
  sort,
  view,
}: {
  action: string;
  columnSelections: RecipeSearchColumnSelections;
  direction: 'asc' | 'desc';
  filters: RecipeSearchFilter[];
  tagResultMode?: ExplorerTagResultMode;
  sort: RecipeSearchSortKey;
  view: 'details' | 'grid' | 'list';
}) {
  const router = useRouter();
  const scope = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 12 });
  const activeFilter = filters.find((filter) => filter.field === 'tag_type');
  const activeValues = useMemo(
    () =>
      Array.isArray(activeFilter?.value)
        ? activeFilter.value.filter((value): value is TagType => isTagType(String(value)))
        : [],
    [activeFilter?.value],
  );
  const savedOperator = activeFilter?.operator;
  const activeOperator: TagTypeOperator =
    savedOperator && isTagTypeOperator(savedOperator) ? savedOperator : 'contains_any';
  const [selectedTypes, setSelectedTypes] = useState<TagType[]>(activeValues);
  const [operator, setOperator] = useState<TagTypeOperator>(activeOperator);
  const allSelected =
    tagTypeOptions.length > 0 && tagTypeOptions.every(({ value }) => selectedTypes.includes(value));

  useEffect(() => {
    if (open) return;
    setSelectedTypes(activeValues);
    setOperator(activeOperator);
  }, [activeOperator, activeValues, open]);

  useEffect(() => {
    if (!open) return;

    function closeOnOutsideInteraction(event: PointerEvent | FocusEvent) {
      const target = event.target;
      const targetScope =
        target instanceof Element
          ? target.closest('[data-picklist-scope]')?.getAttribute('data-picklist-scope')
          : null;
      if (target instanceof Node && !rootRef.current?.contains(target) && targetScope !== scope) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', closeOnOutsideInteraction);
    document.addEventListener('focusin', closeOnOutsideInteraction);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideInteraction);
      document.removeEventListener('focusin', closeOnOutsideInteraction);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, scope]);

  useLayoutEffect(() => {
    if (!open) return;

    function positionMenu() {
      const bounds = triggerRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!bounds || !menu) return;

      const {
        left: viewportLeft,
        top: viewportTop,
        width: viewportWidth,
        height: viewportHeight,
      } = getViewportBounds();
      const menuBounds = menu.getBoundingClientRect();
      const menuWidth = Math.min(menuBounds.width, viewportWidth - 24);
      const menuHeight = menuBounds.height;
      const aboveSpace = Math.max(0, bounds.top - viewportTop - 12);
      const belowSpace = Math.max(0, viewportTop + viewportHeight - bounds.bottom - 12);
      const placeAbove = belowSpace < menuHeight && aboveSpace > belowSpace;
      const left = Math.max(
        viewportLeft + 12,
        Math.min(bounds.left, viewportLeft + viewportWidth - menuWidth - 12),
      );
      const desiredTop = placeAbove ? bounds.top - menuHeight - 5 : bounds.bottom + 5;
      const top = Math.max(
        viewportTop + 12,
        Math.min(desiredTop, viewportTop + viewportHeight - menuHeight - 12),
      );
      setMenuPosition({ top, left });
    }

    const viewport = window.visualViewport;
    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    viewport?.addEventListener('resize', positionMenu);
    viewport?.addEventListener('scroll', positionMenu);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
      viewport?.removeEventListener('resize', positionMenu);
      viewport?.removeEventListener('scroll', positionMenu);
    };
  }, [open]);

  function toggleOpen() {
    if (open) {
      setOpen(false);
      return;
    }
    setSelectedTypes(activeValues);
    setOperator(activeOperator);
    setOpen(true);
  }

  function applyFilter() {
    const params = new URLSearchParams();
    for (const filter of filters) {
      if (filter.field !== 'tag_type') params.append('filter', JSON.stringify(filter));
    }
    if (selectedTypes.length > 0) {
      params.append(
        'filter',
        JSON.stringify({ field: 'tag_type', operator, value: selectedTypes }),
      );
    }
    for (const [key, values] of Object.entries(columnSelections)) {
      if (values === undefined) continue;
      const name = `column_${key}`;
      if (values.length === 0) params.append(name, '__none__');
      else for (const value of values) params.append(name, value);
    }
    params.set('sort', sort);
    params.set('direction', direction);
    params.set('page', '1');
    params.set('view', view);
    if (tagResultMode === 'all') params.set('column_tags_result', 'all');
    router.push(`${action}?${params.toString()}`, { scroll: false });
    setOpen(false);
  }

  return (
    <div className="recipe-tag-type-filter" ref={rootRef}>
      <button
        aria-controls={`${scope}-popover`}
        aria-expanded={open}
        aria-label="Filter by tag type"
        aria-pressed={activeValues.length > 0}
        className="recipe-explorer-trigger recipe-tag-type-filter-trigger"
        onClick={toggleOpen}
        ref={triggerRef}
        type="button"
      >
        <Filter aria-hidden="true" size={18} />
        <span>Tag Type</span>
      </button>
      {open && (
        <div
          className="recipe-tag-type-filter-popover"
          id={`${scope}-popover`}
          ref={menuRef}
          style={menuPosition}
        >
          <div className="recipe-tag-type-filter-form">
            <Picklist
              className="recipe-tag-type-filter-operator"
              label="Tag Type operator"
              onSelect={(value) => {
                if (isTagTypeOperator(value)) setOperator(value);
              }}
              options={[...operatorOptions]}
              scope={scope}
              sizeToContent={false}
              value={operator}
            />
            <fieldset aria-label="Tag types" className="recipe-tag-type-filter-options">
              <legend className="sr-only">Tag types</legend>
              {tagTypeOptions.map(({ value, label }) => (
                <label className="recipe-tag-type-filter-option" key={value}>
                  <input
                    checked={selectedTypes.includes(value)}
                    onChange={(event) =>
                      setSelectedTypes((current) =>
                        event.target.checked
                          ? [...current, value]
                          : current.filter((selected) => selected !== value),
                      )
                    }
                    type="checkbox"
                    value={value}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <div className="recipe-tag-type-filter-actions">
              <button
                className="recipe-tag-type-filter-select-all"
                onClick={() =>
                  setSelectedTypes(allSelected ? [] : tagTypeOptions.map(({ value }) => value))
                }
                type="button"
              >
                {allSelected ? 'Deselect all' : 'Select all'}
              </button>
              <button
                className="recipe-tag-type-filter-clear"
                disabled={selectedTypes.length === 0 && activeValues.length === 0}
                onClick={() => setSelectedTypes([])}
                type="button"
              >
                Clear
              </button>
              <button
                className="recipe-tag-type-filter-apply"
                disabled={selectedTypes.length === 0 && activeValues.length === 0}
                onClick={applyFilter}
                type="button"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
