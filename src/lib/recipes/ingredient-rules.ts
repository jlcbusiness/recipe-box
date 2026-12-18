import { parseNumericInput, rationalToNumber } from '../numeric-expression';
import {
  formatQuantity,
  formatQuantityRange,
  type MeasurementDraft,
  type MeasurementPayload,
  type MeasurementType,
  parseQuantityInput,
  parseScalarQuantityInput,
  serializeMeasurements,
  volumeUnits,
  weightUnits,
} from './measurement-rules';
import type { NutritionBasis, NutritionFieldOverrides } from './nutrition-rules';

export type IngredientRowDraft = {
  id: string;
  ingredientSetId: string;
  ingredientId: string | null;
  ingredientName: string;
  linkedRecipeId?: string | null;
  linkedRecipeName?: string | null;
  isMain: boolean;
  detail: string;
  alternateNote?: string;
  preparation: string;
  measurements: MeasurementDraft[];
  portionOneRatio?: number | null;
  portionOneAmount?: string;
  portionMeasurementType?: MeasurementType;
  sizeValue?: string;
  sizeUnit?: string;
  nutritionServingSizeOverride?: NutritionBasis | null;
  nutritionOverrides?: NutritionFieldOverrides;
};

export type IngredientRowPayload = {
  recipe_ingredient_id: string;
  ingredient_set_id: string;
  ingredient_id: string | null;
  ingredient_name: string | null;
  linked_recipe_id: string | null;
  linked_recipe_name: string | null;
  is_main: boolean;
  detail: string;
  alternate_note: string;
  preparation: string;
  portion_one_ratio: number | null;
  size_value: number | null;
  size_unit: 'in' | 'cm' | null;
  nutrition_serving_size_override: NutritionBasis | null;
  nutrition_overrides: NutritionFieldOverrides;
  measurements: MeasurementPayload[];
};

export type IngredientDisplayInput = {
  ingredient_name: string;
  detail: string;
  alternate_note?: string;
  preparation: string;
  portion_one_ratio?: number | null;
  size_value?: number | null;
  size_unit?: 'in' | 'cm' | null;
  measurements?: {
    measurement_type: MeasurementType;
    amount_min: number | null;
    amount_max: number | null;
    unit_code: string | null;
    picklist_value: string | null;
    amount_is_a?: boolean;
    density_derived?: boolean;
  }[];
};

export type IngredientDisplayParts = {
  name: string;
  specifics: string | null;
  alternateNote: string | null;
  amount: string;
  measurements: {
    quantity: string;
    unitLabel: string | null;
    measurementType: MeasurementType;
    unitCode: string | null;
  }[];
  unmeasuredPhrase: string | null;
  preparation: string | null;
  size: string | null;
};

export type IngredientDisplayOptions = {
  aliasPinch?: boolean;
  includeInformalOf?: boolean;
  lowercaseMultiwordName?: boolean;
};

export function isSizePreparation(preparation: string): boolean {
  return ['cubed', 'diced', 'sliced'].includes(preparation.trim().toLocaleLowerCase());
}

export function parseIngredientSizeValue(value: string, unit: string): number | null {
  const normalized = value.trim();
  if (unit !== 'in' && unit !== 'cm') {
    return null;
  }
  const parsed = parseNumericInput(
    normalized,
    (literal) => {
      const decimal = /^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(literal);
      const fraction = /^(?:\d+\/\d+|\d+\s+\d+\/\d+)$/u.test(literal);
      if (!(unit === 'in' ? decimal || fraction : decimal)) {
        return null;
      }
      const quantity = parseQuantityInput(literal);
      return quantity?.maximum === null ? quantity.minimum : null;
    },
    rationalToNumber,
  );
  return parsed !== null && parsed > 0 ? parsed : null;
}

export function normalizeLegacyDividedPreparation(
  preparation: string,
  portionOneRatio: number | null,
): string {
  return preparation.trim().toLocaleLowerCase() === 'divided' && portionOneRatio != null
    ? ''
    : preparation;
}

