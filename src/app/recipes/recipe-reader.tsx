'use client';

import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  Hash,
  Laptop,
  List,
  ListChecks,
  ListOrdered,
  LockKeyhole,
  type LucideIcon,
  Scale,
  Table2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import {
  type CSSProperties,
  createContext,
  type Dispatch,
  Fragment,
  type ReactNode,
  type SetStateAction,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { parseDecimalInput } from '../../lib/numeric-expression';
import type {
  RecipeIngredient,
  RecipeIngredientSet,
  RecipeInstructionStep,
  RecipeMeasurement,
} from '../../lib/recipes/data';
import { deriveDensityCounterpart } from '../../lib/recipes/density-rules';
import {
  allocatePortions,
  getIngredientDisplayInputForPortion,
  getIngredientDisplayParts,
  type IngredientDisplayInput,
} from '../../lib/recipes/ingredient-rules';
import {
  applyMeasureEquivalent,
  getResolvedMeasureEquivalent,
  type MeasureEquivalentOverrides,
} from '../../lib/recipes/measure-equivalent-rules';
import {
  formatGroupedInteger,
  formatQuantity,
  type MeasurementDraft,
  type MeasurementSystemPreference,
  type MeasurementType,
  type MeasurementUnit,
  parseGroupedInteger,
  volumeUnits,
  weightUnits,
} from '../../lib/recipes/measurement-rules';
import {
  formatNutritionString,
  type NutrientValues,
  type NutritionEquivalent,
} from '../../lib/recipes/nutrition-rules';
import {
  chooseReadablePortionPair,
  getCommonPortionRatioLabel,
  getScaleMultiplier,
  type IngredientPresentation,
  type IngredientSortDirection,
  type IngredientSortMode,
  type IngredientUnitOverrides,
  type MeasurementDimension,
  type RecipeScale,
  sortRecipeIngredients,
  transformIngredientForDisplay,
} from '../../lib/recipes/recipe-reader-rules';
import { formatRecipeMakes } from '../../lib/recipes/recipe-rules';
import { NutritionEstimate } from '../nutrition/nutrition-estimate';
import {
  Picklist as ReaderPicklist,
  type PicklistOption as ReaderPicklistOption,
} from '../picklist';

type ScaleMode = 'servings' | 'multiply' | 'divide';

type ScreenWakeLockSentinel = {
  addEventListener: (type: 'release', listener: () => void) => void;
  release: () => Promise<void>;
};

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<ScreenWakeLockSentinel> };
};

function renderRecipeIngredientName(ingredient: RecipeIngredient, name: string): ReactNode {
  return ingredient.linked_recipe_id && ingredient.linked_recipe_is_active ? (
    <Link href={`/recipes/${ingredient.linked_recipe_id}`}>{name}</Link>
  ) : (
    name
  );
}

function getReaderViewportBounds() {
  const viewport = window.visualViewport;
  return {
    left: viewport?.offsetLeft ?? 0,
    top: viewport?.offsetTop ?? 0,
    width: viewport?.width ?? window.innerWidth,
    height: viewport?.height ?? window.innerHeight,
  };
}

function isMetricMeasurementUnit(measurementType: MeasurementType, unitCode: string | null) {
  const units =
    measurementType === 'volume' ? volumeUnits : measurementType === 'weight' ? weightUnits : [];
  return units.find((unit) => unit.code === unitCode)?.system === 'metric';
}

function withDensityDerivedCounterpart(ingredient: RecipeIngredient): RecipeIngredient {
  const volume = ingredient.measurements.find(
    (measurement) => measurement.measurement_type === 'volume',
  );
  const weight = ingredient.measurements.find(
    (measurement) => measurement.measurement_type === 'weight',
  );
  if (Boolean(volume) === Boolean(weight) || !ingredient.density) {
    return ingredient;
  }

  const source = volume ?? weight;
  if (!source || source.amount_min === null || !source.unit_code) {
    return ingredient;
  }

  const sourceType = source.measurement_type;
  if (sourceType !== 'volume' && sourceType !== 'weight') {
    return ingredient;
  }
  const targetType = sourceType === 'volume' ? 'weight' : 'volume';
  const targetUnitCode =
    targetType === 'volume' ? ingredient.density.volumeUnitCode : ingredient.density.weightUnitCode;
  const sourceDraft: MeasurementDraft = {
    id: source.id,
    type: sourceType,
    quantity: String(source.amount_min),
    unitCode: source.unit_code,
    picklistValueId: '',
    legacyRange:
      source.amount_max === null
        ? undefined
        : { minimum: source.amount_min, maximum: source.amount_max },
  };
  const targetDraft: MeasurementDraft = {
    id: `density-derived-${ingredient.id}-${targetType}`,
    type: targetType,
    quantity: '',
    unitCode: targetUnitCode,
    picklistValueId: '',
  };
  const derivedTarget = deriveDensityCounterpart(
    [sourceDraft, targetDraft],
    sourceType,
    ingredient.density,
  ).find((measurement) => measurement.type === targetType);
  if (!derivedTarget?.derivedQuantity) {
    return ingredient;
  }
  const derivedMeasurement: RecipeMeasurement = {
    id: derivedTarget.id,
    position: Math.max(-1, ...ingredient.measurements.map(({ position }) => position)) + 1,
    measurement_type: targetType,
    amount_min: derivedTarget.derivedQuantity.minimum,
    amount_max: derivedTarget.derivedQuantity.maximum,
    unit_code: targetUnitCode,
    picklist_value_id: null,
    amount_is_a: false,
    picklist_value: null,
    density_derived: true,
  };
  return {
    ...ingredient,
    measurements: [...ingredient.measurements, derivedMeasurement],
  };
}

function renderFractionGlyphs(value: string): ReactNode {
  const parts: ReactNode[] = [];
  let previousIndex = 0;
  for (const match of value.matchAll(/½|⅓|⅔|¼|¾|⅛|⅜|⅝|⅞/gu)) {
    const index = match.index ?? 0;
    if (index > previousIndex) {
      parts.push(value.slice(previousIndex, index));
    }
    parts.push(
      <span className="recipe-fraction-glyph" data-fraction={match[0]} key={`fraction-${index}`}>
        {match[0]}
      </span>,
    );
    previousIndex = index + match[0].length;
  }
  parts.push(value.slice(previousIndex));
  return parts;
}

type RecipeScaleContextValue = {
  scale: RecipeScale;
  multiplier: number;
  setScale: (scale: RecipeScale) => void;
  unitOverrides: Record<string, IngredientUnitOverrides>;
  setUnitOverrides: Dispatch<SetStateAction<Record<string, IngredientUnitOverrides>>>;
  measureEquivalentOverrides: Record<string, MeasureEquivalentOverrides>;
  setMeasureEquivalentOverrides: Dispatch<
    SetStateAction<Record<string, MeasureEquivalentOverrides>>
  >;
};

const RecipeScaleContext = createContext<RecipeScaleContextValue | null>(null);

function useRecipeScale(): RecipeScaleContextValue {
  const context = useContext(RecipeScaleContext);
  if (!context) {
    throw new Error('Recipe reader controls must be inside RecipeReaderProvider.');
  }
  return context;
}

