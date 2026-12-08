-- Visible recipes that share a name (ignoring case, punctuation and a serving count) and the same
-- ingredient set, whether on one site or across sites. A plan or a shelf can show both.
with norm as (
  select r.id, r.name, r.source_host,
         regexp_replace(lower(regexp_replace(r.name, '\s*\(\d+(\s*-\s*\d+)?\s*pers\.?\)\s*$', '', 'i')), '[^a-zæøå0-9]+', '', 'g') as key,
         f.ingredient_names
  from recipes r join recipe_facts f on f.id = r.id
  where not r.hidden
)
select min(id) as id, min(name) as name, string_agg(distinct source_host, ', ') as host,
       format('%s copies: %s', count(*), string_agg(id, ', ' order by id)) as detail
from norm
where key <> ''
group by key, ingredient_names
having count(*) > 1