export function getPortionMeasurementType(
  measurements: readonly Pick<
    MeasurementPayload,
    'measurement_type' | 'amount_min' | 'amount_max'
  >[],
  preferredType?: MeasurementType,
): MeasurementType | undefined {
  const types = ['volume', 'weight', 'count', 'informal'] as const;
  const hasScalarAmount = (type: (typeof types)[number]) =>
    measurements.some(
      (measurement) =>
        measurement.measurement_type === type &&
        measurement.amount_min !== null &&
        measurement.amount_max === null,
    );

  return (
    types.find((type) => type === preferredType && hasScalarAmount(type)) ??
    types.find(hasScalarAmount)
  );
}

export function getPortionRatio(firstAmount: number, total: number): number | null {
  if (
    !Number.isFinite(firstAmount) ||
    !Number.isFinite(total) ||
    firstAmount <= 0 ||
    total <= 0 ||
    firstAmount >= total
  ) {
    return null;
  }
  return firstAmount / total;
}

export function allocatePortions(total: number, firstRatio: number): [number, number] | null {
  if (
    !Number.isFinite(total) ||
    !Number.isFinite(firstRatio) ||
    total <= 0 ||
    firstRatio <= 0 ||
    firstRatio >= 1
  ) {
    return null;
  }
  const firstAmount = total * firstRatio;
  const secondAmount = total - firstAmount;
  return firstAmount > 0 && secondAmount > 0 ? [firstAmount, secondAmount] : null;
}

export function getIngredientDisplayInputForPortion(
  ingredient: IngredientDisplayInput,
  portionRatio: number | null | undefined,
  portionOrdinal: 1 | 2,
): IngredientDisplayInput {
  if (portionRatio == null) {
    return ingredient;
  }

  return {
    ...ingredient,
    measurements: ingredient.measurements?.map((measurement) => {
      if (measurement.amount_min === null || measurement.amount_max !== null) {
        return measurement;
      }
      const portions = allocatePortions(measurement.amount_min, portionRatio);
      return portions ? { ...measurement, amount_min: portions[portionOrdinal - 1] } : measurement;
    }),
  };
}

export function validatePortionMeasurements(
  measurements: readonly Pick<
    MeasurementPayload,
    'measurement_type' | 'amount_min' | 'amount_max'
  >[],
  firstRatio: number,
): string | null {
  if (!Number.isFinite(firstRatio) || firstRatio <= 0 || firstRatio >= 1) {
    return 'Enter a first portion greater than zero and less than the total.';
  }
  if (
    measurements.length === 0 ||
    measurements.some(
      (measurement) =>
        !['volume', 'weight', 'count', 'informal'].includes(measurement.measurement_type) ||
        measurement.amount_min === null ||
        measurement.amount_max !== null,
    )
  ) {
    return 'Only scalar Unit, Count, and Things amounts can be divided.';
  }
  return null;
}

export function validateIngredientRowUniqueness(
  rows: readonly {
    ingredientSetId: string;
    ingredientId: string | null;
    ingredientName: string;
    linkedRecipeId?: string | null;
    linkedRecipeName?: string | null;
    detail: string;
  }[],
): string | null {
  const seen = new Set<string>();
  for (const row of rows) {
    const linkedRecipeId = row.linkedRecipeId?.trim();
    const linkedRecipeName = row.linkedRecipeName?.trim();
    const identity = linkedRecipeId
      ? `recipe:${linkedRecipeId.toLocaleLowerCase()}`
      : linkedRecipeName
        ? `recipe-name:${linkedRecipeName.normalize('NFKC').toLocaleLowerCase('en-US')}`
        : row.ingredientId
          ? `id:${row.ingredientId.toLocaleLowerCase()}`
          : `name:${row.ingredientName.trim().normalize('NFKC').toLocaleLowerCase('en-US')}`;
    if (identity === 'name:') {
      continue;
    }
    const detail = row.detail.trim().normalize('NFKC').toLocaleLowerCase('en-US');
    const key = JSON.stringify([row.ingredientSetId.toLocaleLowerCase(), identity, detail]);
    if (seen.has(key)) {
      return 'An ingredient with the same name and detail can appear only once in each section.';
    }
    seen.add(key);
  }
  return null;
}

