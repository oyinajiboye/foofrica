-- Admin Console, Safety/Moderation Operations, and Fan Communities / Match Threads
-- Access remains through the authenticated Fastify API only (service_role).

-- ─── 1. Admin Roles & Team Members ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.admin_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_roles (name, slug, description, permissions) VALUES
  ('Super Admin', 'super_admin', 'Full access to every console area', '{"overview":true,"users":true,"verification":true,"moderation":true,"highlights":true,"safety":true,"messages":true,"analytics":true,"settings":true,"team":true,"danger":true}'::jsonb),
  ('Operations Admin', 'operations_admin', 'Users, opportunities, and verification', '{"overview":true,"users":true,"verification":true,"moderation":true,"highlights":true,"safety":false,"messages":false,"analytics":true,"settings":false,"team":false,"danger":false}'::jsonb),
  ('Trust & Safety', 'trust_safety', 'Reports, safety cases, and message review', '{"overview":true,"users":true,"verification":false,"moderation":true,"highlights":true,"safety":true,"messages":true,"analytics":true,"settings":false,"team":false,"danger":false}'::jsonb),
  ('Content Moderator', 'content_moderator', 'Posts, comments, and highlight video review', '{"overview":true,"users":false,"verification":false,"moderation":true,"highlights":true,"safety":false,"messages":false,"analytics":false,"settings":false,"team":false,"danger":false}'::jsonb),
  ('Support Admin', 'support_admin', 'Support tickets and user assistance', '{"overview":true,"users":true,"verification":false,"moderation":false,"highlights":false,"safety":false,"messages":false,"analytics":false,"settings":false,"team":false,"danger":false}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_members (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.admin_roles(id) ON DELETE RESTRICT,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'disabled')),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

-- ─── 2. Admin Notes, Restrictions, Suspensions & Info Requests ───────────────

CREATE TABLE IF NOT EXISTS public.admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('user', 'report', 'highlight', 'conversation', 'verification', 'safety_case')),
  target_id uuid NOT NULL,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'safety', 'verification', 'moderation', 'billing')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_notes_target ON public.admin_notes(target_type, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_restrictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restriction_type text NOT NULL CHECK (restriction_type IN (
    'messaging', 'posting', 'comments', 'highlights_upload',
    'opportunity_posting', 'profile_discovery', 'messages_to_players',
    'messages_to_minors', 'trial_invites', 'external_links',
    'force_requests', 'require_verification'
  )),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_restrictions_active ON public.user_restrictions(user_id, active) WHERE active;

CREATE TABLE IF NOT EXISTS public.user_suspensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('suspension', 'ban')),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 2000),
  duration_hours integer CHECK (duration_hours IS NULL OR duration_hours > 0),
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  lifted_at timestamptz,
  lifted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_user_suspensions_active ON public.user_suspensions(user_id) WHERE active;

CREATE TABLE IF NOT EXISTS public.info_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('user', 'highlight', 'verification')),
  target_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  requested_items text[] NOT NULL DEFAULT '{}',
  message text NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'resolved')),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_info_requests_user ON public.info_requests(user_id, created_at DESC);

