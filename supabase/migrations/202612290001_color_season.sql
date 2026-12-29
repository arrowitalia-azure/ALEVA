-- The existing alpha_owner policy on aleva_profiles also protects this field.
alter table public.aleva_profiles
  add column color_season text
  check (color_season is null or color_season in ('spring', 'summer', 'autumn', 'winter'));