export function RecipeInstructionMention({
  displayName,
  ingredient,
  emphasisColor,
  emphasisEnabled = true,
  portionOrdinal,
  preserveStoredUnits = false,
  unitSystems,
}: {
  displayName: string;
  ingredient: RecipeIngredient;
  emphasisColor?: string;
  emphasisEnabled?: boolean;
  portionOrdinal?: 1 | 2;
  preserveStoredUnits?: boolean;
  unitSystems: {
    volume: MeasurementSystemPreference;
    weight: MeasurementSystemPreference;
  };
}) {
  const { multiplier, unitOverrides, measureEquivalentOverrides } = useRecipeScale();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLSpanElement>(null);
  const popupId = useId();
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [escapeDismissed, setEscapeDismissed] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    placement: 'above' | 'below';
  } | null>(null);
  const displaySourceIngredient = preserveStoredUnits
    ? ingredient
    : applyMeasureEquivalent(
        withDensityDerivedCounterpart(ingredient),
        measureEquivalentOverrides[ingredient.id] ??
          getRecipePreferenceMeasureEquivalentOverrides(ingredient, unitSystems),
      );
  const displayIngredient = transformIngredientForDisplay(displaySourceIngredient, {
    multiplier,
    unitSystems,
    preserveStoredUnits,
    unitOverrides: unitOverrides[ingredient.id],
  });
  const portionedDisplayIngredient =
    portionOrdinal === undefined
      ? displayIngredient
      : getIngredientDisplayInputForPortion(
          displayIngredient,
          ingredient.portion_one_ratio,
          portionOrdinal,
        );
  const parts = getIngredientDisplayParts(portionedDisplayIngredient, {
    aliasPinch: true,
    lowercaseMultiwordName: true,
    includeInformalOf: false,
  });
  const amount =
    [parts.amount, parts.unmeasuredPhrase].filter(Boolean).join(' ') || 'No amount listed';
  const isOpen = isPinned || ((isHovered || isFocused) && !escapeDismissed);

  useLayoutEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }

    const positionPopup = () => {
      const trigger = buttonRef.current?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!trigger || !popup) {
        return;
      }

      const viewport = getReaderViewportBounds();
      const bounds = popup.getBoundingClientRect();
      const width = Math.min(bounds.width, viewport.width - 24);
      const height = Math.min(bounds.height, viewport.height - 24);
      const center = trigger.left + trigger.width / 2;
      const left = Math.max(
        viewport.left + 12,
        Math.min(center - width / 2, viewport.left + viewport.width - width - 12),
      );
      const top = Math.max(viewport.top + 12, trigger.top - height - 8);
      const tailLeft = Math.max(12, Math.min(center - left, width - 12));
      popup.style.setProperty('--recipe-mention-tail-left', `${tailLeft}px`);
      setPosition({ left, top, placement: 'above' });
    };

    const visualViewport = window.visualViewport;
    const popup = popupRef.current;
    positionPopup();
    window.addEventListener('resize', positionPopup);
    window.addEventListener('scroll', positionPopup, true);
    visualViewport?.addEventListener('resize', positionPopup);
    visualViewport?.addEventListener('scroll', positionPopup);
    const resizeObserver = popup ? new ResizeObserver(positionPopup) : null;
    if (popup) {
      resizeObserver?.observe(popup);
    }
    return () => {
      window.removeEventListener('resize', positionPopup);
      window.removeEventListener('scroll', positionPopup, true);
      visualViewport?.removeEventListener('resize', positionPopup);
      visualViewport?.removeEventListener('scroll', positionPopup);
      resizeObserver?.disconnect();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        !popupRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        setIsPinned(false);
        setIsHovered(false);
        setIsFocused(false);
        setEscapeDismissed(false);
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [isOpen]);

  return (
    <span className="recipe-instruction-mention-wrap">
      <button
        aria-controls={isOpen ? popupId : undefined}
        aria-describedby={isOpen ? popupId : undefined}
        aria-expanded={isOpen}
        className={`recipe-instruction-mention${emphasisEnabled ? '' : ' is-unemphasized'}`}
        ref={buttonRef}
        style={
          emphasisEnabled && emphasisColor
            ? ({ '--instruction-emphasis-color': emphasisColor } as CSSProperties)
            : undefined
        }
        type="button"
        onBlur={() => setIsFocused(false)}
        onClick={() => {
          if (isPinned) {
            setIsPinned(false);
            setEscapeDismissed(true);
          } else {
            setEscapeDismissed(false);
            setIsPinned(true);
          }
        }}
        onFocus={() => {
          setEscapeDismissed(false);
          setIsFocused(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && isOpen) {
            event.preventDefault();
            setIsPinned(false);
            setEscapeDismissed(true);
            buttonRef.current?.focus();
          }
        }}
        onMouseEnter={() => {
          setEscapeDismissed(false);
          setIsHovered(true);
        }}
        onMouseLeave={() => setIsHovered(false)}
      >
        {displayName}
      </button>
      {isOpen && (
        <span
          className="recipe-instruction-amount-popup recipe-screen-only"
          data-placement={position?.placement ?? 'below'}
          id={popupId}
          ref={popupRef}
          role="tooltip"
          style={{
            left: position?.left ?? 0,
            top: position?.top ?? 0,
            visibility: position ? 'visible' : 'hidden',
          }}
        >
          {renderFractionGlyphs(amount)}
        </span>
      )}
    </span>
  );
}

function initialScale(serves: number | null): RecipeScale {
  return serves !== null && serves > 0
    ? { mode: 'servings', baseServings: serves, targetServings: serves }
    : { mode: 'multiply', factor: 1 };
}

export function RecipeReaderProvider({
  serves,
  children,
}: {
  serves: number | null;
  children: ReactNode;
}) {
  const [scale, setScale] = useState<RecipeScale>(() => initialScale(serves));
  const [unitOverrides, setUnitOverrides] = useState<Record<string, IngredientUnitOverrides>>({});
  const [measureEquivalentOverrides, setMeasureEquivalentOverrides] = useState<
    Record<string, MeasureEquivalentOverrides>
  >({});
  const value = {
    scale,
    multiplier: getScaleMultiplier(scale),
    setScale,
    unitOverrides,
    setUnitOverrides,
    measureEquivalentOverrides,
    setMeasureEquivalentOverrides,
  };

  return <RecipeScaleContext.Provider value={value}>{children}</RecipeScaleContext.Provider>;
}

export function RecipeNutritionSection({ perServing }: { perServing: NutrientValues | null }) {
  const { scale, multiplier } = useRecipeScale();
  if (!perServing || perServing.calories === undefined) return null;
  const factor = scale.mode === 'servings' ? 1 : multiplier;
  const scaledValues = Object.fromEntries(
    Object.entries(perServing).map(([key, value]) => [key, value * factor]),
  ) as NutrientValues;
  if (!formatNutritionString(scaledValues)) return null;
  return (
    <section
      aria-labelledby="nutrition-per-serving-title"
      className="recipe-detail-section recipe-nutrition-section"
    >
      <h2 id="nutrition-per-serving-title">Nutrition Per Serving</h2>
      <NutritionEstimate label="Estimated" values={scaledValues} />
    </section>
  );
}

function selectedScaleDraft(scale: RecipeScale): { mode: ScaleMode; to: string } {
  if (scale.mode === 'servings') {
    return { mode: scale.mode, to: String(scale.targetServings) };
  }
  if (scale.mode === 'multiply') {
    return { mode: scale.mode, to: String(scale.factor) };
  }
  return { mode: scale.mode, to: String(scale.divisor) };
}

