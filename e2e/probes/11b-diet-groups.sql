-- Dishes whose main protein is meat or fish while the food groups the diet rules read do not include
-- it. A family that does not eat that group (Kost, Spiser ikke, allergies) can still be offered them
-- in plans, shelves and Sous.
select b.id, b.name, b.source_host as host,
       format('main protein %s, food groups {%s}', b.main_protein, array_to_string(b.food_groups, ', ')) as detail
from recipe_browse b
join recipes r on r.id = b.id
where not r.hidden
  and b.meal_type in ('main', 'side')
  and (
    (b.main_protein = 'red_meat' and not 'red_meat' = any(b.food_groups))
    or (b.main_protein = 'pork' and not 'pork' = any(b.food_groups))
    or (b.main_protein = 'poultry' and not 'poultry' = any(b.food_groups))
    or (b.main_protein = 'fish' and not b.food_groups && array['fish', 'shellfish'])
  )
