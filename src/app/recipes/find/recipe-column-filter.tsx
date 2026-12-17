'use client';

import { Filter, FilterX } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ExplorerTagResultMode } from '../../../lib/explorer-state';
import type {
  RecipeSearchColumnKey,
  RecipeSearchColumnSelections,
  RecipeSearchFilter,
  RecipeSearchSortKey,
} from '../../../lib/recipes/search';
import { useExplorerVisibleColumns } from '../../explorer-list-preferences';
import { Picklist } from '../../picklist';
import { useRecipeSearchMode } from './recipe-search-tabs';

export type RecipeColumnFilterKey = RecipeSearchColumnKey;
export type RecipeColumnFilterOption = { value: string; label: string };
export type RecipeColumnComparisonKind = 'number' | 'date';
export type MobileRecipeColumnFilterField = {
  field: RecipeColumnFilterKey;
  label: string;
  options: RecipeColumnFilterOption[];
  tagTypeByName?: Record<string, string>;
  comparisonKind?: RecipeColumnComparisonKind;
  comparisonFilter?: RecipeSearchFilter;
};
export type MobileRecipeColumnFilterParam = { name: string; value: string };

const comparisonOperators: Record<RecipeColumnComparisonKind, { value: string; label: string }[]> =
  {
    number: [
      { value: '', label: 'No filter' },
      { value: 'equals', label: 'Is' },
      { value: 'not_equals', label: "Isn't" },
      { value: 'greater_than', label: 'More than' },
      { value: 'less_than', label: 'Less than' },
      { value: 'at_least', label: 'At least' },
      { value: 'at_most', label: 'At most' },
      { value: 'between', label: 'Between' },
    ],
    date: [
      { value: '', label: 'No filter' },
      { value: 'is_empty', label: 'Is empty' },
      { value: 'is_not_empty', label: "Isn't empty" },
      { value: 'equals', label: 'On' },
      { value: 'not_equals', label: 'Not on' },
      { value: 'greater_than', label: 'After' },
      { value: 'less_than', label: 'Before' },
      { value: 'at_least', label: 'On or after' },
      { value: 'at_most', label: 'On or before' },
      { value: 'between', label: 'Between' },
    ],
  };
const tagResultOptions = [
  { value: 'any', label: 'Any' },
  { value: 'all', label: 'All' },
] as const;

function isEmptyOperator(operator: string) {
  return operator === 'is_empty' || operator === 'is_not_empty';
}

function isValidDateInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeTagSelections(values: string[], mode: ExplorerTagResultMode) {
  return mode === 'all' &&
    values.includes('__blank__') &&
    values.some((value) => value !== '__blank__')
    ? values.filter((value) => value !== '__blank__')
    : values;
}

function comparisonFilterValue(
  kind: RecipeColumnComparisonKind,
  field: RecipeColumnFilterKey,
  operator: string,
  value: string,
  valueTo: string,
  timeZone: string,
): RecipeSearchFilter | null {
  if (!operator) return null;
  const filterField: RecipeSearchFilter['field'] = `column_${field}`;
  if (kind === 'date' && isEmptyOperator(operator)) {
    return { field: filterField, operator };
  }

  if (kind === 'number') {
    if (!/^\d+$/.test(value)) return null;
    const number = Number(value);
    if (!Number.isSafeInteger(number)) return null;
    if (operator === 'between') {
      if (!/^\d+$/.test(valueTo)) return null;
      const upper = Number(valueTo);
      if (!Number.isSafeInteger(upper) || number > upper) return null;
      return { field: filterField, operator, value: number, value_to: upper };
    }
    return { field: filterField, operator, value: number };
  }

  if (!isValidDateInput(value) || !timeZone) return null;
  if (operator === 'between') {
    if (!isValidDateInput(valueTo) || value > valueTo) return null;
    return {
      field: filterField,
      operator,
      value,
      value_to: valueTo,
      time_zone: timeZone,
    };
  }
  return { field: filterField, operator, value, time_zone: timeZone };
}

