-- Visible recipes typed as a main dish whose head noun (the name before "med", "og", "til" and the
-- like) is a dessert, sweet bake, drink, sauce, dip or condiment. A main that is really a cake or a
-- dressing can be planned as dinner.
with heads as (
  select r.id, r.name, r.source_host,
         trim(regexp_replace(lower(r.name), '\s+(med|og|til|i|på|af|fra|with)\s.*$', '')) as head
  from recipes r
  where not r.hidden and r.meal_type = 'main'
)
select id, name, source_host as host, format('main, but it is "%s"', head) as detail
from heads
where head ~ '(kage|kager|muffins?|cookies|brownies?|cheesecake|mousse|\mis\M|sorbet|parfait|panna cotta|tiramisu|trifle|budding|dessert|konfekt|trøfler|marmelade|syltetøj|smoothie|cocktail|drink|\msaft|lemonade|dressing|vinaigrette|\mdip|dyppelse|pesto|chutney|relish|\msauce|\msovs|knækbrød|pickles|syltede [a-zæøå]+)$'
  and head !~ '(æggekage|fiskekage|fiskekager|krebsekage|kartoffelkage|rejekage|krabbekage|majskage|pandekager?|klatkager|smørrebrødslagkage|fiskelagkage|laksemousse|fiskemousse|torskemousse|kyllingemousse|æggemuffins|grøntsagsmuffins|rejecocktail|hvidkålsbudding|brødbudding|syltede sild)$'
  and head !~ '^(pasta|spaghetti|gnocchi)|pesto$'
