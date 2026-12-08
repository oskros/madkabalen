-- Ingredient lines with no ingredient_aliases row. The diet rules (Kost, Spiser ikke, allergies, umbrellas) only
-- see lines that resolve to an ingredient, so an unmapped "800 g svinekød" lets the dish through for a family
-- that does not eat pork. Expected 0 per site; ingredient_gaps.py maps new lines after a scrape.
select r.id, r.name, r.source_host as host,
       format('%s unmapped: %s', count(*), left(min(e.v ->> 'item'), 80)) as detail
from recipes r
cross join lateral jsonb_array_elements(case when jsonb_typeof(r.ingredients) = 'array' then r.ingredients else '[]' end) e(v)
where not r.hidden
  and coalesce(trim(e.v ->> 'item'), '') <> ''
  and not exists (select 1 from ingredient_aliases a where a.alias = lower(trim(e.v ->> 'item')))
group by r.id, r.name, r.source_host
