BEGIN;
CREATE FUNCTION pg_temp.assert(ok boolean,description text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %',description; END IF; END $$;
CREATE FUNCTION pg_temp.expect_error(statement text,expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE caught boolean:=false;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE<>expected THEN RAISE; END IF; caught:=true; END;
 IF NOT caught THEN RAISE EXCEPTION 'Expected % for %',expected,statement; END IF;
END $$;
INSERT INTO auth.users(id) VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
INSERT INTO public.profiles(id,username,display_name,user_type,is_verified,is_admin) VALUES
('11111111-1111-4111-8111-111111111111','club_test','Test Club','club',true,false),
('22222222-2222-4222-8222-222222222222','player_test','Test Player','player',false,false),
('33333333-3333-4333-8333-333333333333','admin_test','Test Admin','fan',false,true);
SELECT pg_temp.assert((SELECT count(*)=3 FROM public.profile_layers),'new profiles have a layer');
SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','fan','add');
SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','fan','activate');
SELECT pg_temp.assert((SELECT NOT is_verified FROM public.profiles WHERE username='club_test'),'new layer cannot inherit verification');
SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','club','activate');
SELECT pg_temp.assert((SELECT is_verified FROM public.profiles WHERE username='club_test'),'returning to verified layer retains verification');
SELECT pg_temp.expect_error($q$ SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','club','remove') $q$,'P0001');
SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','fan','remove');
SELECT pg_temp.expect_error($q$ SELECT public.manage_profile_layer('11111111-1111-4111-8111-111111111111','fan','activate') $q$,'P0001');
SELECT pg_temp.expect_error($q$ UPDATE public.user_settings SET discovery_min_age=30,discovery_max_age=20 WHERE user_id='22222222-2222-4222-8222-222222222222' $q$,'23514');
SELECT public.send_direct_message('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Hello','text','{}',true);
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.messages),'initial message persisted');
SELECT pg_temp.expect_error($q$ SELECT public.send_direct_message('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Spam','text','{}',true) $q$,'P0001');
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.messages),'pending requests cannot be spammed');
UPDATE public.conversations SET request_status='accepted';
SELECT public.send_direct_message('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','Accepted','text','{}',false);
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.conversations),'reverse direction reuses conversation');
SELECT public.create_trial_invitation('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Academy trial','Lagos',now()+interval '3 days',now()+interval '2 days','Bring boots',NULL,false);
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.messages m JOIN public.trial_invitations i ON (m.payload->>'invitation_id')::uuid=i.id WHERE m.kind='trial_invitation'),'trial card and invitation are linked atomically');
DO $$ DECLARE i uuid; BEGIN
 SELECT id INTO i FROM public.trial_invitations LIMIT 1;
 PERFORM pg_temp.expect_error(format('SELECT public.respond_trial_invitation(%L,%L,%L)',i,'33333333-3333-4333-8333-333333333333','accepted'),'P0001');
 PERFORM public.respond_trial_invitation(i,'22222222-2222-4222-8222-222222222222','accepted');
 PERFORM pg_temp.expect_error(format('SELECT public.respond_trial_invitation(%L,%L,%L)',i,'22222222-2222-4222-8222-222222222222','declined'),'P0001');
