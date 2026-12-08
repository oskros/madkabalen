-- Source links that cannot work or that point somewhere else than the credited site: missing,
-- not http(s), a host that differs from source_host, or one URL shared by several visible recipes.
-- Whether a link answers is checked outside SQL; source_dead counts what is already known.
select r.id, r.name, r.source_host as host,
       case
         when r.source_url is null then 'no link'
         when r.source_url !~ '^https?://' then 'not http(s): ' || left(r.source_url, 60)
         when r.source_dead then 'marked dead'
         when lower(substring(r.source_url from '^https?://(?:www\.)?([^/:?#]+)')) <> lower(regexp_replace(r.source_host, '^www\.', '')) then 'host differs: ' || left(r.source_url, 80)
         else 'shared link: ' || left(r.source_url, 80)
       end as detail
from recipes r
where not r.hidden
  and (
    r.source_url is null
    or r.source_url !~ '^https?://'
    or r.source_dead
    or lower(substring(r.source_url from '^https?://(?:www\.)?([^/:?#]+)')) <> lower(regexp_replace(r.source_host, '^www\.', ''))
    or r.source_url in (select source_url from recipes where not hidden group by source_url having count(*) > 1)
  )
