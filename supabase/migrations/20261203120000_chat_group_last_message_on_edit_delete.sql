-- The groups list shows chat_groups.last_message_preview / last_message_at, which were set only on
-- INSERT. Editing or deleting the last message left the old text in the list (even after refresh).
-- Recompute them from the newest visible message whenever a message is edited, soft-deleted or deleted.

create or replace function public.refresh_group_last_message(p_group_id uuid)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.chat_groups g
  set
    last_message_at = lm.created_at,
    last_message_preview = case
      when lm.created_at is null then null
      else left(public.chat_message_preview_text(lm.message_type, lm.content), 100)
    end
  from (
    select m.created_at, m.message_type, m.content
    from (select 1) one
    left join lateral (
      select created_at, message_type, content
      from public.chat_messages
      where group_id = p_group_id and is_deleted = false
      order by created_at desc
      limit 1
    ) m on true
  ) lm
  where g.id = p_group_id;
$$;

create or replace function public.update_group_on_message_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_group_last_message(old.group_id);
    return old;
  end if;
  -- Only edits and (un)deletes change what the list shows
  if new.content is distinct from old.content
     or new.is_deleted is distinct from old.is_deleted
     or new.message_type is distinct from old.message_type then
    perform public.refresh_group_last_message(new.group_id);
  end if;
  return new;
end;
$$;

drop trigger if exists on_chat_message_change_refresh_group on public.chat_messages;
create trigger on_chat_message_change_refresh_group
  after update or delete on public.chat_messages
  for each row execute function public.update_group_on_message_change();

revoke all on function public.refresh_group_last_message(uuid) from public, anon, authenticated;

-- Backfill: fix groups whose stored preview is stale right now
do $$
declare r record;
begin
  for r in select id from public.chat_groups loop
    perform public.refresh_group_last_message(r.id);
  end loop;
end $$;
