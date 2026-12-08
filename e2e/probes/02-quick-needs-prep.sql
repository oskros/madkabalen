-- Dishes the app calls quick (on the table within 30 minutes, nothing to do the day before) whose
-- method still asks to marinate, soak, raise, chill or rest for an hour or more, or overnight. They
-- end up on "Hurtigt i aften" and in 30-minute plans although they cannot be made in 30 minutes.
with quick as (
  select r.*, lower(r.instructions::text) as method
  from recipes r
  where not r.hidden
    and r.meal_type in ('main', 'side')
    and coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) >= 1
    and coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) + coalesce(r.passive_minutes, 0) <= 30
    and coalesce(r.pre_prep_minutes, 0) = 0
)
select id, name, source_host as host,
       format('total %s min: …%s…', coalesce(prep_minutes, 0) + coalesce(cook_minutes, 0) + coalesce(passive_minutes, 0),
              substring(method from '.{0,30}(?:natten over|over natten|dagen før|dagen i forvejen|til næste dag|(?:marinere?|trække|hvile|i blød|på køl|i køleskab(?:et)?|hæve)[^.]{0,40}(?:\d+(?:-\d+)?\s*(?:timer|time\M|døgn)|natten)|\d+(?:-\d+)?\s*(?:timer|døgn)[^.]{0,30}(?:marin|trække|hvile|i blød|køl|hæve)).{0,20}')) as detail
from quick
where method ~ '(natten over|over natten|dagen før|dagen i forvejen|til næste dag|(marinere?|trække|hvile|i blød|på køl|i køleskab(et)?|hæve)[^.]{0,40}(\d+(-\d+)?\s*(timer|time\M|døgn)|natten)|\d+(-\d+)?\s*(timer|døgn)[^.]{0,30}(marin|trække|hvile|i blød|køl|hæve))'
