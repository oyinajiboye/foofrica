-- Mockup feature support. Access remains through the authenticated Fastify API only.
ALTER TABLE public.profiles ADD COLUMN country text CHECK(length(country)<=80), ADD COLUMN city text CHECK(length(city)<=120), ADD COLUMN last_active_at timestamptz;
ALTER TABLE public.user_settings DROP CONSTRAINT user_settings_profile_visibility_check, DROP CONSTRAINT user_settings_who_can_dm_check;
ALTER TABLE public.user_settings ADD CHECK(profile_visibility IN ('public','members','private')), ADD CHECK(who_can_dm IN ('everyone','followers','following','verified','nobody')), ADD CHECK(discovery_min_age IS NULL OR discovery_max_age IS NULL OR discovery_min_age<=discovery_max_age);
ALTER TABLE public.user_settings ADD COLUMN language text NOT NULL DEFAULT 'en', ADD COLUMN timezone text NOT NULL DEFAULT 'UTC', ADD COLUMN video_quality text NOT NULL DEFAULT 'auto' CHECK(video_quality IN ('auto','360p','480p','720p','1080p')), ADD COLUMN muted_words text[] NOT NULL DEFAULT '{}' CHECK(cardinality(muted_words)<=100);
CREATE TABLE public.profile_layers(user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, role public.user_type_enum NOT NULL, is_verified boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,role));
INSERT INTO public.profile_layers(user_id,role,is_verified) SELECT id,user_type,is_verified FROM public.profiles;
CREATE FUNCTION public.sync_active_profile_layer() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
 INSERT INTO public.profile_layers(user_id,role,is_verified) VALUES(NEW.id,NEW.user_type,NEW.is_verified) ON CONFLICT(user_id,role) DO UPDATE SET is_verified=excluded.is_verified;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_profile_layer AFTER INSERT OR UPDATE OF user_type,is_verified ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_active_profile_layer();
