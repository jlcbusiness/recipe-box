// Representative cooking measures for the local fixture, not authoritative product data.
const rows = {
  Shallot: [1, 'tbsp', 10],
  Ginger: [1, 'tbsp', 6],
  'Lemon Zest': [1, 'tbsp', 6],
  Paprika: [1, 'tsp', 2.3],
  'Red Pepper Flakes': [1, 'tsp', 1.8],
  'Vegetable Stock': [1, 'cup', 240],
  Thyme: [1, 'tbsp', 2],
  Yogurt: [1, 'cup', 245],
  Honey: [1, 'tbsp', 21],
  'Lemon Juice': [1, 'tbsp', 15],
  'Olive Oil': [1, 'tbsp', 13.5],
  Parsley: [1, 'tbsp', 4],
  'Rice Vinegar': [1, 'tbsp', 15],
  'Sesame Seeds': [1, 'tbsp', 9],
};

export const SYNTHETIC_INGREDIENT_DENSITIES = new Map(
  Object.entries(rows).map(([name, [volumeAmount, volumeUnitCode, weightAmount]]) => [
    name.toLocaleLowerCase(),
    {
      volumeAmount,
      volumeUnitCode,
      weightAmount,
      weightUnitCode: 'g',
    },
  ]),
);
