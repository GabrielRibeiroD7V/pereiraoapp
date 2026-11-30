\if :before
insert into auth.users(id,email) values('00000000-0000-4000-8000-00000000d299','push-legacy@example.invalid');
insert into private.message_push_subscriptions(user_id,endpoint,p256dh,auth) values('00000000-0000-4000-8000-00000000d299','https://fcm.googleapis.com/legacy-device',repeat('P',88),repeat('A',24));
\else
select test.assert_true((select count(*)=1 from private.message_push_subscriptions where user_id='00000000-0000-4000-8000-00000000d299' and endpoint='https://fcm.googleapis.com/legacy-device' and p256dh=repeat('P',88) and auth=repeat('A',24) and session_id is null and binding_id is null),'device: migration preserves existing legacy subscription and keys');
select test.assert_true(jsonb_array_length(public.message_push_targets('00000000-0000-4000-8000-00000000d299'))=1,'device: legacy delivery compatibility preserved until explicit revalidation');
\endif