CREATE FUNCTION public.manage_profile_layer(actor uuid, selected_role public.user_type_enum, operation text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE p public.profiles; verified boolean;
BEGIN
 SELECT * INTO p FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account unavailable'; END IF;
 IF operation='add' THEN
  INSERT INTO public.profile_layers(user_id,role) VALUES(actor,selected_role) ON CONFLICT DO NOTHING;
  CASE selected_role
   WHEN 'player' THEN INSERT INTO public.player_profiles(profile_id) VALUES(actor) ON CONFLICT DO NOTHING;
   WHEN 'club' THEN INSERT INTO public.club_profiles(profile_id,club_name) VALUES(actor,p.display_name) ON CONFLICT DO NOTHING;
   WHEN 'coach' THEN INSERT INTO public.coach_profiles(profile_id) VALUES(actor) ON CONFLICT DO NOTHING;
   WHEN 'scout' THEN INSERT INTO public.scout_profiles(profile_id) VALUES(actor) ON CONFLICT DO NOTHING;
   WHEN 'fan' THEN INSERT INTO public.fan_profiles(profile_id) VALUES(actor) ON CONFLICT DO NOTHING;
  END CASE;
 ELSIF operation='activate' THEN
  SELECT is_verified INTO verified FROM public.profile_layers WHERE user_id=actor AND role=selected_role;
  IF NOT FOUND THEN RAISE EXCEPTION 'Add the profile layer first'; END IF;
  UPDATE public.profiles SET user_type=selected_role,is_verified=verified,verification_tier=NULL,updated_at=now() WHERE id=actor;
  IF p.user_type<>selected_role THEN INSERT INTO public.role_switch_history(user_id,previous_role,next_role) VALUES(actor,p.user_type,selected_role); END IF;
  DELETE FROM public.feed_sessions WHERE user_id=actor;
 ELSIF operation='remove' THEN
  IF selected_role=p.user_type THEN RAISE EXCEPTION 'Activate another layer before removing this one'; END IF;
  IF EXISTS(SELECT 1 FROM public.squad_memberships WHERE (player_id=actor OR club_id=actor) AND status IN ('pending','accepted')) OR EXISTS(SELECT 1 FROM public.opportunities WHERE club_id=actor AND status='open') OR EXISTS(SELECT 1 FROM public.applications WHERE player_id=actor AND status IN ('submitted','shortlisted','invited')) OR EXISTS(SELECT 1 FROM public.verification_requests WHERE user_id=actor AND status='pending') THEN RAISE EXCEPTION 'Resolve active recruitment and verification before removing a layer'; END IF;
  DELETE FROM public.profile_layers WHERE user_id=actor AND role=selected_role;
 ELSE RAISE EXCEPTION 'Invalid operation'; END IF;
 RETURN jsonb_build_object('role',selected_role,'operation',operation);
END $$;
ALTER TABLE public.verification_requests ADD COLUMN role public.user_type_enum;
UPDATE public.verification_requests v SET role=p.user_type FROM public.profiles p WHERE p.id=v.user_id;
ALTER TABLE public.verification_requests ALTER COLUMN role SET NOT NULL;

CREATE TABLE public.account_sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,device text NOT NULL DEFAULT 'Unknown device' CHECK(length(device)<=250),created_at timestamptz NOT NULL DEFAULT now(),last_seen_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz);
CREATE INDEX ON public.account_sessions(user_id,last_seen_at DESC);
CREATE TABLE public.security_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,event text NOT NULL CHECK(length(event)<=80),device text CHECK(length(device)<=250),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.security_events(user_id,created_at DESC);
CREATE TABLE public.account_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,kind text NOT NULL CHECK(kind IN ('search','watch')),value text NOT NULL CHECK(length(value) BETWEEN 1 AND 200),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(user_id,kind,value));
CREATE INDEX ON public.account_history(user_id,kind,created_at DESC);
CREATE TABLE public.notification_preferences(user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,event text NOT NULL,in_app boolean NOT NULL DEFAULT true,email boolean NOT NULL DEFAULT false,push boolean NOT NULL DEFAULT true,PRIMARY KEY(user_id,event));
ALTER TABLE public.notifications ADD COLUMN event_key text, ADD COLUMN in_app boolean NOT NULL DEFAULT true, ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX ON public.notifications(recipient_id,event_key) WHERE event_key IS NOT NULL;
CREATE INDEX ON public.notifications(recipient_id,created_at DESC) WHERE in_app;
CREATE TABLE public.notification_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,channel text NOT NULL CHECK(channel IN ('email','push')),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','failed')),attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),available_at timestamptz NOT NULL DEFAULT now(),locked_at timestamptz,sent_at timestamptz,last_error text,UNIQUE(notification_id,channel));
CREATE INDEX ON public.notification_deliveries(status,available_at);
CREATE FUNCTION public.claim_notification_deliveries(batch_size int) RETURNS SETOF public.notification_deliveries LANGUAGE sql SET search_path='' AS $$
 UPDATE public.notification_deliveries SET status='processing',locked_at=now(),attempts=attempts+1 WHERE id IN (
 SELECT id FROM public.notification_deliveries WHERE (status='pending' AND available_at<=now()) OR (status='processing' AND locked_at<now()-interval '5 minutes') ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT least(greatest(batch_size,1),100)) RETURNING *;
