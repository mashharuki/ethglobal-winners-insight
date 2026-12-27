select p.id, p.title,
  (select m.input_hash from winner_materials m where m.project_id=p.id limit 1) as input_hash
from projects p where p.event_slug=$1 and p.is_winner and ($2::text is null or p.id=$2) order by p.id;
