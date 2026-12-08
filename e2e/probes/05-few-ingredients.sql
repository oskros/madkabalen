-- Visible dishes with no ingredients or fewer than 3 lines. The grocery list for them is empty or
-- incomplete, and diet filters judge them on almost nothing.
select r.id, r.name, r.source_host as host,
       format('%s lines: %s', jsonb_array_length(coalesce(r.ingredients, '[]')), left(coalesce(r.ingredients, '[]')::text, 120)) as detail
from recipes r
where not r.hidden
  and r.meal_type in ('main', 'side')
  and jsonb_array_length(coalesce(r.ingredients, '[]')) < 3