export function validateIngredientSize(
  preparation: string,
  sizeValue: string,
  sizeUnit: string,
): string | null {
  const value = sizeValue.trim();
  const unit = sizeUnit.trim();
  if (!value) {
    return null;
  }
  if (!isSizePreparation(preparation)) {
    return 'Size is available only when Preparation is cubed, diced, or sliced.';
  }
  if (!['in', 'cm'].includes(unit)) {
    return 'Enter a positive Size in inches or centimeters.';
  }
  if (parseIngredientSizeValue(value, unit) === null) {
    return unit === 'in'
      ? 'Enter a positive decimal, fraction, or mixed number Size.'
      : 'Enter a positive decimal Size.';
  }
  return null;
}

export function isEmptyIngredientRow(row: IngredientRowDraft): boolean {
  return (
    !row.ingredientId &&
    !row.linkedRecipeId &&
    !row.linkedRecipeName?.trim() &&
    !row.ingredientName.trim() &&
    !row.isMain &&
    !row.detail.trim() &&
    !row.alternateNote?.trim() &&
    !row.preparation.trim() &&
    row.portionOneRatio == null &&
    row.portionOneAmount === undefined &&
    !row.sizeValue?.trim() &&
    !row.sizeUnit?.trim() &&
    row.measurements.length === 0
  );
}

export function ensureTrailingIngredientRow(
  rows: IngredientRowDraft[],
  createEmptyRow: () => IngredientRowDraft,
): IngredientRowDraft[] {
  const trailingEmptyRow = rows.findLast(isEmptyIngredientRow);
  const populatedRows = rows.filter((row) => !isEmptyIngredientRow(row));
  return [...populatedRows, trailingEmptyRow ?? createEmptyRow()];
}

function lowercaseFirst(value: string): string {
  return value ? `${value[0].toLocaleLowerCase()}${value.slice(1)}` : '';
}

function pluralizeUnit(value: string): string {
  const displayValue = lowercaseFirst(value.trim());
  const words = [...displayValue.matchAll(/\p{L}+/gu)];
  const ofIndex = words.findIndex((match) => match[0].toLocaleLowerCase() === 'of');
  const wordMatch = words[ofIndex > 0 ? ofIndex - 1 : words.length - 1];
  if (!wordMatch) {
    return displayValue;
  }

  const word = wordMatch[0];
  const lowerWord = word.toLocaleLowerCase();
  let plural: string;
  if (/(?:s|x|z|ch|sh)$/u.test(lowerWord)) {
    plural = `${word}es`;
  } else if (/[^aeiou]y$/u.test(lowerWord)) {
    plural = `${word.slice(0, -1)}ies`;
  } else {
    plural = `${word}s`;
  }

  const start = wordMatch.index;
  return `${displayValue.slice(0, start)}${plural}${displayValue.slice(start + word.length)}`;
}

