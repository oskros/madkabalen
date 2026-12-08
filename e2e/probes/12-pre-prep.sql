-- Day-before steps that will show wrong: minutes without a note (an hourglass with nothing to say),
-- a note without minutes, or more than three days ahead.
select r.id, r.name, r.source_host as host,
       format('pre_prep %s min: %s', r.pre_prep_minutes, coalesce(left(r.pre_prep_note, 80), '(no note)')) as detail
from recipes r
where not r.hidden
  and (
    (r.pre_prep_minutes > 0 and coalesce(trim(r.pre_prep_note), '') = '')
    or (coalesce(r.pre_prep_minutes, 0) = 0 and coalesce(trim(r.pre_prep_note), '') <> '')
    or r.pre_prep_minutes > 4320
  )