$$;
CREATE FUNCTION public.notification_summary(owner_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('unread',count(*) FILTER(WHERE read_at IS NULL),'last_seven_days',count(*) FILTER(WHERE created_at>=now()-interval '7 days'),'by_type',coalesce((SELECT jsonb_object_agg(type,n) FROM (SELECT type,count(*) n FROM public.notifications WHERE recipient_id=owner_id AND in_app AND created_at>=now()-interval '7 days' GROUP BY type) grouped),'{}'::jsonb)) FROM public.notifications WHERE recipient_id=owner_id AND in_app;
$$;
ALTER TABLE public.conversations ADD COLUMN request_status text NOT NULL DEFAULT 'accepted' CHECK(request_status IN ('pending','accepted','declined')), ADD COLUMN requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX ON public.conversations(requested_by);
ALTER TABLE public.conversation_preferences ADD COLUMN blocked boolean NOT NULL DEFAULT false;
CREATE INDEX ON public.conversation_preferences(user_id);
ALTER TABLE public.messages ADD COLUMN kind text NOT NULL DEFAULT 'text' CHECK(kind IN ('text','trial_invitation','highlight_request','coach_feedback','shared_post','call')), ADD COLUMN payload jsonb NOT NULL DEFAULT '{}';
CREATE TABLE public.trial_invitations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,title text NOT NULL CHECK(length(title) BETWEEN 3 AND 120),location text NOT NULL CHECK(length(location) BETWEEN 2 AND 200),details text NOT NULL DEFAULT '' CHECK(length(details)<=2000),starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','cancelled')),responded_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),CHECK(sender_id<>recipient_id),CHECK(expires_at<starts_at));
CREATE INDEX ON public.trial_invitations(sender_id,created_at DESC);
CREATE INDEX ON public.trial_invitations(recipient_id,created_at DESC);
CREATE INDEX ON public.trial_invitations(conversation_id);
CREATE INDEX ON public.trial_invitations(opportunity_id);
CREATE FUNCTION public.respond_trial_invitation(invitation_id uuid,actor uuid,decision text) RETURNS public.trial_invitations LANGUAGE plpgsql SET search_path='' AS $$
DECLARE invite public.trial_invitations;
BEGIN
 SELECT * INTO invite FROM public.trial_invitations WHERE id=invitation_id FOR UPDATE;
 IF NOT FOUND OR (decision IN ('accepted','declined') AND invite.recipient_id<>actor) OR (decision='cancelled' AND invite.sender_id<>actor) OR decision NOT IN ('accepted','declined','cancelled') THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
 IF invite.status<>'pending' OR invite.expires_at<=now() THEN RAISE EXCEPTION 'Invitation no longer pending'; END IF;
 UPDATE public.trial_invitations SET status=decision,responded_at=now() WHERE id=invitation_id RETURNING * INTO invite;
 RETURN invite;
END $$;
CREATE TABLE public.calls(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,caller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,callee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,kind text NOT NULL CHECK(kind IN ('audio','video')),status text NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','declined','ended','missed')),created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '60 seconds',answered_at timestamptz,ended_at timestamptz,CHECK(caller_id<>callee_id));
CREATE INDEX ON public.calls(conversation_id,created_at DESC);
CREATE INDEX ON public.calls(caller_id);
CREATE INDEX ON public.calls(callee_id,status);
CREATE UNIQUE INDEX one_live_call_per_conversation ON public.calls(conversation_id) WHERE status IN ('ringing','accepted');
CREATE TABLE public.call_signals(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,kind text NOT NULL CHECK(kind IN ('offer','answer','ice')),payload jsonb NOT NULL CHECK(octet_length(payload::text)<=65536),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.call_signals(call_id,id);
CREATE INDEX ON public.call_signals(sender_id);
CREATE TABLE public.support_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,category text NOT NULL CHECK(category IN ('account','billing','bug','safety','feedback','other')),subject text NOT NULL CHECK(length(subject) BETWEEN 3 AND 160),status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','pending','resolved')),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.support_tickets(user_id,created_at DESC);
CREATE TABLE public.support_replies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,body text NOT NULL CHECK(length(body) BETWEEN 1 AND 5000),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.support_replies(ticket_id,created_at);
CREATE INDEX ON public.support_replies(author_id);
CREATE TABLE public.billing_accounts(user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,customer_id text UNIQUE NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.billing_subscriptions(provider_event_created bigint NOT NULL DEFAULT 0,id text PRIMARY KEY,user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,plan text NOT NULL CHECK(plan IN ('player_pro','scout_pro','club_pro','fan_plus')),status text NOT NULL,current_period_end timestamptz,cancel_at_period_end boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.billing_subscriptions(user_id,status);
CREATE TABLE public.billing_events(id text PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.touch_account_session(session uuid,actor uuid,device_name text) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.account_sessions;
BEGIN
 INSERT INTO public.account_sessions(id,user_id,device) VALUES(session,actor,left(device_name,250)) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM public.account_sessions WHERE id=session FOR UPDATE;
 IF s.user_id<>actor OR s.revoked_at IS NOT NULL THEN RETURN false; END IF;
 IF s.last_seen_at<now()-interval '1 minute' THEN UPDATE public.account_sessions SET last_seen_at=now() WHERE id=session; END IF;
 UPDATE public.profiles SET last_active_at=now() WHERE id=actor AND (last_active_at IS NULL OR last_active_at<now()-interval '5 minutes');
 RETURN true;
END $$;
CREATE FUNCTION public.queue_notification(recipient uuid,actor uuid,event_type text,entity_kind text,entity uuid,dedupe_key text,event_metadata jsonb) RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE prefs public.notification_preferences; settings public.user_settings; n uuid; inapp boolean; emailon boolean; pushon boolean;
BEGIN
 SELECT * INTO settings FROM public.user_settings WHERE user_id=recipient;
 SELECT * INTO prefs FROM public.notification_preferences WHERE user_id=recipient AND event=event_type;
 inapp:=coalesce(prefs.in_app,true); emailon:=coalesce(prefs.email,false) AND coalesce(settings.notify_email_enabled,false); pushon:=coalesce(prefs.push,true) AND coalesce(settings.notify_push_enabled,true);
 IF NOT inapp AND NOT emailon AND NOT pushon THEN RETURN NULL; END IF;
 INSERT INTO public.notifications(recipient_id,actor_id,type,entity_type,entity_id,event_key,in_app,metadata) VALUES(recipient,actor,event_type::public.notification_type_enum,entity_kind,entity,dedupe_key,inapp,event_metadata) ON CONFLICT(recipient_id,event_key) WHERE event_key IS NOT NULL DO NOTHING RETURNING id INTO n;
 IF n IS NULL THEN RETURN NULL; END IF;
 IF emailon THEN INSERT INTO public.notification_deliveries(notification_id,channel) VALUES(n,'email') ON CONFLICT DO NOTHING; END IF;
 IF pushon THEN INSERT INTO public.notification_deliveries(notification_id,channel) VALUES(n,'push') ON CONFLICT DO NOTHING; END IF;
 RETURN n;
END $$;
CREATE FUNCTION public.create_support_ticket(actor uuid,category_name text,title text,message text) RETURNS public.support_tickets LANGUAGE plpgsql SET search_path='' AS $$
DECLARE ticket public.support_tickets;
BEGIN
 INSERT INTO public.support_tickets(user_id,category,subject) VALUES(actor,category_name,title) RETURNING * INTO ticket;
 INSERT INTO public.support_replies(ticket_id,author_id,body) VALUES(ticket.id,actor,message);
 RETURN ticket;
END $$;
CREATE FUNCTION public.send_direct_message(actor uuid,recipient uuid,message text,message_kind text DEFAULT 'text',message_payload jsonb DEFAULT '{}',needs_approval boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE c public.conversations; m public.messages; participants uuid[];
BEGIN
 IF actor=recipient THEN RAISE EXCEPTION 'Cannot message yourself'; END IF;
 participants:=ARRAY[least(actor,recipient),greatest(actor,recipient)];
 PERFORM pg_advisory_xact_lock(hashtextextended(participants::text,0));
 SELECT * INTO c FROM public.conversations WHERE participant_ids @> participants ORDER BY created_at LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN INSERT INTO public.conversations(participant_ids,requested_by,request_status) VALUES(participants,actor,CASE WHEN needs_approval THEN 'pending' ELSE 'accepted' END) RETURNING * INTO c;
 ELSIF c.request_status='declined' OR c.request_status='pending' THEN RAISE EXCEPTION 'Wait for the recipient to accept the message request'; END IF;
 IF EXISTS(SELECT 1 FROM public.conversation_preferences WHERE conversation_id=c.id AND blocked) THEN RAISE EXCEPTION 'Conversation blocked'; END IF;
 INSERT INTO public.messages(conversation_id,sender_id,content,kind,payload) VALUES(c.id,actor,message,message_kind,message_payload) RETURNING * INTO m;
 UPDATE public.conversations SET last_message=message,last_message_at=now() WHERE id=c.id;
 RETURN jsonb_build_object('conversation_id',c.id,'message',to_jsonb(m),'request_status',c.request_status);
END $$;
CREATE FUNCTION public.create_trial_invitation(actor uuid,recipient uuid,title text,place text,starts timestamptz,expires timestamptz,details text,opportunity uuid,needs_approval boolean) RETURNS public.trial_invitations LANGUAGE plpgsql SET search_path='' AS $$
DECLARE invite public.trial_invitations; sent jsonb;
BEGIN
 sent:=public.send_direct_message(actor,recipient,title,'trial_invitation','{}',needs_approval);
 INSERT INTO public.trial_invitations(sender_id,recipient_id,conversation_id,opportunity_id,title,location,starts_at,expires_at,details) VALUES(actor,recipient,(sent->>'conversation_id')::uuid,opportunity,title,place,starts,expires,details) RETURNING * INTO invite;
 UPDATE public.messages SET payload=jsonb_build_object('invitation_id',invite.id) WHERE id=(sent->'message'->>'id')::uuid;
 RETURN invite;
END $$;
CREATE FUNCTION public.apply_billing_subscription(event_id text,subscription_id text,owner_id uuid,plan_name text,state text,period_end timestamptz,cancel_pending boolean,event_created bigint DEFAULT 0) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.billing_events(id) VALUES(event_id) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.billing_subscriptions(id,user_id,plan,status,current_period_end,cancel_at_period_end,provider_event_created) VALUES(subscription_id,owner_id,plan_name,state,period_end,cancel_pending,event_created) ON CONFLICT(id) DO UPDATE SET plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,cancel_at_period_end=excluded.cancel_at_period_end,updated_at=now(),provider_event_created=excluded.provider_event_created WHERE public.billing_subscriptions.user_id=owner_id AND public.billing_subscriptions.provider_event_created<=event_created AND (public.billing_subscriptions.status<>'canceled' OR state='canceled');
 RETURN true;
END $$;

ALTER TABLE public.user_settings ADD COLUMN show_in_search boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_to_recruiters boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_in_highlights boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_height_weight boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_stats boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_club_history boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_follows boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_likes boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_reposts boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_saved_highlights boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN require_message_approval boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN allow_trial_invites boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN allow_highlight_requests boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN allow_coach_feedback boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN filter_suspicious_messages boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN hide_unsafe_links boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN unknown_senders_to_requests boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN prioritize_local boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_country_content boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_africa_content boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_global_content boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN discovery_verified_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN discovery_active_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN discovery_highlights_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN autoplay boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN low_data_mode boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN show_tactical_analysis boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_match_debates boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_fan_polls boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN show_trial_opportunities boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN hide_sensitive_content boolean NOT NULL DEFAULT true;
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'like';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'comment';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'repost';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'mention';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'follow';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'highlight_like';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'highlight_comment';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'highlight_milestone';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'highlight_save';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'scout_view';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'shortlist';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'club_view';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'trial_invitation';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'message';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'message_request';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'trial_reply';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'match_thread';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'poll_result';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'trending_discussion';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'verification';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'login_alert';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'account_change';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'endorsement';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'opportunity';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'application';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'squad';
ALTER TYPE public.notification_type_enum ADD VALUE IF NOT EXISTS 'call';
ALTER TABLE public.notification_preferences ADD CHECK(event IN ('like','comment','repost','mention','follow','highlight_like','highlight_comment','highlight_milestone','highlight_save','scout_view','shortlist','club_view','trial_invitation','message','message_request','trial_reply','match_thread','poll_result','trending_discussion','verification','login_alert','account_change','endorsement','opportunity','application','squad','call'));

ALTER TABLE public.profile_layers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_layers FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.profile_layers TO service_role;
ALTER TABLE public.account_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_sessions FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.account_sessions TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_events FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.account_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_history FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.account_history TO service_role;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_preferences FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.notification_preferences TO service_role;
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_deliveries FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.notification_deliveries TO service_role;
ALTER TABLE public.trial_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trial_invitations FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.trial_invitations TO service_role;
ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calls FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.calls TO service_role;
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.call_signals FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.call_signals TO service_role;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.support_tickets TO service_role;
ALTER TABLE public.support_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_replies FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.support_replies TO service_role;
ALTER TABLE public.billing_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_accounts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.billing_accounts TO service_role;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_subscriptions FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.billing_subscriptions TO service_role;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_events FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.billing_events TO service_role;
REVOKE ALL ON SEQUENCE public.call_signals_id_seq FROM PUBLIC,anon,authenticated;
GRANT USAGE,SELECT ON SEQUENCE public.call_signals_id_seq TO service_role;

REVOKE ALL ON FUNCTION public.sync_active_profile_layer() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_active_profile_layer() TO service_role;
REVOKE ALL ON FUNCTION public.manage_profile_layer(uuid,public.user_type_enum,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_profile_layer(uuid,public.user_type_enum,text) TO service_role;
REVOKE ALL ON FUNCTION public.claim_notification_deliveries(int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_deliveries(int) TO service_role;
REVOKE ALL ON FUNCTION public.notification_summary(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notification_summary(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.respond_trial_invitation(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.respond_trial_invitation(uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.touch_account_session(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.touch_account_session(uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.queue_notification(uuid,uuid,text,text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_notification(uuid,uuid,text,text,uuid,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.create_support_ticket(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_support_ticket(uuid,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.send_direct_message(uuid,uuid,text,text,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.send_direct_message(uuid,uuid,text,text,jsonb,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.create_trial_invitation(uuid,uuid,text,text,timestamptz,timestamptz,text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_trial_invitation(uuid,uuid,text,text,timestamptz,timestamptz,text,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.apply_billing_subscription(text,text,uuid,text,text,timestamptz,boolean,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_billing_subscription(text,text,uuid,text,text,timestamptz,boolean,bigint) TO service_role;

-- Verification belongs to the reviewed layer, never whichever layer happens to be active.
CREATE OR REPLACE FUNCTION public.review_verification_request(request_id uuid, reviewer_id uuid, decision text, note text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v public.verification_requests;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=reviewer_id AND is_admin) THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
 SELECT * INTO v FROM public.verification_requests WHERE id=request_id AND status='pending' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request already reviewed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profile_layers WHERE user_id=v.user_id AND role=v.role) THEN RAISE EXCEPTION 'Layer no longer available'; END IF;
 UPDATE public.verification_requests SET status=decision,review_note=note,reviewed_by=reviewer_id,reviewed_at=now() WHERE id=request_id;
 IF decision='approved' THEN
  UPDATE public.profile_layers SET is_verified=true WHERE user_id=v.user_id AND role=v.role;
  UPDATE public.profiles SET is_verified=true WHERE id=v.user_id AND user_type=v.role;
 END IF;
 PERFORM public.queue_notification(v.user_id,reviewer_id,'verification','verification',v.id,'verification:'||v.id::text,jsonb_build_object('status',decision,'role',v.role));
END $$;

DROP INDEX public.verification_one_pending;
CREATE UNIQUE INDEX verification_one_pending_layer ON public.verification_requests(user_id,role) WHERE status='pending';
ALTER TABLE public.posts ADD COLUMN is_sensitive boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.record_login_event() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.security_events(user_id,event,device) VALUES(NEW.user_id,'login',NEW.device);
 PERFORM public.queue_notification(NEW.user_id,NEW.user_id,'login_alert','session',NEW.id,'login:'||NEW.id::text,'{}');
 RETURN NEW;
END $$;
CREATE TRIGGER record_login AFTER INSERT ON public.account_sessions FOR EACH ROW EXECUTE FUNCTION public.record_login_event();
REVOKE ALL ON FUNCTION public.record_login_event() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_login_event() TO service_role;
-- Every producer, including older recruitment triggers, respects the same delivery matrix.
CREATE FUNCTION public.apply_notification_preferences() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.user_settings; p public.notification_preferences; legacy text; enabled boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM public.blocked_users WHERE (blocker_id=NEW.recipient_id AND blocked_id=NEW.actor_id) OR (blocker_id=NEW.actor_id AND blocked_id=NEW.recipient_id)) THEN RETURN NULL; END IF;
 SELECT * INTO s FROM public.user_settings WHERE user_id=NEW.recipient_id;
 SELECT * INTO p FROM public.notification_preferences WHERE user_id=NEW.recipient_id AND event=NEW.type::text;
 legacy:=CASE NEW.type::text WHEN 'like' THEN 'notify_likes' WHEN 'highlight_like' THEN 'notify_likes' WHEN 'comment' THEN 'notify_comments' WHEN 'highlight_comment' THEN 'notify_comments' WHEN 'follow' THEN 'notify_follows' WHEN 'message' THEN 'notify_messages' WHEN 'message_request' THEN 'notify_messages' WHEN 'mention' THEN 'notify_mentions' WHEN 'endorsement' THEN 'notify_endorsements' WHEN 'shortlist' THEN 'notify_shortlists' END;
 IF legacy IS NOT NULL AND (to_jsonb(s)->>legacy)::boolean=false THEN RETURN NULL; END IF;
 IF NEW.entity_type='conversation' AND EXISTS(SELECT 1 FROM public.conversation_preferences WHERE conversation_id=NEW.entity_id AND user_id=NEW.recipient_id AND (muted OR blocked)) THEN RETURN NULL; END IF;
 NEW.in_app:=coalesce(p.in_app,true);
 enabled:=NEW.in_app OR (coalesce(p.email,false) AND coalesce(s.notify_email_enabled,false)) OR (coalesce(p.push,true) AND coalesce(s.notify_push_enabled,true));
 IF NOT enabled THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.enqueue_notification_channels() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.user_settings; p public.notification_preferences;
BEGIN
 SELECT * INTO s FROM public.user_settings WHERE user_id=NEW.recipient_id;
 SELECT * INTO p FROM public.notification_preferences WHERE user_id=NEW.recipient_id AND event=NEW.type::text;
 IF coalesce(p.email,false) AND coalesce(s.notify_email_enabled,false) THEN INSERT INTO public.notification_deliveries(notification_id,channel) VALUES(NEW.id,'email') ON CONFLICT DO NOTHING; END IF;
 IF coalesce(p.push,true) AND coalesce(s.notify_push_enabled,true) THEN INSERT INTO public.notification_deliveries(notification_id,channel) VALUES(NEW.id,'push') ON CONFLICT DO NOTHING; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_preferences BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.apply_notification_preferences();
CREATE TRIGGER notification_channels AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.enqueue_notification_channels();
REVOKE ALL ON FUNCTION public.apply_notification_preferences(),public.enqueue_notification_channels() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_notification_preferences(),public.enqueue_notification_channels() TO service_role;
CREATE FUNCTION public.notify_video_milestone() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE milestone int;
BEGIN
 FOREACH milestone IN ARRAY ARRAY[100,1000,10000,100000,1000000] LOOP
  IF NEW.views_count>=milestone AND OLD.views_count<milestone THEN PERFORM public.queue_notification(NEW.uploader_id,NEW.uploader_id,'highlight_milestone','video',NEW.id,'milestone:'||NEW.id::text||':'||milestone::text,jsonb_build_object('views',milestone)); END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER video_milestone AFTER UPDATE OF views_count ON public.videos FOR EACH ROW EXECUTE FUNCTION public.notify_video_milestone();
REVOKE ALL ON FUNCTION public.notify_video_milestone() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notify_video_milestone() TO service_role;
-- Bounded, repeatable community job; a receipt also records opt-outs to avoid rescanning them forever.
CREATE TABLE public.community_event_receipts(user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,event_key text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,event_key));
ALTER TABLE public.community_event_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_event_receipts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.community_event_receipts TO service_role;
CREATE FUNCTION public.queue_community_notifications() RETURNS int LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r record; total int:=0;
BEGIN
 FOR r IN
  WITH candidates AS (
   SELECT v.user_id,p.author_id,p.id,'poll_result'::text event,'poll-result:'||p.id::text event_key FROM public.poll_votes v JOIN public.polls poll ON poll.post_id=v.post_id JOIN public.posts p ON p.id=v.post_id WHERE poll.closes_at<=now() AND poll.closes_at>now()-interval '7 days'
   UNION ALL
   SELECT f.follower_id,p.author_id,p.id,'match_thread','match-thread:'||p.id::text FROM public.posts p JOIN public.follows f ON f.following_id=p.author_id WHERE p.created_at>now()-interval '1 day' AND p.tags && ARRAY['match-day','match thread','match_thread','matchday']
   UNION ALL
   SELECT f.follower_id,p.author_id,p.id,'trending_discussion','trending:'||p.id::text FROM public.posts p JOIN public.follows f ON f.following_id=p.author_id WHERE p.created_at>now()-interval '1 day' AND p.comments_count>=20
  ) SELECT c.* FROM candidates c JOIN public.posts p ON p.id=c.id JOIN public.user_settings s ON s.user_id=p.author_id WHERE c.user_id<>c.author_id AND s.profile_visibility<>'private' AND (p.visibility='public' OR EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=c.user_id AND f.following_id=p.author_id)) AND NOT EXISTS(SELECT 1 FROM public.community_event_receipts receipt WHERE receipt.user_id=c.user_id AND receipt.event_key=c.event_key) LIMIT 500
 LOOP
  INSERT INTO public.community_event_receipts(user_id,event_key) VALUES(r.user_id,r.event_key) ON CONFLICT DO NOTHING;
  IF FOUND THEN PERFORM public.queue_notification(r.user_id,r.author_id,r.event,'post',r.id,r.event_key,'{}'); total:=total+1; END IF;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.queue_community_notifications() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_community_notifications() TO service_role;
CREATE TABLE public.billing_checkouts(user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,plan text NOT NULL,request_key uuid NOT NULL DEFAULT gen_random_uuid(),session_id text,url text,expires_at timestamptz NOT NULL DEFAULT now()+interval '45 minutes');
ALTER TABLE public.billing_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_checkouts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.billing_checkouts TO service_role;
CREATE FUNCTION public.claim_billing_checkout(actor uuid,plan_name text) RETURNS public.billing_checkouts LANGUAGE plpgsql SET search_path='' AS $$
DECLARE checkout public.billing_checkouts;
BEGIN
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.billing_subscriptions WHERE user_id=actor AND status IN ('active','trialing','past_due','unpaid','incomplete')) THEN RAISE EXCEPTION 'Manage the existing subscription'; END IF;
 SELECT * INTO checkout FROM public.billing_checkouts WHERE user_id=actor FOR UPDATE;
 IF FOUND AND checkout.expires_at>now() THEN
  IF checkout.plan<>plan_name THEN RAISE EXCEPTION 'Cancel the pending checkout before selecting another plan'; END IF;
  RETURN checkout;
 END IF;
 INSERT INTO public.billing_checkouts(user_id,plan) VALUES(actor,plan_name) ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan,request_key=excluded.request_key,session_id=NULL,url=NULL,expires_at=excluded.expires_at RETURNING * INTO checkout;
 RETURN checkout;
END $$;
REVOKE ALL ON FUNCTION public.claim_billing_checkout(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_billing_checkout(uuid,text) TO service_role;
CREATE FUNCTION public.record_call_message() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE label text;
BEGIN
 label:=CASE WHEN TG_OP='INSERT' THEN initcap(NEW.kind)||' call' ELSE 'Call '||NEW.status END;
 IF TG_OP='INSERT' THEN
  INSERT INTO public.messages(conversation_id,sender_id,content,kind,payload) VALUES(NEW.conversation_id,NEW.caller_id,label,'call',jsonb_build_object('call_id',NEW.id));
  UPDATE public.conversations SET last_message=label,last_message_at=now() WHERE id=NEW.conversation_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER call_message AFTER INSERT ON public.calls FOR EACH ROW EXECUTE FUNCTION public.record_call_message();
REVOKE ALL ON FUNCTION public.record_call_message() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_call_message() TO service_role;

ALTER TABLE public.message_attachments ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
UPDATE public.message_attachments a SET created_at=m.created_at FROM public.messages m WHERE m.id=a.message_id;
CREATE INDEX ON public.messages(conversation_id,created_at DESC,id);
CREATE INDEX ON public.message_attachments(created_at DESC);

-- Keep older verification clients compatible during a rolling API update.
CREATE FUNCTION public.default_verification_role() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.role IS NULL THEN SELECT user_type INTO NEW.role FROM public.profiles WHERE id=NEW.user_id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER default_verification_role BEFORE INSERT ON public.verification_requests FOR EACH ROW EXECUTE FUNCTION public.default_verification_role();
REVOKE ALL ON FUNCTION public.default_verification_role() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.default_verification_role() TO service_role;