export function getIngredientDisplayParts(
  ingredient: IngredientDisplayInput,
  options: IngredientDisplayOptions = {},
): IngredientDisplayParts {
  const name = ingredient.ingredient_name.trim();
  const detail = ingredient.detail.trim();
  const alternateNote = ingredient.alternate_note?.trim() ?? '';
  const rawPreparation = ingredient.preparation.trim();
  const preparation = rawPreparation.toLocaleLowerCase() === 'divided' ? '' : rawPreparation;
  const size =
    ingredient.size_value != null && ingredient.size_unit
      ? `${formatQuantity(ingredient.size_value, ingredient.size_unit === 'cm' ? 'metric' : 'us_customary')}${ingredient.size_unit === 'in' ? '"' : ' cm'}`
      : null;
  const displayName =
    options.lowercaseMultiwordName && /\s/u.test(name)
      ? name.toLocaleLowerCase()
      : /^[\p{Lu}][\p{Ll}]+$/u.test(name)
        ? lowercaseFirst(name)
        : name;
  const displayedMeasurements = [...(ingredient.measurements ?? [])]
    .filter((measurement) => measurement.measurement_type !== 'unmeasured')
    .sort((left, right) => {
      const order: Record<MeasurementType, number> = {
        volume: 0,
        weight: 1,
        count: 2,
        informal: 3,
        unmeasured: 4,
      };
      return order[left.measurement_type] - order[right.measurement_type];
    })
    .flatMap((measurement) => {
      if (measurement.amount_min === null) {
        return [];
      }
      const unitCode = measurement.unit_code;
      const unit =
        measurement.measurement_type === 'volume'
          ? volumeUnits.find((option) => option.code === unitCode)
          : measurement.measurement_type === 'weight'
            ? weightUnits.find((option) => option.code === unitCode)
            : undefined;
      const isPinch =
        options.aliasPinch === true &&
        measurement.measurement_type === 'volume' &&
        unitCode === 'tsp' &&
        measurement.amount_max === null &&
        measurement.amount_min > 1 / 32 &&
        measurement.amount_min < 3 / 32;
      const quantityIsArticle =
        measurement.measurement_type === 'informal' &&
        measurement.amount_is_a === true &&
        measurement.amount_min === 1 &&
        measurement.amount_max === null;
      const quantity = isPinch
        ? ''
        : quantityIsArticle
          ? 'a'
          : formatQuantityRange(
              measurement.amount_min,
              measurement.amount_max,
              unit?.system,
              unitCode ?? undefined,
            );
      const unitLabel = isPinch ? 'pinch' : (unit?.abbreviation ?? measurement.picklist_value);
      const unitText = isPinch
        ? 'pinch'
        : unitLabel && measurement.measurement_type === 'informal'
          ? (measurement.amount_max ?? measurement.amount_min) > 1
            ? pluralizeUnit(unitLabel)
            : lowercaseFirst(unitLabel)
          : unitLabel &&
              measurement.measurement_type === 'volume' &&
              unitCode === 'cup' &&
              (measurement.amount_max ?? measurement.amount_min) > 1
            ? 'cups'
            : unitLabel
              ? (unit?.abbreviation ?? lowercaseFirst(unitLabel))
              : '';
      const displayUnitText =
        measurement.measurement_type === 'informal' && options.includeInformalOf === false
          ? unitText.replace(/\s*\bof\s*$/iu, '')
          : unitText;
      const composedUnitText =
        measurement.measurement_type === 'informal' &&
        displayUnitText &&
        options.includeInformalOf !== false &&
        !/\bof\b/iu.test(displayUnitText)
          ? `${displayUnitText} of`
          : displayUnitText;
      return [
        {
          quantity,
          unitLabel: composedUnitText || null,
          measurementType: measurement.measurement_type,
          unitCode,
        },
      ];
    });
  const amountText = displayedMeasurements
    .map(({ quantity, unitLabel }) => [quantity, unitLabel].filter(Boolean).join(' '))
    .join(' / ');
  const unmeasuredPhrase = (ingredient.measurements ?? []).find(
    (measurement) => measurement.measurement_type === 'unmeasured',
  )?.picklist_value;
  return {
    name: displayName,
    specifics: detail ? detail.toLocaleLowerCase() : null,
    alternateNote: alternateNote || null,
    amount: amountText,
    measurements: displayedMeasurements,
    unmeasuredPhrase: unmeasuredPhrase ? lowercaseFirst(unmeasuredPhrase.trim()) : null,
    preparation: preparation ? lowercaseFirst(preparation) : null,
    size,
  };
}

