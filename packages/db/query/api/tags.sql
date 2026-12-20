-- タグ付け前は空配列。辞書とモデルの双方が付けても 1 作品として数える。
select kind,tag,count(distinct project_id)::int as projects
from project_tags group by kind,tag order by projects desc,kind,tag;