export function RecipeColumnFilter({
  action,
  baseFilters,
  baseQuery,
  columnSelections,
  direction,
  field,
  fieldLabel,
  comparisonKind,
  comparisonFilter,
  mainIngredientsOnly = false,
  compact = false,
  headerTrigger = false,
  tagTypeByName,
  tagResultMode = 'any',
  options,
  querySubmitted = false,
  selectedValues,
  sort,
  view,
}: {
  action: string;
  baseFilters: RecipeSearchFilter[];
  baseQuery: string;
  columnSelections: RecipeSearchColumnSelections;
  direction: 'asc' | 'desc';
  field: RecipeColumnFilterKey;
  fieldLabel?: string;
  comparisonKind?: RecipeColumnComparisonKind;
  comparisonFilter?: RecipeSearchFilter;
  mainIngredientsOnly?: boolean;
  compact?: boolean;
  headerTrigger?: boolean;
  options: RecipeColumnFilterOption[];
  tagTypeByName?: Record<string, string>;
  tagResultMode?: ExplorerTagResultMode;
  querySubmitted?: boolean;
  selectedValues?: string[];
  sort: RecipeSearchSortKey;
  view: 'details' | 'list' | 'grid';
}) {
  const [open, setOpen] = useState(false);
  const picklistScope = useId();
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 12 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState(() =>
    normalizeTagSelections(selectedValues ?? options.map(({ value }) => value), tagResultMode),
  );
  const [tagResult, setTagResult] = useState<ExplorerTagResultMode>(tagResultMode);
  const [showTagResultChoice, setShowTagResultChoice] = useState(false);
  const searchMode = useRecipeSearchMode();
  const [tagTypeScope, setTagTypeScope] = useState('all');
  const [valueQuery, setValueQuery] = useState('');
  const tagResultControlRef = useRef<HTMLDivElement | null>(null);
  const tagResultChoiceDialogRef = useRef<HTMLDialogElement | null>(null);
  const keepSelectedTagsRef = useRef<HTMLButtonElement | null>(null);
  const availableOptions = [
    ...options,
    ...(selectedValues ?? [])
      .filter((value) => !options.some((option) => option.value === value))
      .map((value) => ({ value, label: value })),
  ];
  const tagTypeScopes = [
    { value: 'all', label: 'All Tags Types' },
    { value: 'food_type', label: 'Food Type' },
    { value: 'meal_type', label: 'Meal Type' },
    { value: 'cuisine', label: 'Cuisine' },
    { value: 'ordinary', label: 'Ordinary' },
  ];
  const inScopeOptions =
    field === 'tags' && tagTypeScope !== 'all'
      ? availableOptions.filter(
          (option) =>
            option.value !== '__blank__' && tagTypeByName?.[option.value] === tagTypeScope,
        )
      : availableOptions;
  const scopedOptions =
    field === 'tags' && tagTypeScope !== 'all'
      ? [
          ...inScopeOptions,
          ...availableOptions.filter(
            (option) =>
              option.value !== '__blank__' &&
              selected.includes(option.value) &&
              tagTypeByName?.[option.value] !== tagTypeScope,
          ),
        ]
      : availableOptions;
  const hasBlankSelection = selected.includes('__blank__');
  const hasActualTagSelection = selected.some((value) => value !== '__blank__');
  const selectableInScopeOptions =
    tagResult === 'all'
      ? inScopeOptions.filter(({ value }) => value !== '__blank__')
      : inScopeOptions;
  const allScopedSelected =
    selectableInScopeOptions.length > 0 &&
    selectableInScopeOptions.every(({ value }) => selected.includes(value));
  const allSelected =
    !(field === 'tags' && tagResult === 'all') &&
    availableOptions.length > 0 &&
    availableOptions.every(({ value }) => selected.includes(value));
  const showDeselectAll =
    field === 'tags'
      ? (tagResult === 'all' && hasBlankSelection) || allScopedSelected
      : selected.length > 0;
  const tagResultScope = `${picklistScope}-tag-result`;
  const visibleOptions = scopedOptions.filter(({ label }) =>
    label.toLocaleLowerCase().includes(valueQuery.trim().toLocaleLowerCase()),
  );
  const parameterName = `column_${field}`;
  const labels: Partial<Record<RecipeColumnFilterKey, string>> = {
    name: 'Name',
    publication: 'Publication',
    state: 'State',
    visibility: 'Visibility',
    total_time_minutes: 'Total Time',
    opinion: 'Opinion',
    publication_page: 'Page',
    recipe_url: 'URL',
    citation: 'Citation',
    publication_source: 'Page or URL',
    made_count: 'Made',
    last_made_at: 'Last Made',
  };
  const label = fieldLabel ?? labels[field] ?? field;
  const [comparisonOperator, setComparisonOperator] = useState(comparisonFilter?.operator ?? '');
  const [comparisonValue, setComparisonValue] = useState(
    comparisonFilter?.value === undefined ? '' : String(comparisonFilter.value),
  );
  const [comparisonValueTo, setComparisonValueTo] = useState(
    comparisonFilter?.value_to === undefined ? '' : String(comparisonFilter.value_to),
  );
  const [timeZone, setTimeZone] = useState('');
  const activeComparisonFilter =
    comparisonKind && comparisonOperator
      ? comparisonFilterValue(
          comparisonKind,
          field,
          comparisonOperator,
          comparisonValue,
          comparisonValueTo,
          timeZone,
        )
      : null;
  const comparisonIsValid =
    !comparisonKind || !comparisonOperator || Boolean(activeComparisonFilter);

  useEffect(() => {
    setSelected(
      normalizeTagSelections(selectedValues ?? options.map(({ value }) => value), tagResultMode),
    );
  }, [options, selectedValues, tagResultMode]);

  useEffect(() => {
    if (!open) setTagResult(tagResultMode);
  }, [open, tagResultMode]);

  useEffect(() => {
    const dialog = tagResultChoiceDialogRef.current;
    if (showTagResultChoice && dialog && !dialog.open) {
      dialog.showModal();
      keepSelectedTagsRef.current?.focus();
    } else if (!showTagResultChoice && dialog?.open) {
      dialog.close();
    }
  }, [showTagResultChoice]);

  useEffect(() => {
    setComparisonOperator(comparisonFilter?.operator ?? '');
    setComparisonValue(comparisonFilter?.value === undefined ? '' : String(comparisonFilter.value));
    setComparisonValueTo(
      comparisonFilter?.value_to === undefined ? '' : String(comparisonFilter.value_to),
    );
  }, [comparisonFilter]);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = headerTrigger
      ? containerRef.current?.parentElement?.querySelector<HTMLElement>('.recipe-list-sort-header')
      : triggerRef.current;
    const bounds = anchor?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!bounds || !menu) return;

    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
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
  }, [headerTrigger, open]);

  useEffect(() => {
    if (!headerTrigger) return;
    const sortLink = containerRef.current?.parentElement?.querySelector<HTMLAnchorElement>(
      '.recipe-list-sort-header',
    );
    if (!sortLink) return;

    let activePointer: {
      id: number;
      x: number;
      y: number;
      activated: boolean;
    } | null = null;
    let longPressTimer: number | null = null;
    let clickResetTimer: number | null = null;
    let suppressNextClick = false;

    function cancelLongPress() {
      if (longPressTimer !== null) window.clearTimeout(longPressTimer);
      longPressTimer = null;
      activePointer = null;
    }

    function clearClickReset() {
      if (clickResetTimer !== null) window.clearTimeout(clickResetTimer);
      clickResetTimer = null;
    }

    function openFromContextMenu(event: MouseEvent) {
      event.preventDefault();
      setOpen(true);
    }

    function openFromKeyboard(event: KeyboardEvent) {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      setOpen(true);
    }

    function startLongPress(event: PointerEvent) {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      cancelLongPress();
      activePointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        activated: false,
      };
      longPressTimer = window.setTimeout(() => {
        if (activePointer?.id !== event.pointerId) return;
        activePointer.activated = true;
        setOpen(true);
      }, 500);
    }

    function cancelOnMovement(event: PointerEvent) {
      if (activePointer?.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - activePointer.x, event.clientY - activePointer.y) > 10) {
        cancelLongPress();
      }
    }

    function finishLongPress(event: PointerEvent) {
      if (activePointer?.id !== event.pointerId) return;
      const activated = activePointer.activated;
      cancelLongPress();
      if (!activated) return;
      suppressNextClick = true;
      clearClickReset();
      clickResetTimer = window.setTimeout(() => {
        suppressNextClick = false;
        clickResetTimer = null;
      }, 1000);
    }

    function cancelOnPointerCancel(event: PointerEvent) {
      if (activePointer?.id !== event.pointerId) return;
      cancelLongPress();
      suppressNextClick = false;
      clearClickReset();
    }

    function preventSortAfterLongPress(event: MouseEvent) {
      if (!suppressNextClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressNextClick = false;
      clearClickReset();
    }

    sortLink.addEventListener('contextmenu', openFromContextMenu);
    sortLink.addEventListener('keydown', openFromKeyboard);
    sortLink.addEventListener('pointerdown', startLongPress);
    sortLink.addEventListener('pointermove', cancelOnMovement);
    sortLink.addEventListener('pointerup', finishLongPress);
    sortLink.addEventListener('pointercancel', cancelOnPointerCancel);
    sortLink.addEventListener('click', preventSortAfterLongPress);
    return () => {
      cancelLongPress();
      clearClickReset();
      sortLink.removeEventListener('contextmenu', openFromContextMenu);
      sortLink.removeEventListener('keydown', openFromKeyboard);
      sortLink.removeEventListener('pointerdown', startLongPress);
      sortLink.removeEventListener('pointermove', cancelOnMovement);
      sortLink.removeEventListener('pointerup', finishLongPress);
      sortLink.removeEventListener('pointercancel', cancelOnPointerCancel);
      sortLink.removeEventListener('click', preventSortAfterLongPress);
    };
  }, [headerTrigger]);

  useEffect(() => {
    if (!open) return;

    function closeOnOutsideInteraction(event: PointerEvent | FocusEvent) {
      const target = event.target;
      const targetScope =
        target instanceof Element
          ? target.closest('[data-picklist-scope]')?.getAttribute('data-picklist-scope')
          : null;
      if (
        target instanceof Node &&
        !containerRef.current?.contains(target) &&
        targetScope !== picklistScope &&
        targetScope !== tagResultScope
      ) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (
          tagResultChoiceDialogRef.current?.open ||
          (event.target instanceof Node && tagResultChoiceDialogRef.current?.contains(event.target))
        ) {
          return;
        }
        event.preventDefault();
        setOpen(false);
        if (headerTrigger) {
          containerRef.current?.parentElement
            ?.querySelector<HTMLElement>('.recipe-list-sort-header')
            ?.focus();
        } else {
          triggerRef.current?.focus();
        }
      }
    }

    function closeOnPageScroll(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setOpen(false);
    }

    document.addEventListener('pointerdown', closeOnOutsideInteraction);
    document.addEventListener('focusin', closeOnOutsideInteraction);
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('scroll', closeOnPageScroll, true);
    window.addEventListener('resize', closeOnPageScroll);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideInteraction);
      document.removeEventListener('focusin', closeOnOutsideInteraction);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('scroll', closeOnPageScroll, true);
      window.removeEventListener('resize', closeOnPageScroll);
    };
  }, [headerTrigger, open, picklistScope, tagResultScope]);

  function toggleMenu() {
    setOpen((current) => !current);
  }

  function focusTagResult() {
    tagResultControlRef.current?.querySelector<HTMLButtonElement>('[role="combobox"]')?.focus();
  }

  function closeTagResultChoice() {
    tagResultChoiceDialogRef.current?.close();
    setShowTagResultChoice(false);
    window.requestAnimationFrame(focusTagResult);
  }

  function selectTagResult(value: string) {
    if (value !== 'any' && value !== 'all') return;
    if (value === 'all' && tagResult === 'any' && hasBlankSelection && hasActualTagSelection) {
      setShowTagResultChoice(true);
      return;
    }
    setTagResult(value);
  }

  function resolveTagResultChoice(choice: 'tags' | 'blank') {
    setSelected((current) =>
      choice === 'tags'
        ? current.filter((value) => value !== '__blank__')
        : current.filter((value) => value === '__blank__'),
    );
    setTagResult('all');
    closeTagResultChoice();
  }

  return (
    <div
      className={`recipe-column-filter${selectedValues || comparisonFilter ? ' is-filtered' : ''}`}
      ref={containerRef}
    >
      {!headerTrigger && (
        <button
          aria-label={`Filter ${label}`}
          aria-expanded={open}
          className={`recipe-column-filter-trigger${compact ? ' recipe-column-filter-trigger-compact' : ''}`}
          onClick={toggleMenu}
          ref={triggerRef}
          title={`Filter ${label}`}
          type="button"
        >
          {compact ? <Filter aria-hidden="true" size={14} /> : label}
        </button>
      )}
      {open && (
        <div className="recipe-column-filter-popover" ref={menuRef} style={menuPosition}>
          <form action={action} method="get">
            {searchMode && <input name="tab" type="hidden" value={searchMode.mode} />}
            {searchMode?.mode === 'search' && baseQuery && (
              <input name="q" type="hidden" value={baseQuery} />
            )}
            {searchMode?.mode === 'search' && mainIngredientsOnly && (
              <input name="main" type="hidden" value="1" />
            )}
            {field === 'tags' && tagResult === 'all' && (
              <input name="column_tags_result" type="hidden" value="all" />
            )}
            {baseFilters.map((filter) => (
              <input
                key={JSON.stringify(filter)}
                name="filter"
                type="hidden"
                value={JSON.stringify(filter)}
              />
            ))}
            {Object.entries(columnSelections).flatMap(([key, values]) => {
              if (key === field || values === undefined) return [];
              const name = `column_${key}`;
              if (values.length === 0) {
                return [<input key={name} name={name} type="hidden" value="__none__" />];
              }
              return values.map((value) => (
                <input key={`${name}-${value}`} name={name} type="hidden" value={value} />
              ));
            })}
            <input name="sort" type="hidden" value={sort} />
            <input name="direction" type="hidden" value={direction} />
            <input name="view" type="hidden" value={view} />
            {querySubmitted && <input name="query_submitted" type="hidden" value="1" />}
            {field === 'tags' && (
              <div className="recipe-column-filter-tag-controls">
                <Picklist
                  className="recipe-column-filter-tag-scope"
                  label="Tag type scope"
                  onSelect={setTagTypeScope}
                  options={tagTypeScopes}
                  scope={picklistScope}
                  sizeToContent={false}
                  value={tagTypeScope}
                />
                <div ref={tagResultControlRef}>
                  <Picklist
                    className="recipe-column-filter-tag-result"
                    label="Result"
                    onSelect={selectTagResult}
                    options={[...tagResultOptions]}
                    scope={tagResultScope}
                    sizeToContent={false}
                    value={tagResult}
                  />
                </div>
              </div>
            )}
            {comparisonKind ? (
              <>
                {activeComparisonFilter && (
                  <input
                    name="filter"
                    type="hidden"
                    value={JSON.stringify(activeComparisonFilter)}
                  />
                )}
                <div className="recipe-column-filter-comparison">
                  <Picklist
                    className="recipe-column-filter-comparison-operator"
                    label={`${label} comparison`}
                    onSelect={setComparisonOperator}
                    options={comparisonOperators[comparisonKind]}
                    scope={picklistScope}
                    sizeToContent={false}
                    value={comparisonOperator}
                  />
                  {comparisonOperator && !isEmptyOperator(comparisonOperator) && (
                    <div className="recipe-column-filter-comparison-values">
                      <label>
                        <span>{comparisonOperator === 'between' ? 'From' : 'Value'}</span>
                        <input
                          aria-label={`${label} ${comparisonOperator === 'between' ? 'from' : 'value'}`}
                          max={comparisonKind === 'number' ? Number.MAX_SAFE_INTEGER : undefined}
                          min={comparisonKind === 'number' ? 0 : undefined}
                          onChange={(event) => setComparisonValue(event.target.value)}
                          step={comparisonKind === 'number' ? 1 : undefined}
                          type={comparisonKind}
                          value={comparisonValue}
                        />
                      </label>
                      {comparisonOperator === 'between' && (
                        <label>
                          <span>Through</span>
                          <input
                            aria-label={`${label} through`}
                            max={comparisonKind === 'number' ? Number.MAX_SAFE_INTEGER : undefined}
                            min={comparisonKind === 'number' ? 0 : undefined}
                            onChange={(event) => setComparisonValueTo(event.target.value)}
                            step={comparisonKind === 'number' ? 1 : undefined}
                            type={comparisonKind}
                            value={comparisonValueTo}
                          />
                        </label>
                      )}
                    </div>
                  )}
                  {!comparisonIsValid && (
                    <p className="recipe-column-filter-comparison-help" role="status">
                      Enter a valid {comparisonKind === 'number' ? 'whole number' : 'date'} range.
                    </p>
                  )}
                </div>
                <div className="recipe-column-filter-actions">
                  <button
                    className="recipe-column-filter-apply"
                    disabled={!comparisonIsValid}
                    type="submit"
                  >
                    Apply
                  </button>
                </div>
              </>
            ) : (
              <>
                <label className="recipe-column-filter-search-label">
                  <span className="sr-only">Search {label} values</span>
                  <input
                    autoComplete="off"
                    onChange={(event) => setValueQuery(event.target.value)}
                    placeholder="Search values"
                    type="search"
                    value={valueQuery}
                  />
                </label>
                <fieldset aria-label={`${label} values`} className="recipe-column-filter-values">
                  <legend className="sr-only">{label} values</legend>
                  {visibleOptions.length > 0 ? (
                    visibleOptions.map((option) => (
                      <label className="recipe-column-filter-option" key={option.value}>
                        <input
                          checked={selected.includes(option.value)}
                          disabled={
                            field === 'tags' &&
                            tagResult === 'all' &&
                            (option.value === '__blank__'
                              ? hasActualTagSelection
                              : hasBlankSelection)
                          }
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked
                                ? [...current, option.value]
                                : current.filter((value) => value !== option.value),
                            )
                          }
                          type="checkbox"
                          value={option.value}
                        />
                        <span>{option.label}</span>
                      </label>
                    ))
                  ) : (
                    <p className="recipe-column-filter-empty">No values found.</p>
                  )}
                </fieldset>
                {selected.length === 0 ? (
                  <input name={parameterName} type="hidden" value="__none__" />
                ) : allSelected ? (
                  <input name={parameterName} type="hidden" value="__all__" />
                ) : (
                  selected.map((value) => (
                    <input key={value} name={parameterName} type="hidden" value={value} />
                  ))
                )}
                <div className="recipe-column-filter-actions">
                  <button
                    className="recipe-column-filter-select-all"
                    onClick={() => {
                      if (field !== 'tags') {
                        setSelected((current) =>
                          current.length === 0 ? availableOptions.map(({ value }) => value) : [],
                        );
                        return;
                      }
                      if (tagResult === 'all' && hasBlankSelection) {
                        setSelected((current) => current.filter((value) => value !== '__blank__'));
                        return;
                      }
                      const scopedValues = new Set(inScopeOptions.map(({ value }) => value));
                      setSelected((current) =>
                        allScopedSelected
                          ? current.filter((value) => !scopedValues.has(value))
                          : [
                              ...new Set([
                                ...current.filter(
                                  (value) =>
                                    !scopedValues.has(value) &&
                                    !(tagResult === 'all' && value === '__blank__'),
                                ),
                                ...[...scopedValues].filter(
                                  (value) => !(tagResult === 'all' && value === '__blank__'),
                                ),
                              ]),
                            ],
                      );
                    }}
                    type="button"
                  >
                    {showDeselectAll ? 'Deselect all' : 'Select all'}
                  </button>
                  <button className="recipe-column-filter-apply" type="submit">
                    Apply
                  </button>
                </div>
              </>
            )}
          </form>
          {field === 'tags' && (
            <dialog
              aria-describedby={`${picklistScope}-tag-result-description`}
              aria-labelledby={`${picklistScope}-tag-result-title`}
              className="recipe-confirmation-dialog recipe-column-filter-tag-result-dialog"
              onCancel={(event) => {
                event.preventDefault();
                closeTagResultChoice();
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                closeTagResultChoice();
              }}
              ref={tagResultChoiceDialogRef}
            >
              <h2 id={`${picklistScope}-tag-result-title`}>Choose tags for All results</h2>
              <p id={`${picklistScope}-tag-result-description`}>
                Blank cannot be combined with selected tags when Result is All.
              </p>
              <div className="recipe-confirmation-actions">
                <button
                  className="recipe-primary-button"
                  onClick={() => resolveTagResultChoice('tags')}
                  ref={keepSelectedTagsRef}
                  type="button"
                >
                  Keep selected tags
                </button>
                <button
                  className="recipe-secondary-button"
                  onClick={() => resolveTagResultChoice('blank')}
                  type="button"
                >
                  Keep Blank
                </button>
                <button
                  className="recipe-secondary-button"
                  onClick={closeTagResultChoice}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </dialog>
          )}
        </div>
      )}
    </div>
  );
}

