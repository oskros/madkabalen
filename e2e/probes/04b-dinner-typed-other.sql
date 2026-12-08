-- The other direction: visible recipes typed as other with a meat or fish main protein, at least six
-- ingredient lines and a dinner-sized time. These never reach a plan and sit under Andet in Opskrifter.
select r.id, r.name, r.source_host as host,
       format('other, %s, %s lines, %s min', r.main_protein, jsonb_array_length(r.ingredients),
              coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) + coalesce(r.passive_minutes, 0)) as detail
from recipes r
where not r.hidden
  and r.meal_type = 'other'
  and r.main_protein in ('pork', 'red_meat', 'poultry', 'fish')
  and jsonb_array_length(coalesce(r.ingredients, '[]')) >= 6
  and coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) between 15 and 120
  and lower(r.name) !~ '(tapas|snack|forret|canapé|tartelet|smørrebrød|sandwich|wrap|pålæg|leverpostej|paté|terrin|salat|suppe|dip|sauce|marinade|fond|bouillon)'