export function getPortionDisplayAmounts(
  measurements: IngredientDisplayInput['measurements'],
  firstRatio: number,
  measurementType: MeasurementType,
): [string, string] | null {
  const measurement = measurements?.find((item) => item.measurement_type === measurementType);
  if (!measurement || measurement.amount_min === null || measurement.amount_max !== null) {
    return null;
  }
  const portions = allocatePortions(measurement.amount_min, firstRatio);
  if (!portions) {
    return null;
  }
  return portions.map(
    (amount) =>
      getIngredientDisplayParts({
        ingredient_name: '',
        detail: '',
        preparation: '',
        measurements: [{ ...measurement, amount_min: amount, amount_max: null }],
      }).amount,
  ) as [string, string];
}

export function formatIngredientDisplay(ingredient: IngredientDisplayInput): string {
  const parts = getIngredientDisplayParts(ingredient);
  const mainText = [parts.specifics, parts.name].filter(Boolean).join(' ');
  const measuredText = [parts.amount, mainText].filter(Boolean).join(' ');
  const qualifiedText = parts.alternateNote
    ? `${measuredText} (${parts.alternateNote})`
    : measuredText;
  const displayText = parts.unmeasuredPhrase
    ? `${qualifiedText} ${parts.unmeasuredPhrase}`
    : qualifiedText;
  const preparationText = [parts.preparation, parts.size].filter(Boolean).join(' ');
  return preparationText ? `${displayText}, ${preparationText}` : displayText;
}

export function moveIngredientRow(
  rows: IngredientRowDraft[],
  rowId: string,
  direction: 'up' | 'down',
): IngredientRowDraft[] {
  const index = rows.findIndex((row) => row.id === rowId);
  const sourceRow = rows[index];
  if (index < 0 || !sourceRow || isEmptyIngredientRow(sourceRow)) {
    return rows;
  }

  const directionStep = direction === 'up' ? -1 : 1;
  let targetIndex = index + directionStep;
  while (targetIndex >= 0 && targetIndex < rows.length) {
    const candidate = rows[targetIndex];
    if (
      candidate &&
      (!isEmptyIngredientRow(candidate) || candidate.ingredientSetId !== sourceRow.ingredientSetId)
    ) {
      break;
    }
    targetIndex += directionStep;
  }
  const targetRow = rows[targetIndex];
  if (!targetRow) {
    return rows;
  }

  const movedRows = [...rows];
  const [movingRow] = movedRows.splice(index, 1);
  if (!movingRow) {
    return rows;
  }
  const remainingTargetIndex = movedRows.findIndex((row) => row.id === targetRow.id);
  const insertionIndex = direction === 'up' ? remainingTargetIndex : remainingTargetIndex + 1;
  movedRows.splice(insertionIndex, 0, {
    ...movingRow,
    ingredientSetId: targetRow.ingredientSetId,
  });
  return movedRows;
}

export function moveIngredientRowTo(
  rows: IngredientRowDraft[],
  rowId: string,
  targetRowId: string,
  insertBeforeTarget = false,
): IngredientRowDraft[] {
  const sourceIndex = rows.findIndex((row) => row.id === rowId);
  const targetIndex = rows.findIndex((row) => row.id === targetRowId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) {
    return rows;
  }

  const movedRows = [...rows];
  const [movingRow] = movedRows.splice(sourceIndex, 1);
  const targetRow = rows[targetIndex];
  if (!movingRow || !targetRow) {
    return rows;
  }
  const targetPosition = movedRows.findIndex((row) => row.id === targetRowId);
  const insertionIndex =
    insertBeforeTarget || isEmptyIngredientRow(targetRow) ? targetPosition : targetIndex;
  movedRows.splice(insertionIndex, 0, {
    ...movingRow,
    ingredientSetId: targetRow.ingredientSetId,
  });
  return movedRows;
}