-- ─── 3. Highlight Reviews & Safety Cases ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.highlight_reviews (
  video_id uuid PRIMARY KEY REFERENCES public.videos(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'flagged', 'removed', 'escalated')),
  severity text NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high', 'urgent')),
  flag_reason text,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_team text,
  metadata_reviewed boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_highlight_reviews_status ON public.highlight_reviews(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.safety_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_code text NOT NULL UNIQUE,
  source_type text NOT NULL CHECK (source_type IN ('report', 'message', 'highlight', 'trial', 'profile', 'automated')),
  source_id uuid,
  subject_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  reason text NOT NULL,
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'escalated', 'resolved', 'dismissed')),
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  risk_signals jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_safety_cases_status_severity ON public.safety_cases(status, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_safety_cases_subject ON public.safety_cases(subject_user_id);

-- ─── 4. Moderation Rules, Platform Settings & Audit Log ──────────────────────

CREATE TABLE IF NOT EXISTS public.moderation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  scope text[] NOT NULL DEFAULT '{}',
  rule_type text NOT NULL DEFAULT 'keyword' CHECK (rule_type IN ('keyword', 'pattern', 'threshold', 'safety')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.moderation_rules (name, description, scope, rule_type, config, enabled) VALUES
  ('Auto-flag harassment keywords', 'Flags abusive or harassing language across posts, comments, and direct messages', ARRAY['posts', 'comments', 'messages'], 'keyword', '{"keywords":["scam","fraud","idiot","stupid"]}'::jsonb, true),
  ('Auto-flag scam and payment language', 'Detects upfront payment requests in trial invitations and messages', ARRAY['messages', 'opportunities'], 'pattern', '{"keywords":["registration fee","send money","pay first","momo","transfer before venue"]}'::jsonb, true),
  ('Payment request detection', 'Automated safety monitoring for fee-for-trial solicitation', ARRAY['messages'], 'safety', '{"confidence":"high"}'::jsonb, true),
  ('Unsafe link detection', 'Blocks suspicious external redirects and unverified payment links', ARRAY['messages', 'posts'], 'safety', '{"block_untrusted_schemes":true}'::jsonb, true),
  ('Mass message detection', 'Detects high outbound messaging volume to multiple players', ARRAY['messages'], 'threshold', '{"max_recipients_per_hour":20}'::jsonb, true)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_platform_settings (key, value) VALUES
  ('verification_rules', '{"player":{"manual_review":true,"require_endorsement":true,"require_photo":true,"require_football_details":true,"highlight_optional":true},"club":{"require_registration_proof":true,"require_official_email":true},"scout":{"require_credentials":true},"coach":{"require_license":true}}'::jsonb),
  ('safety_automation', '{"payment_request_detection":true,"unsafe_link_detection":true,"mass_message_detection":true,"underage_protection":true}'::jsonb),
  ('admin_notifications', '{"verification":{"in_app":true,"email":true,"push":false},"urgent_safety":{"in_app":true,"email":true,"push":true},"message_alerts":{"in_app":true,"email":true,"push":false},"highlight_flags":{"in_app":true,"email":false,"push":false}}'::jsonb),
  ('platform_defaults', '{"default_country":"Nigeria","default_language":"en","supported_countries":["Nigeria","Ghana","Kenya","South Africa","Cameroon","Senegal"],"maintenance_mode":false}'::jsonb),
  ('admin_security', '{"require_2fa_for_admins":true,"session_timeout_minutes":120,"audit_retention_days":365}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  area text NOT NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_area ON public.admin_audit_logs(area, created_at DESC);

-- ─── 5. Fan Communities & Match Threads (PRD P1) ─────────────────────────────

CREATE TABLE IF NOT EXISTS public.communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,60}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 3 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('league', 'club', 'tactics', 'region', 'general')),
  cover_url text,
  avatar_url text,
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_count integer NOT NULL DEFAULT 1,
  is_official boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_communities_category ON public.communities(category, member_count DESC);

CREATE TABLE IF NOT EXISTS public.community_members (
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'admin')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_members_user ON public.community_members(user_id);

CREATE TABLE IF NOT EXISTS public.match_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  home_team text NOT NULL CHECK (length(home_team) BETWEEN 2 AND 80),
  away_team text NOT NULL CHECK (length(away_team) BETWEEN 2 AND 80),
  competition text NOT NULL CHECK (length(competition) BETWEEN 2 AND 100),
  kickoff_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'live', 'finished')),
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_match_threads_status ON public.match_threads(status, kickoff_at DESC);

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS community_id uuid REFERENCES public.communities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS analysis_meta jsonb;
CREATE INDEX IF NOT EXISTS idx_posts_community ON public.posts(community_id, created_at DESC) WHERE community_id IS NOT NULL;

ALTER TABLE public.fan_profiles
  ADD COLUMN IF NOT EXISTS reputation_points integer NOT NULL DEFAULT 0;

-- ─── 6. Server-Only RLS & Grants ─────────────────────────────────────────────

DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'admin_roles', 'admin_members', 'admin_notes', 'user_restrictions',
    'user_suspensions', 'info_requests', 'highlight_reviews', 'safety_cases',
    'moderation_rules', 'admin_platform_settings', 'admin_audit_logs',
    'communities', 'community_members', 'match_threads'
  ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl);
  END LOOP;
END $$;
