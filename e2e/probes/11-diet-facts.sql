-- Dish facts that contradict the ingredients. Vegetarian or vegan dishes with meat, fish, dairy or
-- egg among their resolved ingredients; a main protein of none while meat or fish is in it; a main
-- protein of meat or fish with none in it; and ingredients whose own flags contradict their category.
with resolved as (
  select r.id, r.name, r.source_host, r.main_protein, f.is_vegetarian, f.is_vegan, f.proteins,
         array_agg(distinct i.name) filter (where i.category in ('meat', 'fish')) as flesh,
         array_agg(distinct i.name) filter (where not i.is_vegan and i.category not in ('meat', 'fish')) as animal
  from recipes r
  join recipe_facts f on f.id = r.id
  cross join lateral jsonb_array_elements(coalesce(r.ingredients, '[]')) e
  join ingredient_aliases a on a.alias = lower(trim(e.value->>'item'))
  join ingredients i on i.name = a.ingredient_name
  where not r.hidden
  group by r.id, r.name, r.source_host, r.main_protein, f.is_vegetarian, f.is_vegan, f.proteins
)
select id, name, source_host as host,
       case
         when is_vegetarian and flesh is not null then 'vegetarian with ' || array_to_string(flesh, ', ')
         when is_vegan and animal is not null then 'vegan with ' || array_to_string(animal, ', ')
         when main_protein = 'none' and flesh is not null then 'main protein none with ' || array_to_string(flesh, ', ')
         else format('main protein %s, no meat or fish', main_protein)
       end as detail
from resolved
where (is_vegetarian and flesh is not null)
   or (is_vegan and animal is not null)
   or (main_protein = 'none' and flesh is not null)
   or (main_protein in ('pork', 'red_meat', 'poultry', 'fish') and flesh is null and cardinality(proteins) = 0)
union all
select 'ingredient:' || i.name, i.name, null,
       format('category %s but vegetarian=%s vegan=%s', i.category, i.is_vegetarian, i.is_vegan)
from ingredients i
where (i.category in ('meat', 'fish') and i.is_vegetarian)
   or (i.category in ('dairy', 'cheese', 'egg', 'meat', 'fish') and i.is_vegan)
   or (i.is_vegan and not i.is_vegetarian)
