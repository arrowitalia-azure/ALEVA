alter table public.aleva_garments
  alter column name drop not null,
  alter column wear_count drop not null,
  alter column wear_count drop default;