export function serializeIngredientRows(rows: IngredientRowDraft[]): IngredientRowPayload[] {
  const uniquenessError = validateIngredientRowUniqueness(rows);
  if (uniquenessError) {
    throw new Error(uniquenessError);
  }

  const payload: IngredientRowPayload[] = [];

  for (const row of rows) {
    const ingredientName = row.ingredientName.trim();
    const linkedRecipeId = row.linkedRecipeId?.trim() || null;
    const linkedRecipeName = row.linkedRecipeName?.trim() || null;
    const detail = row.detail.trim();
    const alternateNote = row.alternateNote?.trim() ?? '';
    const preparation = row.preparation.trim();
    const measurements = serializeMeasurements(row.measurements);
    let portionOneRatio = row.portionOneRatio ?? null;
    const hasPortionAmount = Boolean(row.portionOneAmount?.trim());
    const sizeValue = row.sizeValue?.trim() ?? '';
    const sizeUnit = sizeValue ? (row.sizeUnit?.trim() ?? '') : '';

    if (row.portionOneAmount !== undefined) {
      const firstAmount = hasPortionAmount
        ? parseScalarQuantityInput(row.portionOneAmount ?? '')
        : null;
      const measurement = measurements.find(
        (item) => item.measurement_type === row.portionMeasurementType,
      );
      portionOneRatio =
        firstAmount &&
        firstAmount.maximum === null &&
        measurement?.amount_min !== null &&
        measurement?.amount_min !== undefined
          ? getPortionRatio(firstAmount.minimum, measurement.amount_min)
          : null;
    }

    if (hasPortionAmount && portionOneRatio === null) {
      throw new Error('Enter a first portion greater than zero and less than the total.');
    }

    if (portionOneRatio !== null) {
      const divisionError = validatePortionMeasurements(measurements, portionOneRatio);
      if (divisionError) {
        throw new Error(divisionError);
      }
    }
    if (preparation.toLocaleLowerCase() === 'divided' && portionOneRatio === null) {
      const divisionError = validatePortionMeasurements(measurements, 0.5);
      throw new Error(
        divisionError ?? 'Enter a first portion greater than zero and less than the total.',
      );
    }
    const sizeError = validateIngredientSize(preparation, sizeValue, sizeUnit);
    if (sizeError) {
      throw new Error(sizeError);
    }

    if (linkedRecipeId && !linkedRecipeName) {
      throw new Error('Choose a recipe for each linked ingredient row.');
    }
    if (linkedRecipeName && row.ingredientId) {
      throw new Error('A row cannot be both an ingredient and a recipe.');
    }
    if (!row.ingredientId && !ingredientName && !linkedRecipeName) {
      if (
        row.isMain ||
        detail ||
        alternateNote ||
        preparation ||
        portionOneRatio !== null ||
        sizeValue ||
        sizeUnit ||
        measurements.length > 0
      ) {
        throw new Error('Choose an ingredient for each edited row.');
      }
      continue;
    }

    payload.push({
      recipe_ingredient_id: row.id,
      ingredient_set_id: row.ingredientSetId,
      ingredient_id: row.ingredientId,
      ingredient_name: row.ingredientId || linkedRecipeName ? null : ingredientName,
      linked_recipe_id: linkedRecipeId,
      linked_recipe_name: linkedRecipeName,
      is_main: row.isMain,
      detail,
      alternate_note: alternateNote,
      preparation,
      portion_one_ratio: portionOneRatio,
      size_value: sizeValue ? parseIngredientSizeValue(sizeValue, sizeUnit) : null,
      size_unit: sizeUnit ? (sizeUnit as 'in' | 'cm') : null,
      nutrition_serving_size_override: row.nutritionServingSizeOverride ?? null,
      nutrition_overrides: row.nutritionOverrides ?? {},
      measurements,
    });
  }

  return payload;
}
