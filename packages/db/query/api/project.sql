-- 作品 ID で公開項目のみ取得する。説明文・実装方法・受賞原文は返さない。
select p.id, p.title, p.url, p.tagline, p.event_slug as "eventSlug",
       p.is_winner as "isWinner", p.is_finalist as "isFinalist",
       coalesce((select json_agg(json_build_object(
         'sponsorId',a.sponsor_id,'sponsor',s.name,'prizeName',a.prize_name,
         'placement',a.placement,'isFinalist',a.is_finalist)
         order by s.name,a.prize_name,a.placement)
         from project_prizes a join sponsors s on s.id=a.sponsor_id where a.project_id=p.id),'[]') as prizes,
       coalesce((select json_agg(json_build_object('kind',t.kind,'tag',t.tag) order by t.kind,t.tag)
         from project_tags t where t.project_id=p.id),'[]') as tags
from projects p where p.id=$1;