export function MobileRecipeColumnFilters({
  action,
  baseFilters,
  baseQuery,
  clearParams = [],
  columnSelections,
  direction,
  fields,
  hasActiveFilters = false,
  mainIngredientsOnly = false,
  tagResultMode = 'any',
  sort,
  view,
  querySubmitted = false,
  clearAction,
  showClearButton = true,
}: {
  action: string;
  baseFilters: RecipeSearchFilter[];
  baseQuery: string;
  clearParams?: MobileRecipeColumnFilterParam[];
  columnSelections: RecipeSearchColumnSelections;
  direction: 'asc' | 'desc';
  fields: MobileRecipeColumnFilterField[];
  hasActiveFilters?: boolean;
  mainIngredientsOnly?: boolean;
  tagResultMode?: ExplorerTagResultMode;
  querySubmitted?: boolean;
  sort: RecipeSearchSortKey;
  view: 'details' | 'list' | 'grid';
  clearAction?: ReactNode;
  showClearButton?: boolean;
}) {
  const visibleColumns = useExplorerVisibleColumns();
  const availableFields = fields.filter(({ field }) => visibleColumns.includes(field));
  const [selectedFieldKeyState, setSelectedFieldKey] = useState<string>(fields[0]?.field ?? '');
  const selectedFieldKey = availableFields.some(({ field }) => field === selectedFieldKeyState)
    ? selectedFieldKeyState
    : availableFields[0]?.field;
  const selectedField = availableFields.find(({ field }) => field === selectedFieldKey);

  useEffect(() => {
    if (selectedFieldKey && selectedFieldKey !== selectedFieldKeyState) {
      setSelectedFieldKey(selectedFieldKey);
    }
  }, [selectedFieldKey, selectedFieldKeyState]);

  if (!selectedField) return null;

  const fieldOptions = availableFields.map(({ field, label }) => ({ value: field, label }));
  const clearParamCounts = new Map<string, number>();

  return (
    <div className="find-recipes-mobile-filter-controls">
      <RecipeColumnFilter
        action={action}
        baseFilters={baseFilters.filter(
          (filter) => filter.field !== `column_${selectedField.field}`,
        )}
        baseQuery={baseQuery}
        columnSelections={columnSelections}
        compact
        comparisonFilter={selectedField.comparisonFilter}
        comparisonKind={selectedField.comparisonKind}
        direction={direction}
        field={selectedField.field}
        fieldLabel={selectedField.label}
        mainIngredientsOnly={mainIngredientsOnly}
        options={selectedField.options}
        tagTypeByName={selectedField.tagTypeByName}
        tagResultMode={tagResultMode}
        querySubmitted={querySubmitted}
        selectedValues={columnSelections[selectedField.field]}
        sort={sort}
        view={view}
      />
      <Picklist
        className="find-recipes-mobile-filter-picklist"
        label="Column to filter"
        options={fieldOptions}
        sizeToContent={false}
        value={selectedField.field}
        onSelect={setSelectedFieldKey}
      />
      {clearAction}
      {showClearButton && (
        <form action={action} className="find-recipes-mobile-clear-form" method="get">
          {clearParams.map(({ name, value }) => {
            const paramKey = `${name}-${value}`;
            const duplicateCount = clearParamCounts.get(paramKey) ?? 0;
            clearParamCounts.set(paramKey, duplicateCount + 1);
            return (
              <input
                key={`${paramKey}-${duplicateCount}`}
                name={name}
                type="hidden"
                value={value}
              />
            );
          })}
          {querySubmitted && <input name="query_submitted" type="hidden" value="1" />}
          <button
            aria-label="Clear columns"
            className="recipe-explorer-trigger find-recipes-mobile-clear-button"
            disabled={!hasActiveFilters}
            title="Clear columns"
            type="submit"
          >
            <FilterX aria-hidden="true" size={16} />
            <span>Clear columns</span>
          </button>
        </form>
      )}
    </div>
  );
}
