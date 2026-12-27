insert into trend_refresh(publisher, ok) values ($1, false)
on conflict (publisher) do update set ok = false;
