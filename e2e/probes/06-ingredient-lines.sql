-- Ingredient lines that will show oddly in the recipe and on the grocery list: HTML entities or
-- tags, placeholders like undefined/null/NaN, a lone number or unit, a zero amount, a dangling
-- comma, or an empty line.
select r.id, r.name, r.source_host as host, e.value->>'item' as detail
from recipes r
cross join lateral jsonb_array_elements(coalesce(r.ingredients, '[]')) e
where not r.hidden
  and (
    e.value->>'item' ~ '&[a-zA-Z]+;|&#[0-9]+;|<[a-z/][^>]*>'
    or e.value->>'item' ~* '\m(undefined|null|nan)\M'
    or e.value->>'item' ~ '^\s*[0-9½¼¾/.,\s-]+\s*$'
    or e.value->>'item' ~* '^\s*[0-9½¼¾/.,\s-]*\s*(g|kg|dl|l|ml|cl|tsk|spsk|stk|fed|dåse|dåser|knivspids|bundt|pk|pakke)\.?\s*$'
    or e.value->>'item' ~ '^\s*0+([.,]0+)?\s*(g|kg|dl|l|ml|stk)\M'
    or e.value->>'item' ~ ',\s*$'
    or coalesce(trim(e.value->>'item'), '') = ''
  )
