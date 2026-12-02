export const opinionColorOptions = [
  { value: 'rose', label: 'Rose', color: '#8F2D59' },
  { value: 'red', label: 'Red', color: '#A52836' },
  { value: 'deep_red', label: 'Deep Red', color: '#7F1F2D' },
  { value: 'burnt_orange', label: 'Burnt Orange', color: '#984400' },
  { value: 'amber', label: 'Amber', color: '#805100' },
  { value: 'leaf_green', label: 'Leaf Green', color: '#2C653D' },
  { value: 'moss', label: 'Moss', color: '#4B6023' },
  { value: 'teal', label: 'Teal', color: '#00665D' },
  { value: 'sea_green', label: 'Sea Green', color: '#23634F' },
  { value: 'blue', label: 'Blue', color: '#285D8A' },
  { value: 'indigo', label: 'Indigo', color: '#3D4E85' },
  { value: 'violet', label: 'Violet', color: '#684482' },
  { value: 'plum', label: 'Plum', color: '#752C62' },
  { value: 'slate', label: 'Slate', color: '#555E68' },
  { value: 'charcoal', label: 'Charcoal', color: '#40464E' },
  { value: 'none', label: 'None', color: null },
] as const;

export type OpinionColorKey = Exclude<(typeof opinionColorOptions)[number]['value'], 'none'>;
export type OpinionColorChoice = OpinionColorKey | 'none';
export type OpinionColorCategory = 'verdict' | 'enthusiasm';

const colorKeys = new Set<string>(
  opinionColorOptions.filter((option) => option.value !== 'none').map((option) => option.value),
);

export function isOpinionColorKey(value: unknown): value is OpinionColorKey {
  return typeof value === 'string' && colorKeys.has(value);
}

export function isOpinionColorChoice(value: unknown): value is OpinionColorChoice {
  return value === 'none' || isOpinionColorKey(value);
}

export function isOpinionColorCategory(value: unknown): value is OpinionColorCategory {
  return value === 'verdict' || value === 'enthusiasm';
}

export function getOpinionColor(value: string | null | undefined): string | undefined {
  return opinionColorOptions.find((option) => option.value === value)?.color ?? undefined;
}

export function getOpinionColorLabel(value: OpinionColorKey | null): string {
  return value === null
    ? 'None'
    : (opinionColorOptions.find((option) => option.value === value)?.label ?? 'None');
}
