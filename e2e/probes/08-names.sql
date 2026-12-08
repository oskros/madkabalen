-- Recipe names that read wrong on a card: a subtitle glued on ("Porresuppe En dejlig nem suppe"),
-- a trailing colon or full stop, spaces at the ends or doubled, all capitals, or a serving count
-- the app does not strip.
select r.id, r.name, r.source_host as host,
       case
         when r.name ~ '[a-zæøå] (En|Et|Den|Det|Dejlig|Lækker|Nem|Hurtig|Super|Skøn|Klassisk|Sund|Mættende|Perfekt|Opskrift|Simpel|Verdens|Hjemmelavet|Sprød|Saftig|Cremet|Lun|Let|Frisk)\M' then 'glued subtitle'
         when r.name ~ ':\s*$' then 'trailing colon'
         when r.name ~ '\.\s*$' then 'trailing full stop'
         when r.name <> trim(r.name) or r.name ~ '\s{2,}' then 'spaces'
         when r.name ~ '^[^a-zæøå]*[A-ZÆØÅ]{4}[^a-zæøå]*$' then 'all capitals'
         else 'serving count'
       end as detail
from recipes r
where not r.hidden
  and (
    r.name ~ '[a-zæøå] (En|Et|Den|Det|Dejlig|Lækker|Nem|Hurtig|Super|Skøn|Klassisk|Sund|Mættende|Perfekt|Opskrift|Simpel|Verdens|Hjemmelavet|Sprød|Saftig|Cremet|Lun|Let|Frisk)\M'
    or r.name ~ '[:.]\s*$'
    or r.name <> trim(r.name) or r.name ~ '\s{2,}'
    or r.name ~ '^[^a-zæøå]*[A-ZÆØÅ]{4}[^a-zæøå]*$'
    or (r.name ~* '\d+\s*(pers|personer|portioner|stk)\M' and r.name !~* '\(\d+(\s*-\s*\d+)?\s*pers\.?\)\s*$')
  )
