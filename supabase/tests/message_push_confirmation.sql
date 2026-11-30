-- Local disposable PostgreSQL only. Never register a fake endpoint remotely.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-00000000d101','push-owner@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000d102','push-other@example.invalid',now());
set local role anon;
select test.expect_error($q$select public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check')$q$,'42501','push: anon cannot inspect or register');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000d101';
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check'),'push: permission alone is not registered');
select test.assert_true(public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','save',repeat('P',88),repeat('A',24)),'push: owner registration confirmed');
select test.assert_true(public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check'),'push: persisted ownership confirmed');
select test.assert_true(public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','save',repeat('P',88),repeat('A',24)),'push: repeat registration idempotent');
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check',repeat('X',88),repeat('A',24)),'push: stale browser keys are not considered active');
select test.expect_error('select * from private.message_push_subscriptions','42501','push: no direct private subscriptions read');
select test.expect_error($q$select public.message_push_subscription_control('00000000-0000-4000-8000-00000000d102','https://fcm.googleapis.com/push/local-fixture','save','bad','bad')$q$,'42501','push: account switch cannot save for previous user');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000d102';
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d102','https://fcm.googleapis.com/push/local-fixture','check'),'push: other user cannot infer owner or keys');
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d102','https://fcm.googleapis.com/push/local-fixture','remove'),'push: other account cannot remove owner subscription');
select test.expect_error($q$select public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','remove')$q$,'42501','push: spoofed owner denied');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000d101';
select test.assert_true(public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check'),'push: cross-user removal preserved original');
select test.expect_error($q$select public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','delete_all')$q$,'23514','push: unknown operation rejected');
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','remove'),'push: owner disables only own device');
select test.assert_true(not public.message_push_subscription_control('00000000-0000-4000-8000-00000000d101','https://fcm.googleapis.com/push/local-fixture','check'),'push: removal persisted');
reset role;
select test.assert_true((select phase='initial_free' from private.platform_access_policy),'push: free phase unchanged');
rollback;
