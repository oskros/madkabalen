-- Text decoded with the wrong character set: Ã¦ for æ, Ã¸ for ø, Ã¥ for å, â€ for quotes and dashes,
-- a stray Â, or the replacement character.
select r.id, r.name, r.source_host as host,
       substring(concat_ws(' | ', r.name, r.ingredients::text, r.instructions::text, r.pre_prep_note) from '.{0,30}(?:Ã[¦¸¥†˜…]|â€|Â\s|Â |�).{0,30}') as detail
from recipes r
where not r.hidden
  and concat_ws(' | ', r.name, r.ingredients::text, r.instructions::text, r.pre_prep_note) ~ '(Ã[¦¸¥†˜…]|â€|Â\s|Â |�)'
