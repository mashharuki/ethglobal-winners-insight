insert into winner_materials(project_id, input_hash, kind, url, locator, feature, status, revision)
select $1, $2, kind, url, locator, feature, status, revision
from jsonb_to_recordset($3::jsonb) as m(kind text, url text, locator text, feature text, status text, revision text);
