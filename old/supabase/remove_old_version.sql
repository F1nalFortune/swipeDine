-- Only for a project where you already ran an older 0001_init.sql.
-- This erases SwipeDine's tables and everything in them. Login accounts stay.
drop trigger if exists on_auth_user_created on auth.users;
drop table if exists public.matches, public.swipes, public.rooms, public.friendships, public.blocks, public.pictures, public.wakes, public.profiles, public.pairs, public.restaurants, public.photo_budget cascade;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('handle_new_user', 'miles', 'clean_loc', 'fits', 'count_fits', 'room_matches', 'get_room',
      'create_room', 'join_room', 'lock_room', 'swipe', 'undo_swipe', 'choose', 'answer', 'finish_round', 'leave_room', 'my_dinners',
      'delete_account', 'take_photo_slot', 'me', 'partner', 'touch', 'get_state', 'save_search', 'feed', 'find_matches', 'reset_swipes',
      'agree', 'my_code', 'connect_to', 'disconnect',
      'add_profile', 'friend_ids', 'lock_friends', 'wake', 'save_profile', 'save_picture', 'get_picture', 'dinners_with', 'add_friend',
      'answer_friend', 'remove_friend', 'block_user')
  loop execute 'drop function if exists ' || f.sig || ' cascade'; end loop;
end $$;