END $$;
SELECT pg_temp.assert((SELECT status='accepted' FROM public.trial_invitations LIMIT 1),'only invited player can respond once');
INSERT INTO public.notification_preferences(user_id,event,in_app,email,push) VALUES('22222222-2222-4222-8222-222222222222','like',false,true,false);
UPDATE public.user_settings SET notify_email_enabled=true WHERE user_id='22222222-2222-4222-8222-222222222222';
SELECT public.queue_notification('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','like','post',NULL,'like:test','{}');
SELECT public.queue_notification('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','like','post',NULL,'like:test','{}');
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.notifications WHERE event_key='like:test'),'notifications deduplicate on retry');
SELECT pg_temp.assert((SELECT count(*)=1 AND bool_and(channel='email') FROM public.notification_deliveries),'channel preferences produce only selected jobs');
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.claim_notification_deliveries(10)),'worker claims pending jobs');
SELECT pg_temp.assert((SELECT count(*)=0 FROM public.claim_notification_deliveries(10)),'leased jobs cannot be claimed twice');
SELECT pg_temp.assert(public.touch_account_session('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','Chromium'),'valid session accepted');
UPDATE public.account_sessions SET revoked_at=now();
SELECT pg_temp.assert(NOT public.touch_account_session('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','Chromium'),'refresh cannot resurrect revoked session');
SELECT pg_temp.assert(public.apply_billing_subscription('evt_1','sub_1','22222222-2222-4222-8222-222222222222','player_pro','active',now()+interval '30 days',false),'billing event applied');
SELECT pg_temp.assert(NOT public.apply_billing_subscription('evt_1','sub_1','22222222-2222-4222-8222-222222222222','player_pro','canceled',now(),true),'billing replay ignored');
SELECT pg_temp.assert((SELECT status='active' FROM public.billing_subscriptions WHERE id='sub_1'),'replay does not change subscription');
SELECT public.create_support_ticket('22222222-2222-4222-8222-222222222222','bug','Video playback','The video freezes');
SELECT pg_temp.assert((SELECT count(*)=1 FROM public.support_replies),'ticket creation includes initial message');
SELECT pg_temp.assert(NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity),'all public tables have RLS');
SELECT pg_temp.assert(NOT has_table_privilege('anon','public.account_sessions','SELECT'),'anon cannot read sessions');
SELECT pg_temp.assert(NOT has_table_privilege('authenticated','public.billing_subscriptions','UPDATE'),'clients cannot grant subscriptions');
SELECT pg_temp.assert(NOT has_function_privilege('authenticated','public.manage_profile_layer(uuid,public.user_type_enum,text)','EXECUTE'),'clients cannot invoke privileged RPC');
SELECT pg_temp.assert(NOT has_function_privilege('anon','public.queue_notification(uuid,uuid,text,text,uuid,text,jsonb)','EXECUTE'),'clients cannot forge notifications');

-- Pending checkout is stable across retries and conflicts with another plan.
SELECT pg_temp.assert((public.claim_billing_checkout('11111111-1111-4111-8111-111111111111','club_pro')).request_key=(public.claim_billing_checkout('11111111-1111-4111-8111-111111111111','club_pro')).request_key,'checkout retries reuse the provider idempotency key');
SELECT pg_temp.expect_error($q$ SELECT public.claim_billing_checkout('11111111-1111-4111-8111-111111111111','fan_plus') $q$,'P0001');
SELECT pg_temp.expect_error($q$ SELECT public.claim_billing_checkout('22222222-2222-4222-8222-222222222222','player_pro') $q$,'P0001');
SELECT public.apply_billing_subscription('evt_new','sub_1','22222222-2222-4222-8222-222222222222','player_pro','canceled',now(),true,200);
SELECT public.apply_billing_subscription('evt_old','sub_1','22222222-2222-4222-8222-222222222222','player_pro','active',now(),false,100);
SELECT pg_temp.assert((SELECT status='canceled' FROM public.billing_subscriptions WHERE id='sub_1'),'delayed webhook cannot restore canceled plan');
-- Direct inserts from older producers also honor channel opt-outs.
INSERT INTO public.notification_preferences(user_id,event,in_app,email,push) VALUES('22222222-2222-4222-8222-222222222222','application',false,false,false);
INSERT INTO public.notifications(recipient_id,actor_id,type) VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','application');
SELECT pg_temp.assert((SELECT count(*)=0 FROM public.notifications WHERE type='application'),'legacy producer honors all channels disabled');
SELECT pg_temp.assert(public.queue_community_notifications()=0,'community worker handles an empty community');
-- Verification review updates the submitted layer even after active role changes.
SELECT public.manage_profile_layer('22222222-2222-4222-8222-222222222222','coach','add');
INSERT INTO public.verification_requests(id,user_id,role,organization,evidence_url) VALUES('55555555-5555-4555-8555-555555555555','22222222-2222-4222-8222-222222222222','coach','Test organization','https://example.com/evidence');
SELECT public.review_verification_request('55555555-5555-4555-8555-555555555555','33333333-3333-4333-8333-333333333333','approved','Confirmed');
SELECT pg_temp.assert((SELECT is_verified FROM public.profile_layers WHERE user_id='22222222-2222-4222-8222-222222222222' AND role='coach'),'review verifies requested layer');
SELECT pg_temp.assert((SELECT NOT is_verified FROM public.profiles WHERE username='player_test'),'review cannot verify a different active layer');
ROLLBACK;
