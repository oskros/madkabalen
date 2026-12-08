-- How many visible mains qualify for "Hurtigt i aften": at least 1 working minute, at most 30
-- minutes in total, nothing to do the day before. A shelf that keeps the quick ones out of a sample
-- of plan candidates shows about sample size x this share.
select 'all' as id, 'main dishes visible' as name, null as host,
       format('%s quick of %s mains (%s%%); expected in a random 100: %s',
              count(*) filter (where quick), count(*),
              round(100.0 * count(*) filter (where quick) / nullif(count(*), 0), 1),
              round(100.0 * count(*) filter (where quick) / nullif(count(*), 0), 1)) as detail
from (
  select f.active_minutes >= 1
         and f.active_minutes + coalesce(r.passive_minutes, 0) <= 30
         and coalesce(r.pre_prep_minutes, 0) = 0 as quick
  from recipes r join recipe_facts f on f.id = r.id
  where not r.hidden and r.meal_type = 'main'
) q
