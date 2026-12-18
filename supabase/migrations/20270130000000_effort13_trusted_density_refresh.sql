delete from public.recipe_ingredient_measurements as weight_measurement
using public.recipe_ingredients as recipe_ingredient
where weight_measurement.account_id = recipe_ingredient.account_id
  and weight_measurement.recipe_ingredient_id = recipe_ingredient.id
  and weight_measurement.measurement_type = 'weight'
  and exists (
    select 1
    from public.ingredient_densities as density
    where density.account_id = recipe_ingredient.account_id
      and density.ingredient_id = recipe_ingredient.ingredient_id
  )
  and exists (
    select 1
    from public.recipe_ingredient_measurements as volume_measurement
    where volume_measurement.account_id = recipe_ingredient.account_id
      and volume_measurement.recipe_ingredient_id = recipe_ingredient.id
      and volume_measurement.measurement_type = 'volume'
  );
