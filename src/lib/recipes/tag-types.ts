export const tagSetOptions = [
  { type: 'food_type', label: 'Food Type', borderPattern: 'dashed' },
  { type: 'meal_type', label: 'Meal Type', borderPattern: 'dot' },
  { type: 'cuisine', label: 'Cuisine', borderPattern: 'solid' },
] as const;

export type TagSetType = (typeof tagSetOptions)[number]['type'];
export type TagType = 'ordinary' | TagSetType;

const tagDisplayOrder: Record<TagType, number> = {
  cuisine: 0,
  food_type: 1,
  meal_type: 2,
  ordinary: 3,
};

export function sortTagsForDisplay<T extends { tag_type: TagType }>(tags: readonly T[]): T[] {
  return [...tags].sort(
    (left, right) => tagDisplayOrder[left.tag_type] - tagDisplayOrder[right.tag_type],
  );
}

export function isTagSetType(value: string): value is TagSetType {
  return tagSetOptions.some((option) => option.type === value);
}

export function isTagType(value: string): value is TagType {
  return value === 'ordinary' || isTagSetType(value);
}

export function getTagSetLabel(type: TagSetType): string {
  return tagSetOptions.find((option) => option.type === type)?.label ?? type;
}
