-- One task can be given to several people. assignee_id / assignee_name stay as the first person / all the names.
alter table tasks add column if not exists assignee_ids jsonb;
alter table tasks add column if not exists assignee_names jsonb;
