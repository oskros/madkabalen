-- Visible main and side dishes whose times cannot be right: no time at all, a working time under
-- 5 minutes, more than 5 hours of work, more than 2 days of waiting, or a negative value.
select r.id, r.name, r.source_host as host,
       format('prep %s, cook %s, passive %s', r.prep_minutes, r.cook_minutes, r.passive_minutes) as detail
from recipes r
where not r.hidden
  and r.meal_type in ('main', 'side')
  and (
    coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) = 0
    or coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) < 5
    or coalesce(r.prep_minutes, 0) + coalesce(r.cook_minutes, 0) > 300
    or coalesce(r.passive_minutes, 0) > 2880
    or least(r.prep_minutes, r.cook_minutes, r.passive_minutes) < 0
  )