function ReaderScaleButton({ serves }: { serves: number | null }) {
  const { scale, multiplier, setScale, setUnitOverrides, setMeasureEquivalentOverrides } =
    useRecipeScale();
  const scope = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<ScaleMode>(initialScale(serves).mode);
  const [to, setTo] = useState(String(serves ?? 2));
  const [error, setError] = useState('');
  const [panelPosition, setPanelPosition] = useState<{
    left: number;
    top: number;
    maxHeight: number;
  } | null>(null);
  const panelId = useId();
  const scaleOptions: ReaderPicklistOption[] = [
    ...(serves === null ? [] : [{ value: 'servings', label: 'Servings' }]),
    { value: 'multiply', label: 'Multiply' },
    { value: 'divide', label: 'Divide' },
  ];

  function restoreDraft() {
    const draft = selectedScaleDraft(scale);
    setMode(draft.mode);
    setTo(serves === null && scale.mode === 'multiply' && scale.factor === 1 ? '2' : draft.to);
    setError('');
  }

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }
    const positionPanel = () => {
      const bounds = buttonRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!bounds || !panel) {
        return;
      }
      const viewport = getReaderViewportBounds();
      const width = Math.min(panel.getBoundingClientRect().width, viewport.width - 24);
      const maxHeight = Math.max(0, viewport.height - 24);
      const height = Math.min(panel.scrollHeight, maxHeight);
      const above =
        bounds.bottom + height + 12 > viewport.top + viewport.height &&
        bounds.top > viewport.top + height + 12;
      setPanelPosition({
        left: Math.max(
          viewport.left + 12,
          Math.min(bounds.right - width, viewport.left + viewport.width - width - 12),
        ),
        top: above
          ? Math.max(viewport.top + 12, bounds.top - height - 8)
          : Math.min(bounds.bottom + 8, viewport.top + viewport.height - height - 12),
        maxHeight,
      });
    };
    const visualViewport = window.visualViewport;
    positionPanel();
    window.addEventListener('resize', positionPanel);
    window.addEventListener('scroll', positionPanel, true);
    visualViewport?.addEventListener('resize', positionPanel);
    visualViewport?.addEventListener('scroll', positionPanel);
    return () => {
      window.removeEventListener('resize', positionPanel);
      window.removeEventListener('scroll', positionPanel, true);
      visualViewport?.removeEventListener('resize', positionPanel);
      visualViewport?.removeEventListener('scroll', positionPanel);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      const targetScope =
        target instanceof Element
          ? target.closest('[data-picklist-scope]')?.getAttribute('data-picklist-scope')
          : null;
      if (
        target instanceof Node &&
        !panelRef.current?.contains(target) &&
        !buttonRef.current?.contains(target) &&
        targetScope !== scope
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [isOpen, scope]);

  function close() {
    setIsOpen(false);
    setPanelPosition(null);
    buttonRef.current?.focus();
  }

  function changeMode(nextMode: string) {
    const next = nextMode as ScaleMode;
    setMode(next);
    setTo(next === 'servings' ? String(serves ?? 1) : '2');
    setError('');
  }

  function reset() {
    const baseScale = initialScale(serves);
    setScale(baseScale);
    setUnitOverrides({});
    setMeasureEquivalentOverrides({});
    const draft = selectedScaleDraft(baseScale);
    setMode(draft.mode);
    setTo(draft.mode === 'servings' ? draft.to : '2');
    setError('');
  }

  function submit() {
    const numericValue = mode === 'multiply' ? parseDecimalInput(to) : parseGroupedInteger(to);
    if (numericValue === null) {
      setError(
        mode === 'servings'
          ? 'To must be a positive whole serving count.'
          : mode === 'multiply'
            ? 'By must be a positive number.'
            : 'By must be a positive whole number.',
      );
      return;
    }
    const nextScale: RecipeScale =
      mode === 'servings'
        ? { mode, baseServings: serves, targetServings: numericValue }
        : mode === 'multiply'
          ? { mode, factor: numericValue }
          : { mode, divisor: numericValue };
    try {
      getScaleMultiplier(nextScale);
      setScale(nextScale);
      close();
    } catch {
      setError(
        mode === 'servings'
          ? 'To must be a positive whole serving count.'
          : mode === 'multiply'
            ? 'By must be a positive number.'
            : 'By must be a positive whole number.',
      );
    }
  }

  return (
    <span className="recipe-scale-control">
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        aria-label="Scale recipe"
        className="recipe-scale-button recipe-reader-icon-button recipe-screen-only"
        ref={buttonRef}
        title="Scale recipe"
        type="button"
        onClick={() => {
          if (isOpen) {
            close();
          } else {
            restoreDraft();
            setIsOpen(true);
          }
        }}
      >
        <Scale aria-hidden="true" size={17} strokeWidth={1.8} />
      </button>
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-label="Scale recipe"
            className="recipe-scaling-pane recipe-screen-only"
            id={panelId}
            ref={panelRef}
            role="dialog"
            style={{
              left: panelPosition?.left ?? 0,
              top: panelPosition?.top ?? 0,
              maxHeight: panelPosition?.maxHeight,
              visibility: panelPosition ? 'visible' : 'hidden',
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                close();
              }
            }}
          >
            <div className="recipe-scaling-top-row">
              <div className="recipe-scaling-field">
                <span>Scale</span>
                <ReaderPicklist
                  autoFocus
                  className="recipe-scaling-mode"
                  label="Scale"
                  options={scaleOptions}
                  scope={scope}
                  value={mode}
                  onSelect={changeMode}
                />
              </div>
              <label className="recipe-scaling-field">
                <span>{mode === 'servings' ? 'To' : 'By'}</span>
                <input
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${panelId}-error` : undefined}
                  className="recipe-scaling-to"
                  inputMode="text"
                  type="text"
                  value={to}
                  onChange={(event) => {
                    setTo(event.currentTarget.value);
                    setError('');
                  }}
                  onBlur={() => {
                    const normalized =
                      mode === 'multiply' ? parseDecimalInput(to) : parseGroupedInteger(to);
                    if (normalized !== null) {
                      setTo(
                        mode === 'multiply' ? String(normalized) : formatGroupedInteger(normalized),
                      );
                    }
                  }}
                />
              </label>
              <button
                aria-label="Close scaling"
                className="recipe-scaling-close"
                title="Cancel scaling"
                type="button"
                onClick={close}
              >
                <X aria-hidden="true" size={17} />
              </button>
            </div>
            {error && (
              <p className="recipe-scaling-error" id={`${panelId}-error`} role="alert">
                {error}
              </p>
            )}
            <div className="recipe-scaling-actions">
              {multiplier !== 1 && (
                <button className="recipe-secondary-button" type="button" onClick={reset}>
                  Reset
                </button>
              )}
              <button className="recipe-primary-button" type="button" onClick={submit}>
                Submit
              </button>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}

export function RecipeServesControl({ serves }: { serves: number }) {
  const { multiplier } = useRecipeScale();
  return (
    <dd className="recipe-serves-value">
      <span>Serves {formatQuantity(serves * multiplier, 'us_customary')}</span>
    </dd>
  );
}

export function RecipeMakesValue({
  makesQuantity,
  makesThing,
}: {
  makesQuantity: number;
  makesThing: string;
}) {
  const { multiplier } = useRecipeScale();
  return (
    <dd className="recipe-makes-value">
      <span>{formatRecipeMakes(makesQuantity, makesThing, multiplier)}</span>
    </dd>
  );
}

export function RecipeMakesInlineValue({
  makesQuantity,
  makesThing,
}: {
  makesQuantity: number;
  makesThing: string;
}) {
  const { multiplier } = useRecipeScale();
  return (
    <span className="recipe-public-makes-inline">
      {' · Makes '}
      {formatRecipeMakes(makesQuantity, makesThing, multiplier)}
    </span>
  );
}

function ReaderUnitPicklist({
  ingredientName,
  dimension,
  unitCode,
  countOptionLabel,
  countSelected = false,
  children,
  onSelect,
}: {
  ingredientName: string;
  dimension: MeasurementDimension;
  unitCode: string;
  countOptionLabel?: string;
  countSelected?: boolean;
  children: ReactNode;
  onSelect: (unitCode: string) => void;
}) {
  const units: MeasurementUnit[] = dimension === 'volume' ? volumeUnits : weightUnits;
  const options: ReaderPicklistOption[] = [
    ...(countOptionLabel
      ? [
          {
            value: '__recipe_count',
            label: countOptionLabel,
          },
        ]
      : []),
    ...units.map((unit) => ({
      value: unit.code,
      label: unit.abbreviation,
      group: unit.system === 'us_customary' ? 'US' : 'Metric',
    })),
  ];

  return (
    <ReaderPicklist
      className="recipe-reader-unit-trigger"
      label={`Change ${ingredientName} ${dimension} unit`}
      options={options}
      showArrow={false}
      title={`Change ${dimension} unit`}
      value={countSelected ? '__recipe_count' : unitCode}
      onSelect={onSelect}
    >
      <span className="recipe-reader-unit-label">{children}</span>
    </ReaderPicklist>
  );
}

function ReaderMeasureEquivalentPicklist({
  ingredientName,
  currentQuantity,
  equivalent,
  showEquivalentMeasures,
  children,
  onSelect,
}: {
  ingredientName: string;
  currentQuantity: string;
  equivalent: NutritionEquivalent;
  showEquivalentMeasures: boolean;
  children: ReactNode;
  onSelect: (showEquivalentMeasures: boolean) => void;
}) {
  const options: ReaderPicklistOption[] = [
    {
      value: '__recipe_count',
      label:
        equivalent.measurementType === 'count'
          ? 'Count'
          : `Things: ${equivalent.picklistValue ?? 'unit'}`,
    },
    { value: '__equivalent_units', label: 'Units' },
  ];

  return (
    <ReaderPicklist
      className="recipe-reader-unit-trigger"
      label={`Change ${ingredientName} quantity measure (currently ${currentQuantity})`}
      options={options}
      showArrow={false}
      title="Change quantity measure"
      value={showEquivalentMeasures ? '__equivalent_units' : '__recipe_count'}
      onSelect={(value) => onSelect(value === '__equivalent_units')}
    >
      <span className="recipe-reader-unit-label">{children}</span>
    </ReaderPicklist>
  );
}

function getRecipePreferenceMeasureEquivalentOverrides(
  ingredient: RecipeIngredient,
  unitSystems: {
    volume: MeasurementSystemPreference;
    weight: MeasurementSystemPreference;
  },
): MeasureEquivalentOverrides | undefined {
  const equivalent = getResolvedMeasureEquivalent(ingredient);
  if (
    (equivalent?.volume && unitSystems.volume === 'recipe') ||
    (equivalent?.weight && unitSystems.weight === 'recipe')
  ) {
    return { showEquivalentMeasures: false };
  }
  return undefined;
}

export function RecipeReader({
  defaultPresentation,
  ingredients,
  ingredientSets: suppliedIngredientSets,
  instructions,
  preserveStoredUnits = false,
  recipeId,
  serves,
  steps,
  volumeSystem,
  weightSystem,
}: {
  defaultPresentation: IngredientPresentation;
  ingredients: RecipeIngredient[];
  ingredientSets?: RecipeIngredientSet[];
  instructions?: ReactNode;
  preserveStoredUnits?: boolean;
  recipeId: string;
  serves: number | null;
  steps: Array<Pick<RecipeInstructionStep, 'position' | 'content_markdown'>>;
  volumeSystem: MeasurementSystemPreference;
  weightSystem: MeasurementSystemPreference;
}) {
  const {
    multiplier,
    unitOverrides,
    setUnitOverrides,
    measureEquivalentOverrides,
    setMeasureEquivalentOverrides,
  } = useRecipeScale();
  const ingredientSets =
    suppliedIngredientSets ??
    (ingredients.length
      ? [{ id: ingredients[0].ingredient_set_id, label: 'Main', position: 0 }]
      : []);
  const unitSystems = { volume: volumeSystem, weight: weightSystem };
  const [presentation, setPresentation] = useState(defaultPresentation);
  const [sortMode, setSortMode] = useState<IngredientSortMode>('entered');
  const [sortDirection, setSortDirection] = useState<IngredientSortDirection>('ascending');
  const [cookMode, setCookMode] = useState(false);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [wakeStatus, setWakeStatus] = useState('');
  const previousRecipeIdRef = useRef(recipeId);
  const standardIngredientListRef = useRef<HTMLOListElement | null>(null);

  function getMeasureEquivalentOverrides(ingredient: RecipeIngredient) {
    return (
      measureEquivalentOverrides[ingredient.id] ??
      getRecipePreferenceMeasureEquivalentOverrides(ingredient, unitSystems)
    );
  }

  useLayoutEffect(() => {
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 760px)').matches
    ) {
      setPresentation('ingredient_first');
    }
  }, []);

  useLayoutEffect(() => {
    if (presentation !== 'standard') return;
    const list = standardIngredientListRef.current;
    if (!list) return;

    let frame = 0;
    const updateWrapModes = () => {
      const isMobile =
        typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches;
      if (!isMobile) {
        list.querySelectorAll<HTMLElement>('.recipe-ingredient-name').forEach((entry) => {
          delete entry.dataset.mobileWrap;
          entry.closest<HTMLElement>('li')?.style.removeProperty('--standard-mobile-wrap-shift');
        });
        return;
      }

      list.querySelectorAll<HTMLElement>('.recipe-ingredient-name').forEach((entry) => {
        delete entry.dataset.mobileWrap;
        const row = entry.closest<HTMLElement>('li');
        row?.style.removeProperty('--standard-mobile-wrap-shift');
        const continuation = entry.querySelector<HTMLElement>('.recipe-ingredient-continuation');
        if (!continuation || entry.clientWidth === 0) return;

        const portion = continuation.querySelector<HTMLElement>('.recipe-ingredient-portion-note');
        const previousWhiteSpace = entry.style.whiteSpace;
        const previousContinuationWhiteSpace = continuation.style.whiteSpace;
        const previousPortionDisplay = portion?.style.display ?? '';
        entry.style.whiteSpace = 'nowrap';
        continuation.style.whiteSpace = 'nowrap';
        if (portion) portion.style.display = 'none';
        const primaryAndPreparationWidth = entry.scrollWidth;
        if (portion) portion.style.display = previousPortionDisplay;
        const fullWidth = entry.scrollWidth;
        const availableWidth = entry.clientWidth;
        entry.style.whiteSpace = previousWhiteSpace;
        continuation.style.whiteSpace = previousContinuationWhiteSpace;

        if (fullWidth > availableWidth) {
          entry.dataset.mobileWrap =
            portion && primaryAndPreparationWidth <= availableWidth ? 'divide' : 'continuation';
        }

        const wrapMode = entry.dataset.mobileWrap;
        const primary = entry.querySelector<HTMLElement>('.recipe-ingredient-primary');
        const precedingText =
          wrapMode === 'divide'
            ? (entry.querySelector<HTMLElement>('.recipe-ingredient-preparation') ?? primary)
            : primary;
        const continuedText = wrapMode === 'divide' ? portion : continuation;
        if (!wrapMode || !row || !precedingText || !continuedText) return;

        const getLineTops = (element: HTMLElement) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const tops: number[] = [];
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width > 0 && tops.every((top) => Math.abs(top - rect.top) > 4)) {
              tops.push(rect.top);
            }
          }
          return tops.sort((first, second) => first - second);
        };
        const precedingLineTops = getLineTops(precedingText);
        const continuedLineTops = getLineTops(continuedText);
        const textHeight = Number.parseFloat(window.getComputedStyle(entry).fontSize);
        if (
          precedingLineTops.length === 0 ||
          continuedLineTops.length === 0 ||
          !Number.isFinite(textHeight)
        ) {
          return;
        }

        const lineDistance = continuedLineTops[0] - precedingLineTops[precedingLineTops.length - 1];
        const shift = textHeight * 1.25 - lineDistance;
        if (Math.abs(shift) > 0.5) {
          row.style.setProperty('--standard-mobile-wrap-shift', `${shift}px`);
        }
      });
    };
    const scheduleUpdate = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateWrapModes);
    };
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleUpdate);
    const mutationObserver = new MutationObserver(scheduleUpdate);

    resizeObserver?.observe(list);
    mutationObserver.observe(list, { childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', scheduleUpdate);
    updateWrapModes();

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [presentation]);

  useEffect(() => {
    if (previousRecipeIdRef.current !== recipeId) {
      previousRecipeIdRef.current = recipeId;
      setCookMode(false);
      setCheckedIngredients({});
      setWakeStatus('');
      setMeasureEquivalentOverrides({});
    }
  }, [recipeId, setMeasureEquivalentOverrides]);

  useEffect(() => {
    if (!cookMode) {
      return;
    }

    let disposed = false;
    let requestPending = false;
    let sentinel: ScreenWakeLockSentinel | null = null;
    const wakeLock = (navigator as NavigatorWithWakeLock).wakeLock;

    async function requestWakeLock() {
      if (!wakeLock) {
        setWakeStatus('unavailable');
        return;
      }
      if (sentinel || requestPending) {
        return;
      }

      requestPending = true;
      setWakeStatus('requesting');
      try {
        const acquired = await wakeLock.request('screen');
        requestPending = false;
        if (disposed) {
          void acquired.release().catch(() => {});
          return;
        }
        sentinel = acquired;
        acquired.addEventListener('release', () => {
          if (sentinel === acquired) {
            sentinel = null;
          }
          if (!disposed) {
            setWakeStatus('released');
          }
        });
        setWakeStatus('active');
      } catch {
        requestPending = false;
        if (!disposed) {
          setWakeStatus('failed');
        }
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && !sentinel) {
        void requestWakeLock();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void requestWakeLock();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel) {
        const activeSentinel = sentinel;
        sentinel = null;
        void activeSentinel.release().catch(() => {});
      }
    };
  }, [cookMode]);

  function setIngredientOverride(
    ingredientId: string,
    dimension: 'volume' | 'weight',
    unitCode: string,
  ) {
    setUnitOverrides((current) => {
      const ingredientOverrides = { ...current[ingredientId] };
      if (unitCode) {
        ingredientOverrides[dimension] = unitCode;
      } else {
        delete ingredientOverrides[dimension];
      }
      return { ...current, [ingredientId]: ingredientOverrides };
    });
  }

  function setMeasureEquivalentCount(
    ingredient: RecipeIngredient,
    dimension: MeasurementDimension,
    isCount: boolean,
  ) {
    const equivalent = getResolvedMeasureEquivalent(ingredient);
    const dimensions = [
      ...(equivalent?.volume ? ['volume' as const] : []),
      ...(equivalent?.weight ? ['weight' as const] : []),
    ];
    setMeasureEquivalentOverrides((current) => {
      const existing = current[ingredient.id] ?? {};
      const countDimensions = { ...existing.countDimensions };
      if (isCount) {
        countDimensions[dimension] = true;
      } else {
        delete countDimensions[dimension];
      }
      const allDimensionsCount =
        dimensions.length === 2 && dimensions.every((candidate) => countDimensions[candidate]);
      return {
        ...current,
        [ingredient.id]: {
          showEquivalentMeasures: !allDimensionsCount,
          countDimensions,
        },
      };
    });
  }

  function setMeasureEquivalentDisplayMode(ingredientId: string, showEquivalentMeasures: boolean) {
    setMeasureEquivalentOverrides((current) => ({
      ...current,
      [ingredientId]: {
        showEquivalentMeasures,
        countDimensions: {},
      },
    }));
  }

  function ingredientForCurrentMeasure(ingredient: RecipeIngredient) {
    return preserveStoredUnits
      ? ingredient
      : applyMeasureEquivalent(
          withDensityDerivedCounterpart(ingredient),
          getMeasureEquivalentOverrides(ingredient),
        );
  }

  const visibleSets = ingredientSets.filter((set) =>
    ingredients.some((ingredient) => ingredient.ingredient_set_id === set.id),
  );
  const ingredientGroups = visibleSets.map((set) => ({
    set,
    ingredients: sortRecipeIngredients(
      ingredients.filter((ingredient) => ingredient.ingredient_set_id === set.id),
      steps,
      sortMode,
      sortDirection,
    ),
  }));
  const sortedIngredients = ingredientGroups.flatMap((group) => group.ingredients);
  const ingredientFirstColumnPresence = { volume: false, weight: false, preparation: false };
  for (const ingredient of sortedIngredients) {
    const displaySourceIngredient = ingredientForCurrentMeasure(ingredient);
    const displayIngredient = transformIngredientForDisplay(displaySourceIngredient, {
      multiplier,
      preserveStoredUnits,
      unitSystems,
      unitOverrides: unitOverrides[ingredient.id],
    });
    const parts = getIngredientDisplayParts(displayIngredient, {
      aliasPinch: true,
      lowercaseMultiwordName: true,
      includeInformalOf: presentation !== 'ingredient_first',
    });
    ingredientFirstColumnPresence.volume ||= parts.measurements.some(
      (measurement) =>
        measurement.measurementType === 'volume' ||
        measurement.measurementType === 'count' ||
        measurement.measurementType === 'informal',
    );
    ingredientFirstColumnPresence.volume ||= Boolean(parts.unmeasuredPhrase);
    ingredientFirstColumnPresence.weight ||= parts.measurements.some(
      (measurement) => measurement.measurementType === 'weight',
    );
    ingredientFirstColumnPresence.preparation ||= Boolean(
      parts.preparation || parts.size || renderPortionBreakdown(ingredient, displayIngredient),
    );
  }
  const ingredientStripes = new Map(
    ingredientGroups.flatMap(({ ingredients: groupIngredients }) =>
      groupIngredients.map(
        (ingredient, index) => [ingredient.id, index % 2 === 0 ? 'odd' : 'even'] as const,
      ),
    ),
  );
  const presentationOptions: {
    value: IngredientPresentation;
    label: string;
    Icon: LucideIcon;
  }[] = [
    { value: 'standard', label: 'Standard', Icon: List },
    { value: 'ingredient_first', label: 'Ingredient-first', Icon: Table2 },
  ];
  const sortOptions: { value: IngredientSortMode; label: string; Icon: LucideIcon }[] = [
    { value: 'instructions', label: 'Appears in Instructions', Icon: ListChecks },
    { value: 'alphabetical', label: 'Alphabetical', Icon: ArrowDownAZ },
    { value: 'size', label: 'By Size', Icon: Hash },
    { value: 'entered', label: 'Order Entered', Icon: ListOrdered },
  ];

  function renderMeasurements(
    ingredient: RecipeIngredient,
    displayIngredient: IngredientDisplayInput,
    defaultIngredient: IngredientDisplayInput,
    measurementTypes?: MeasurementType[],
    portionOrdinal?: 1 | 2,
  ) {
    const portionedIngredient =
      portionOrdinal === undefined
        ? displayIngredient
        : getIngredientDisplayInputForPortion(
            displayIngredient,
            ingredient.portion_one_ratio,
            portionOrdinal,
          );
    const parts = getIngredientDisplayParts(portionedIngredient, {
      aliasPinch: true,
      lowercaseMultiwordName: true,
      includeInformalOf: presentation !== 'ingredient_first',
    });
    const equivalent = preserveStoredUnits ? null : getResolvedMeasureEquivalent(ingredient);
    const sourceMeasurement = ingredient.measurements.find(
      (candidate) =>
        candidate.measurement_type === 'count' || candidate.measurement_type === 'informal',
    );
    const switchEquivalent =
      equivalent && sourceMeasurement && sourceMeasurement.amount_min !== null ? equivalent : null;
    const equivalentOverrides = getMeasureEquivalentOverrides(ingredient);
    const hasBothEquivalentDimensions = Boolean(
      switchEquivalent?.volume && switchEquivalent.weight,
    );
    const showEquivalentMeasures =
      equivalentOverrides?.showEquivalentMeasures ?? !hasBothEquivalentDimensions;
    const countDimension = (measurement: (typeof parts.measurements)[number]) => {
      if (measurement.measurementType === 'volume' || measurement.measurementType === 'weight') {
        return measurement.measurementType;
      }
      if (
        switchEquivalent &&
        equivalentOverrides?.showEquivalentMeasures &&
        sourceMeasurement &&
        (measurement.measurementType === 'count' || measurement.measurementType === 'informal')
      ) {
        return (['volume', 'weight'] as const).find(
          (dimension) => equivalentOverrides.countDimensions?.[dimension],
        );
      }
      return null;
    };
    const visibleMeasurements = parts.measurements.filter(
      (measurement) => !measurementTypes || measurementTypes.includes(measurement.measurementType),
    );
    const orderedMeasurements = [...visibleMeasurements].sort((left, right) => {
      const getOrder = (measurement: (typeof parts.measurements)[number]) => {
        const dimension = countDimension(measurement);
        if (dimension === 'volume') return 0;
        if (dimension === 'weight') return 1;
        if (measurement.measurementType === 'volume') return 0;
        if (measurement.measurementType === 'weight') return 1;
        if (measurement.measurementType === 'count') return 2;
        return 3;
      };
      return getOrder(left) - getOrder(right);
    });
    return orderedMeasurements.map((measurement, index) => {
      const dimension = countDimension(measurement);
      const defaultUnitCode =
        defaultIngredient.measurements?.find(
          (candidate) => candidate.measurement_type === measurement.measurementType,
        )?.unit_code ??
        (dimension ? switchEquivalent?.[dimension]?.unitCode : undefined) ??
        measurement.unitCode;
      const countPickerLabel =
        switchEquivalent && sourceMeasurement
          ? sourceMeasurement.measurement_type === 'count'
            ? 'Count'
            : `Things (${sourceMeasurement.picklist_value ?? switchEquivalent?.picklistValue ?? 'unit'})`
          : undefined;
      const useInitialCountPicker = switchEquivalent && !showEquivalentMeasures;
      const amountNode = renderFractionGlyphs(measurement.quantity);
      const selectUnit = (unitCode: string) => {
        if (!dimension) return;
        if (unitCode === '__recipe_count') {
          if (switchEquivalent) {
            setMeasureEquivalentCount(ingredient, dimension, true);
          }
          return;
        }
        if (switchEquivalent) {
          setMeasureEquivalentCount(ingredient, dimension, false);
        }
        setIngredientOverride(
          ingredient.id,
          dimension,
          unitCode === defaultUnitCode ? '' : unitCode,
        );
      };
      const unitPicker = (children: ReactNode) =>
        dimension && defaultUnitCode ? (
          <ReaderUnitPicklist
            countOptionLabel={countPickerLabel}
            countSelected={Boolean(
              switchEquivalent && equivalentOverrides?.countDimensions?.[dimension],
            )}
            dimension={dimension}
            ingredientName={ingredient.ingredient_name}
            unitCode={
              measurement.unitCode ??
              unitOverrides[ingredient.id]?.[dimension] ??
              switchEquivalent?.[dimension]?.unitCode ??
              defaultUnitCode
            }
            onSelect={selectUnit}
          >
            {children}
          </ReaderUnitPicklist>
        ) : (
          children
        );
      const quantity = useInitialCountPicker ? (
        <ReaderMeasureEquivalentPicklist
          equivalent={switchEquivalent}
          ingredientName={ingredient.ingredient_name}
          currentQuantity={`${measurement.quantity}${measurement.unitLabel ? ` ${measurement.unitLabel}` : ''}`}
          showEquivalentMeasures={showEquivalentMeasures}
          onSelect={(nextShowEquivalentMeasures) =>
            setMeasureEquivalentDisplayMode(ingredient.id, nextShowEquivalentMeasures)
          }
        >
          {amountNode}
          {measurement.unitLabel && ` ${measurement.unitLabel}`}
        </ReaderMeasureEquivalentPicklist>
      ) : dimension && !measurement.unitLabel ? (
        unitPicker(amountNode)
      ) : (
        amountNode
      );
      const densityDerived = Boolean(
        portionedIngredient.measurements?.some(
          (candidate) =>
            candidate.measurement_type === measurement.measurementType && candidate.density_derived,
        ),
      );
      const renderedMeasurement = (
        <>
          {quantity}
          {measurement.unitLabel && !useInitialCountPicker && (
            <>
              {' '}
              {dimension && defaultUnitCode
                ? unitPicker(measurement.unitLabel)
                : measurement.unitLabel}
            </>
          )}
        </>
      );
      return (
        <Fragment key={`${measurement.measurementType}-${measurement.unitCode}`}>
          {index > 0 && ' / '}
          {densityDerived ? (
            <span className="recipe-reader-density-derived" data-density-derived="">
              {renderedMeasurement}
            </span>
          ) : (
            renderedMeasurement
          )}
        </Fragment>
      );
    });
  }

  function renderPortions(
    ingredient: RecipeIngredient,
    displayIngredient: IngredientDisplayInput,
    defaultIngredient: IngredientDisplayInput,
    measurementTypes?: MeasurementType[],
  ) {
    return renderMeasurements(ingredient, displayIngredient, defaultIngredient, measurementTypes);
  }

  function renderPortionBreakdown(
    ingredient: RecipeIngredient,
    displayIngredient: IngredientDisplayInput,
  ) {
    const firstRatio = ingredient.portion_one_ratio;
    if (firstRatio == null) {
      return null;
    }

    const portionMeasurements = (displayIngredient.measurements ?? []).flatMap((measurement) => {
      if (measurement.amount_min === null || measurement.amount_max !== null) {
        return [];
      }
      const portions = allocatePortions(measurement.amount_min, firstRatio);
      if (!portions) {
        return [];
      }
      const getParts = (amount: number) =>
        getIngredientDisplayParts(
          {
            ...displayIngredient,
            measurements: [{ ...measurement, amount_min: amount, amount_max: null }],
          },
          { aliasPinch: true, lowercaseMultiwordName: true },
        ).measurements[0];
      const first = getParts(portions[0]);
      const second = getParts(portions[1]);
      return first && second
        ? [
            {
              measurementType: measurement.measurement_type,
              unitCode: measurement.unit_code,
              first,
              second,
            },
          ]
        : [];
    });
    if (portionMeasurements.length === 0) {
      return null;
    }

    const hasDualMeasurements =
      portionMeasurements.some(({ measurementType }) => measurementType === 'volume') &&
      portionMeasurements.some(({ measurementType }) => measurementType === 'weight');
    const readablePairs = portionMeasurements.flatMap((measurement) =>
      measurement.measurementType === 'volume' || measurement.measurementType === 'weight'
        ? [
            {
              measurementType: measurement.measurementType,
              first: measurement.first.quantity || measurement.first.unitLabel || '',
              second: measurement.second.quantity || measurement.second.unitLabel || '',
            },
          ]
        : [],
    );
    const selectedPair = hasDualMeasurements ? chooseReadablePortionPair(readablePairs) : undefined;
    const visiblePortionMeasurements = selectedPair
      ? portionMeasurements.filter(
          ({ measurementType }) => measurementType === selectedPair.measurementType,
        )
      : portionMeasurements;
    const metricPortionPair =
      visiblePortionMeasurements.length > 0 &&
      visiblePortionMeasurements.every(({ measurementType, unitCode }) =>
        isMetricMeasurementUnit(measurementType, unitCode),
      );
    const commonRatioLabel = metricPortionPair ? getCommonPortionRatioLabel(firstRatio) : null;
    if (commonRatioLabel) {
      return <span className="recipe-ingredient-portion-breakdown">{commonRatioLabel}</span>;
    }

    const showUnits = !hasDualMeasurements && visiblePortionMeasurements.length > 1;
    return (
      <span className="recipe-ingredient-portion-breakdown">
        {visiblePortionMeasurements.map(({ measurementType, first, second }, index) => (
          <Fragment key={measurementType}>
            {index > 0 && ' / '}
            {renderFractionGlyphs(first.quantity || first.unitLabel || '')}
            {showUnits && first.unitLabel && ` ${first.unitLabel}`}
            {' : '}
            {renderFractionGlyphs(second.quantity || second.unitLabel || '')}
            {showUnits && second.unitLabel && ` ${second.unitLabel}`}
          </Fragment>
        ))}
      </span>
    );
  }

  function renderIngredientCheck(ingredient: RecipeIngredient, inSeparateColumn = false) {
    const checked = Boolean(checkedIngredients[ingredient.id]);
    return (
      <label className="recipe-cook-checkbox recipe-screen-only">
        <input
          aria-label={`Mark ${ingredient.ingredient_name} complete`}
          checked={checked}
          style={inSeparateColumn ? { width: '13.333px', height: '13.333px' } : undefined}
          type="checkbox"
          onChange={(event) => {
            const isChecked = event.currentTarget.checked;
            setCheckedIngredients((current) => ({
              ...current,
              [ingredient.id]: isChecked,
            }));
          }}
        />
      </label>
    );
  }

  function renderIngredientRows(groupIngredients: RecipeIngredient[] = sortedIngredients) {
    return groupIngredients.map((ingredient) => {
      const displayOptions = { multiplier, preserveStoredUnits, unitSystems };
      const displaySourceIngredient = ingredientForCurrentMeasure(ingredient);
      const displayIngredient = transformIngredientForDisplay(displaySourceIngredient, {
        ...displayOptions,
        unitOverrides: unitOverrides[ingredient.id],
      });
      const defaultIngredient = transformIngredientForDisplay(
        displaySourceIngredient,
        displayOptions,
      );
      const parts = getIngredientDisplayParts(displayIngredient, {
        aliasPinch: true,
        lowercaseMultiwordName: true,
      });
      const checked = Boolean(checkedIngredients[ingredient.id]);
      const portionBreakdown = renderPortionBreakdown(ingredient, displayIngredient);

      if (presentation === 'ingredient_first') {
        const hasDimensionalMeasurement = parts.measurements.some(
          (measurement) =>
            measurement.measurementType === 'volume' || measurement.measurementType === 'weight',
        );
        const hasVolumeMeasurement = parts.measurements.some(
          (measurement) => measurement.measurementType === 'volume',
        );
        const hasWeightMeasurement = parts.measurements.some(
          (measurement) => measurement.measurementType === 'weight',
        );
        const hasOtherMeasurement = parts.measurements.some(
          (measurement) =>
            measurement.measurementType === 'count' || measurement.measurementType === 'informal',
        );
        const preparationText = [parts.preparation, parts.size].filter(Boolean).join(' ');
        const otherMeasurements = renderPortions(ingredient, displayIngredient, defaultIngredient, [
          'count',
          'informal',
        ]);

        return (
          <tr
            data-checked={cookMode && checked ? 'true' : undefined}
            data-ingredient-stripe={ingredientStripes.get(ingredient.id)}
            key={ingredient.id}
          >
            {cookMode && (
              <td className="recipe-cook-checkbox-cell" style={{ paddingTop: 0, paddingBottom: 0 }}>
                {renderIngredientCheck(ingredient, true)}
              </td>
            )}
            <th className="recipe-ingredient-column-ingredient" scope="row">
              <span className="recipe-reader-table-name">
                {renderRecipeIngredientName(ingredient, parts.name)}
              </span>
              {parts.specifics && (
                <span className="recipe-reader-specifics">
                  {parts.specifics.toLocaleLowerCase()}
                </span>
              )}
              {parts.alternateNote && (
                <span className="recipe-reader-alternative-note">{parts.alternateNote}</span>
              )}
            </th>
            {hasDimensionalMeasurement ? (
              <>
                <td className="recipe-ingredient-column-volume">
                  {hasOtherMeasurement && (
                    <>
                      {otherMeasurements}
                      {hasVolumeMeasurement && ' / '}
                    </>
                  )}
                  {renderPortions(ingredient, displayIngredient, defaultIngredient, ['volume'])}
                  {parts.unmeasuredPhrase && (
                    <>
                      {(hasOtherMeasurement || hasVolumeMeasurement) && ' / '}
                      {parts.unmeasuredPhrase}
                    </>
                  )}
                </td>
                <td className="recipe-ingredient-column-weight">
                  {renderPortions(ingredient, displayIngredient, defaultIngredient, ['weight'])}
                </td>
              </>
            ) : (
              <>
                <td className="recipe-ingredient-column-volume">
                  {otherMeasurements}
                  {parts.unmeasuredPhrase && (
                    <>
                      {hasOtherMeasurement && ' '}
                      {parts.unmeasuredPhrase}
                    </>
                  )}
                </td>
                <td className="recipe-ingredient-column-weight" />
              </>
            )}
            <td className="recipe-ingredient-column-amount-mobile">
              {(hasOtherMeasurement || hasVolumeMeasurement || parts.unmeasuredPhrase) && (
                <span className="recipe-reader-mobile-volume">
                  {hasOtherMeasurement && otherMeasurements}
                  {hasOtherMeasurement && hasVolumeMeasurement && ' / '}
                  {hasVolumeMeasurement &&
                    renderPortions(ingredient, displayIngredient, defaultIngredient, ['volume'])}
                  {parts.unmeasuredPhrase && (
                    <>
                      {(hasOtherMeasurement || hasVolumeMeasurement) && ' / '}
                      {parts.unmeasuredPhrase}
                    </>
                  )}
                </span>
              )}
              {hasWeightMeasurement && (
                <span className="recipe-reader-mobile-weight">
                  {renderPortions(ingredient, displayIngredient, defaultIngredient, ['weight'])}
                </span>
              )}
            </td>
            <td className="recipe-ingredient-column-preparation">
              <span className="recipe-ingredient-preparation-text">{preparationText}</span>
              {portionBreakdown && preparationText && (
                <span className="recipe-reader-mobile-preparation-comma">,</span>
              )}
              {portionBreakdown && (
                <span className="recipe-ingredient-portion-note recipe-ingredient-portion-note-divided recipe-reader-mobile-divide-note">
                  <span className="recipe-ingredient-portion-label">divide</span>{' '}
                  <span className="recipe-ingredient-portion-values">{portionBreakdown}</span>
                </span>
              )}
            </td>
            {hasDivisions && (
              <td className="recipe-ingredient-column-divide">
                {portionBreakdown && (
                  <>
                    <span className="recipe-ingredient-portion-label">divided</span>{' '}
                    {portionBreakdown}
                  </>
                )}
              </td>
            )}
          </tr>
        );
      }

      return (
        <li data-checked={cookMode && checked ? 'true' : undefined} key={ingredient.id}>
          {cookMode && renderIngredientCheck(ingredient)}
          <span className="recipe-ingredient-name">
            <span className="recipe-ingredient-primary">
              {parts.measurements.length > 0 && (
                <>{renderPortions(ingredient, displayIngredient, defaultIngredient)} </>
              )}
              {parts.specifics && `${parts.specifics} `}
              {renderRecipeIngredientName(ingredient, parts.name)}
              {parts.unmeasuredPhrase && ` ${parts.unmeasuredPhrase}`}
            </span>
            {(parts.size || parts.preparation) && (
              <span className="recipe-ingredient-continuation-separator">, </span>
            )}
            {(parts.size || parts.preparation || portionBreakdown || parts.alternateNote) && (
              <span
                className={`recipe-ingredient-continuation${
                  parts.size || parts.preparation
                    ? ' recipe-ingredient-continuation-has-preparation'
                    : ''
                }`}
              >
                {(parts.size || parts.preparation) && (
                  <span className="recipe-ingredient-preparation">
                    {[parts.preparation, parts.size].filter(Boolean).join(' ')}
                  </span>
                )}
                {portionBreakdown && (
                  <span className="recipe-ingredient-portion-note">
                    <span className="recipe-ingredient-portion-separator">, </span>
                    <span className="recipe-ingredient-portion-label">divided</span>{' '}
                    {portionBreakdown}
                  </span>
                )}
                {parts.alternateNote && (
                  <>
                    {' '}
                    <span className="recipe-reader-alternative-note">({parts.alternateNote})</span>
                  </>
                )}
              </span>
            )}
          </span>
        </li>
      );
    });
  }

  const hasDivisions = ingredients.some((ingredient) => ingredient.portion_one_ratio != null);

  function renderIngredientGroups() {
    if (ingredientGroups.length <= 1) {
      return renderIngredientRows();
    }
    return ingredientGroups.flatMap(({ set, ingredients: groupIngredients }) => [
      presentation === 'ingredient_first' ? (
        <tr className="recipe-ingredient-set-divider" key={`set-${set.id}`}>
          <th colSpan={5 + Number(cookMode) + Number(hasDivisions)} scope="rowgroup">
            <h3>{set.label}</h3>
          </th>
        </tr>
      ) : (
        <li className="recipe-ingredient-set-divider" key={`set-${set.id}`}>
          <h3>{set.label}</h3>
        </li>
      ),
      ...renderIngredientRows(groupIngredients),
    ]);
  }

  const wakeStatusMessage =
    wakeStatus === 'unavailable'
      ? 'Screen may turn off because wake lock is not supported.'
      : wakeStatus === 'failed'
        ? 'Screen may turn off because wake lock could not be acquired.'
        : wakeStatus === 'released'
          ? 'Screen may turn off because the wake lock was released.'
          : '';
  const presentationIndex = presentationOptions.findIndex(
    (option) => option.value === presentation,
  );
  const currentPresentation =
    presentationOptions.find((option) => option.value === presentation) ?? presentationOptions[0];
  const nextPresentation =
    presentationOptions[(presentationIndex + 1) % presentationOptions.length] ??
    presentationOptions[0];
  const sortIndex = sortOptions.findIndex((option) => option.value === sortMode);
  const currentSort = sortOptions.find((option) => option.value === sortMode) ?? sortOptions[0];
  const nextSort = sortOptions[(sortIndex + 1) % sortOptions.length] ?? sortOptions[0];
  const PresentationIcon = currentPresentation.Icon;
  const SortIcon = currentSort.Icon;
  const DirectionIcon = sortDirection === 'ascending' ? ArrowUp : ArrowDown;
  const hasSortDirection = sortMode === 'alphabetical' || sortMode === 'size';
  const ingredientHeaderClass = hasDivisions ? ' visually-hidden' : '';
  const presentationSummary = presentation === 'ingredient_first' ? 'first' : 'standard';
  const ingredientFirstTableClasses = [
    'recipe-ingredient-table',
    'recipe-ingredient-first-table',
    cookMode ? 'recipe-ingredient-first-table-cook-mode' : '',
    ingredientFirstColumnPresence.volume ? '' : 'recipe-ingredient-first-table-hide-volume-mobile',
    ingredientFirstColumnPresence.weight ? '' : 'recipe-ingredient-first-table-hide-weight-mobile',
    ingredientFirstColumnPresence.preparation
      ? ''
      : 'recipe-ingredient-first-table-hide-preparation-mobile',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`recipe-reading-layout recipe-reading-${presentation}${instructions ? '' : ' recipe-reading-single'}`}
    >
      <section aria-labelledby="ingredients-title" className="recipe-detail-section">
        <div className="recipe-reader-heading">
          <div className="recipe-reader-heading-main">
            <div className="recipe-reader-title">
              <h2 id="ingredients-title">Ingredients</h2>
              <p className="recipe-reader-subtitle">
                {presentationSummary}, {currentSort.label.toLocaleLowerCase()}
                {wakeStatus === 'active' ? ', screen lock on' : ''}
              </p>
            </div>
            <div className="recipe-reader-controls recipe-screen-only">
              <button
                aria-hidden={!hasSortDirection}
                aria-label={`Sort ${sortDirection}`}
                aria-pressed={sortDirection === 'descending'}
                className="recipe-secondary-button recipe-detail-action recipe-icon-action recipe-reader-icon-button recipe-sort-direction"
                disabled={!hasSortDirection}
                style={{ visibility: hasSortDirection ? 'visible' : 'hidden' }}
                title={`Sort ${sortDirection}; activate to reverse`}
                type="button"
                onClick={() =>
                  setSortDirection((current) =>
                    current === 'ascending' ? 'descending' : 'ascending',
                  )
                }
              >
                <DirectionIcon aria-hidden="true" size={18} strokeWidth={1.9} />
              </button>
              <button
                aria-label={`Sort ingredients: ${currentSort.label}. Activate for ${nextSort.label}.`}
                className="recipe-secondary-button recipe-detail-action recipe-icon-action recipe-reader-icon-button"
                title={`Sort: ${currentSort.label}; next ${nextSort.label}`}
                type="button"
                onClick={() => setSortMode(nextSort.value)}
              >
                <SortIcon aria-hidden="true" size={16} strokeWidth={2} />
              </button>
              <button
                aria-label={`Ingredient view: ${currentPresentation.label}. Activate for ${nextPresentation.label}.`}
                className="recipe-secondary-button recipe-detail-action recipe-icon-action recipe-reader-icon-button"
                title={`Ingredient view: ${currentPresentation.label}; next ${nextPresentation.label}`}
                type="button"
                onClick={() => setPresentation(nextPresentation.value)}
              >
                <PresentationIcon aria-hidden="true" size={16} strokeWidth={2} />
              </button>
              <ReaderScaleButton serves={serves} />
              <button
                aria-checked={cookMode}
                aria-label="Cook mode"
                className="recipe-secondary-button recipe-detail-action recipe-icon-action recipe-reader-icon-button recipe-cook-toggle"
                role="switch"
                title={cookMode ? 'Exit Cook mode' : 'Enter Cook mode'}
                type="button"
                onClick={() => {
                  if (cookMode) {
                    setCookMode(false);
                    setCheckedIngredients({});
                    setWakeStatus('');
                  } else {
                    setCookMode(true);
                  }
                }}
              >
                <span aria-hidden="true" className="recipe-cook-toggle-icon">
                  <Laptop size={18} strokeWidth={2} />
                  <LockKeyhole className="recipe-cook-toggle-lock" size={10} strokeWidth={2.4} />
                </span>
              </button>
              {wakeStatusMessage && (
                <p aria-live="polite" className="recipe-cook-status" role="status">
                  <span>{wakeStatusMessage}</span>
                  <button
                    aria-label="Dismiss screen lock warning"
                    className="recipe-cook-status-dismiss"
                    title="Dismiss warning"
                    type="button"
                    onClick={() => setWakeStatus('')}
                  >
                    <X aria-hidden="true" size={15} />
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
        {presentation === 'ingredient_first' ? (
          <section
            aria-label="Recipe ingredients"
            className="recipe-ingredient-first-table-scroll"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need a tab stop to scroll this region.
            tabIndex={0}
          >
            <table aria-label="Recipe ingredients" className={ingredientFirstTableClasses}>
              <colgroup>
                {cookMode && <col className="recipe-cook-checkbox-column" />}
                <col className="recipe-ingredient-column-ingredient" />
                <col className="recipe-ingredient-column-volume" />
                <col className="recipe-ingredient-column-weight" />
                <col className="recipe-ingredient-column-amount-mobile" />
                <col className="recipe-ingredient-column-preparation" />
                {hasDivisions && <col className="recipe-ingredient-column-divide" />}
              </colgroup>
              <thead className="visually-hidden">
                <tr>
                  {cookMode && (
                    <td
                      aria-hidden="true"
                      className={`recipe-cook-checkbox-heading${ingredientHeaderClass}`}
                    />
                  )}
                  <th
                    className={`recipe-ingredient-column-ingredient${ingredientHeaderClass}`}
                    scope="col"
                  >
                    Ingredient
                  </th>
                  <th
                    className={`recipe-ingredient-column-volume${ingredientHeaderClass}`}
                    scope="col"
                  >
                    <span className="recipe-reader-label-desktop">Volume</span>
                    <span className="recipe-reader-label-mobile">Vol</span>
                  </th>
                  <th
                    className={`recipe-ingredient-column-weight${ingredientHeaderClass}`}
                    scope="col"
                  >
                    <span className="recipe-reader-label-desktop">Weight</span>
                    <span className="recipe-reader-label-mobile">Wt</span>
                  </th>
                  <th
                    className={`recipe-ingredient-column-amount-mobile${ingredientHeaderClass}`}
                    scope="col"
                  >
                    Amount
                  </th>
                  <th
                    className={`recipe-ingredient-column-preparation${ingredientHeaderClass}`}
                    scope="col"
                  >
                    <span className="recipe-reader-label-desktop">Preparation</span>
                    <span className="recipe-reader-label-mobile">Prep</span>
                  </th>
                  {hasDivisions && (
                    <th
                      className="recipe-ingredient-column-divide recipe-ingredient-column-divide-header"
                      scope="col"
                    >
                      divided
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>{renderIngredientGroups()}</tbody>
            </table>
          </section>
        ) : (
          <ol className="recipe-ingredient-list" ref={standardIngredientListRef}>
            {renderIngredientGroups()}
          </ol>
        )}
      </section>
      {instructions}
    </div>
  );
}
