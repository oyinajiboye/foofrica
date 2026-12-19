# Mockup backend support

The API now includes the backend contracts for the features identified in `../MOCKUP_REVIEW.md`. Existing feed, profiles, posts, highlights, recruitment, verification, shortlists, polls, blocks, uploads, and onboarding endpoints remain available.

All endpoints below use the existing `{ success, data }` response convention and a Supabase bearer access token, except the signed Stripe webhook and secret-protected jobs. User IDs, administrative permissions, role verification, prices, and redirect destinations come from the server. Tables and mutation RPCs are accessible only to `service_role`; browsers use Fastify.

## Account, layers, security

| Method and path | Contract |
| --- | --- |
| `GET /api/settings/account` | Current email, confirmed phone, connected identities, and MFA factor summaries. Does not expose MFA secrets. |
| `PUT /api/settings/account/profile` | Optional `location`, `website_url`, `country`, `city`. Strict validation. |
| `PUT /api/settings/account/email` | `new_email`, `password`. Requests Supabase email confirmation. Does not immediately declare the new address verified. |
| `PUT /api/settings/account/phone` | E.164 `phone`. Sends a phone-change OTP through the configured Supabase SMS provider. |
| `POST /api/settings/account/phone/verify` | `phone`, `token`. Completes confirmation; store refreshed credentials if returned. |
| `POST /api/settings/account/identities/:provider` | `google` or `apple`; returns OAuth URL and PKCE verifier. Retain the verifier in browser session storage and use the existing `/api/auth/exchange` callback. |
| `DELETE /api/settings/account/identities/:id` | Unlinks an owned identity. Supabase prevents removing the last identity. |
| `GET /api/settings/layers` | Active role and all enabled layers with individual verification status. |
| `POST /api/settings/layers` | `{ "role": "player" }`; enables a layer and creates its role-specific profile. Never grants verification. |
| `PUT /api/settings/layers/:role/active` | Activates an enabled layer. Existing role-specific actions use this active context. Refresh `/api/auth/me` afterward. |
| `DELETE /api/settings/layers/:role` | Removes an inactive layer; active recruitment/verification commitments prevent removal. Historical profile details are retained. |
| `POST /api/recruitment/verification` | Existing evidence fields plus optional `role` (defaults to active). Reviews verify the submitted layer, even if the user changes active roles. |
| `GET /api/settings/security/sessions` | Observed API sessions, device labels, last activity, and current-session marker. No tokens or IP addresses are returned. |
| `DELETE /api/settings/security/sessions/:id` | Revokes one owned session. A refreshed token with the same session ID remains blocked. |
| `DELETE /api/settings/security/sessions` | Signs out other devices. |
| `GET /api/settings/security/events` | Paginated login/account-security history. |
| `POST /api/settings/security/mfa` | Optional `friendly_name`; enrolls TOTP and returns the enrollment QR/secret once. |
| `POST /api/settings/security/mfa/:id/challenge` | Creates a challenge. |
| `POST /api/settings/security/mfa/:id/verify` | `challenge_id`, six-digit `code`; returns upgraded credentials. Replace the client's access/refresh tokens. |
| `DELETE /api/settings/security/mfa/:id` | Unenrolls a factor using a verified session. |

Once a verified factor exists, protected API access requires AAL2. AAL1 sessions can retrieve factor summaries and complete a challenge. The client must implement this challenge screen before enabling MFA in its UI. Device labels are descriptive browser User-Agent values, not trusted device identities. The device list starts recording sessions when the new backend is deployed.

The legacy `/api/settings/account/role` endpoint retains its previous single-role-switch contract for old clients. New clients should use `/layers` so verification and profile layers are retained.

## Settings and enforcement

`GET/PUT /api/settings` accepts the existing preferences plus the fields in `src/domain/mockup.ts`:

- Language (BCP 47), IANA timezone, member-only visibility, search/recruiter/highlight visibility, physical measurements, statistics, club history, and activity visibility.
- DM policies `everyone`, `followers`, `following`, `verified`, `nobody`; message approval, unknown sender requests, trial invites, highlight requests, coach feedback, and messaging safety controls.
- Local/country/Africa/global content preferences; discovery positions, countries, age range, verified profiles, activity within 30 days, and profiles with ready highlights.
- Autoplay, low-data mode, preferred video quality, tactical/debate/poll/trial content, sensitive/reported content, and up to 100 unique muted words/hashtags.

Privacy is enforced on profile payloads, direct statistics/career endpoints, activity lists, discovery and messaging. Muted words/content/geography affect feed selection. Playback preferences are persisted for the video client to apply. Missing geographical data is treated as global content. The message safety checks reject known unsafe URL schemes/local-network links and obvious requests for credentials; they are deterministic checks, not a URL reputation service.

`GET /api/profiles/:id/activity/:kind` supports `likes`, `reposts`, `saved`, with per-activity privacy. Saved activity defaults to private. Existing block/mute endpoints remain supported; conversation preferences additionally accept `blocked`.

## Messages, trial cards, shared media, calls

| Method and path | Contract |
| --- | --- |
| `POST /api/messages/conversations` | Existing `recipient_id`, `message`; atomically creates/reuses a conversation and sends its initial message. Returns `request_status`. Pending requests allow one initial message. |
| `PUT /api/messages/conversations/:id/request` | Recipient-only `{ "status": "accepted" }` or `declined`. |
| `PUT /api/conversation-controls/:id/preferences` | Optional `pinned`, `muted`, `blocked`. |
| `GET /api/messages/conversations/:id/media` | Paginated attachment metadata; downloads continue through `/api/messages/attachments/:id`, with short-lived signed URLs. |
| `GET /api/messages/conversations/:id/shared-posts` | Paginated shared posts still visible to the current participant. |
| `POST /api/messages/conversations/:id/cards` | `kind` (`highlight_request`, `coach_feedback`, `shared_post`), `content`, optional `post_id`. Enforces sender role, recipient preferences, and shared-post visibility. |
| `POST /api/messages/invitations` | Verified club/scout/coach: `recipient_id`, `title`, `location`, `starts_at`, `expires_at`, optional `details`, `opportunity_id`. Recipient needs a player layer. Expiration must be future and precede the trial. |
| `GET /api/messages/invitations` | Paginated sent/received invitations. |
| `GET /api/messages/invitations/:id` | Current invitation state, including computed expiration. |
| `PUT /api/messages/invitations/:id` | Recipient accepts/declines; sender cancels. One atomic transition while pending and unexpired. |
| `GET /api/messages/calls/config` | ICE server configuration, expiring TURN credentials, and polling interval. |
| `GET /api/messages/calls` | Current incoming/outgoing live calls. |
| `POST /api/messages/conversations/:id/calls` | `{ "kind": "audio" }` or `video`; accepted conversation required. One live call per conversation. |
| `GET /api/messages/calls/:id` | Owned call history/state. |
| `PUT /api/messages/calls/:id` | Callee accepts/declines; either participant ends. Unanswered calls expire after 60 seconds; accepted calls have a four-hour maximum. |
| `POST /api/messages/calls/:id/signals` | After acceptance, `kind` (`offer`, `answer`, `ice`) plus validated WebRTC `payload`. Only caller offers and callee answers. |
| `GET /api/messages/calls/:id/signals?after=0` | Ordered peer signals and cursor IDs, up to 100 per request. |

Messages include `kind` and `payload`; trial/call cards use `invitation_id`/`call_id` to load live state. The browser owns `getUserMedia` and `RTCPeerConnection`: accept call, exchange offer/answer and ICE candidates, then end the call and stop media tracks. This backend supplies signaling and TURN credentials; it does not record or proxy call media. Calls across restrictive networks require a configured TURN server. Chromium media permissions and two-device connectivity need an end-to-end client test.

## Notifications

`GET/PUT /api/notifications/preferences` provides the full event-by-channel matrix. PUT accepts `{ "preferences": [{ "event": "trial_invitation", "in_app": true, "email": true, "push": true }] }`. Global push/email switches still apply; legacy event switches continue to work.

Events: likes, comments, reposts, mentions, followers, highlight likes/comments/saves/view milestones, scout/club views, shortlists, trial invitations/replies, messages/requests, match threads, poll results, trending discussions, verification, login/account alerts, endorsements, opportunities, applications, squad changes, calls. A saved-highlight notification identifies the saver only when their saved activity is public.

`GET /api/notifications` accepts a validated `type` filter in addition to pagination/unread filtering. `GET /api/notifications/analytics` returns unread count, last-seven-day count, and counts by event type. Existing read/delete endpoints remain.

Database triggers apply preferences to all producers, including older recruitment triggers. Selected external channels are queued transactionally. Workers lease rows with `SKIP LOCKED`, retry up to five attempts, and record delivery status. Email uses Resend idempotency keys; push is at-least-once and clients should deduplicate on `notification_id`. Failed jobs remain inspectable in `notification_deliveries`.

Community jobs notify poll voters when a poll closes and followers about tagged match threads or discussions reaching 20 comments. Match tags: `match-day`, `match thread`, `match_thread`, `matchday`. Jobs process up to 500 recipients per call and store receipts to avoid replaying events or repeatedly scanning opt-outs. Highlight view milestones are 100, 1,000, 10,000, 100,000, and 1,000,000 views.

## Support, data, billing

Support tickets:

- `GET/POST /api/support/tickets`; create with `category` (`account`, `billing`, `bug`, `safety`, `feedback`, `other`), `subject`, `message`.
- `GET /api/support/tickets/:id`; owner or administrator, paginated replies.
- `POST /api/support/tickets/:id/replies` with `body`.
- `PUT /api/support/tickets/:id` with `status` (`open`, `pending`, `resolved`).
- `GET /api/support/admin/tickets`; unresolved tickets for administrators.

Exports: `GET /api/account-data/export/:dataset?page=1` supports `account`, `conversation_messages`, `profile`, `media`, `settings`, `notifications`, `security`, `posts`, `comments`, `messages`, `applications`, `role_history`. Pages contain up to 500 records and `hasMore`. `GET /api/account-data/export` provides the dataset manifest. `account` includes identity and role profiles; `messages` contains the user's own sent messages, while `conversation_messages` includes both sides of conversations they can currently access. These are owner-scoped structured exports. Media export contains references, not a downloadable binary archive. `GET/POST/DELETE /api/account-data/history/:kind` supports `search` and `watch`; POST takes `{ "value": "..." }` (video UUID for watch history). Existing recommendation-history clearing remains.

Billing:

- `GET /api/billing/plans` returns configured Stripe plan prices/currencies/intervals; no amounts are hardcoded.
- `GET /api/billing` returns subscription state and current plan.
- `POST /api/billing/checkout` takes `plan` (`player_pro`, `scout_pro`, `club_pro`, `fan_plus`) and UUID `request_id`. Server-owned checkout claims prevent concurrent sessions for different plans and provide stable provider idempotency.
- `DELETE /api/billing/checkout` expires a pending provider checkout before allowing another plan.
- `POST /api/billing/portal` returns the hosted customer portal for the authenticated account.
- `POST /api/billing/webhook` validates the raw Stripe signature, handles subscription created/updated/deleted events, fetches canonical provider state, and applies events idempotently. Older events cannot restore a canceled subscription.

Only verified webhook state grants a paid plan. A checkout success redirect does not grant one. Subscription state is implemented; product-specific paid quotas are not invented from the design. Active subscriptions must be canceled before account deletion.

## Configuration and operation

The migration is `supabase/migrations/20260912171107_mockup_backend_features.sql`. It has been applied to the connected Footfrica Supabase project (`oxdnavtmnwfwquyserhy`), with recorded version `20260912171107`. Apply it before running this backend against another database. The migration was created with `supabase migration new` and its filename synchronized to the recorded remote version; it is additive except for extending existing settings constraints and replacing verification/notification behavior. Existing migrations are unchanged.

Optional integrations are documented in `.env.example`:

1. Supabase: enable manual identity linking and configure Google/Apple callbacks; configure an SMS provider and phone changes; enable TOTP and secure email confirmation. Configure the frontend callback URL allowlist.
2. Stripe: create recurring prices, supply the four price IDs/secret key/webhook secret, configure the customer portal, and subscribe the webhook to `customer.subscription.created`, `.updated`, `.deleted`. Use test mode first.
3. Email: configure Resend and a verified sender address. Push uses the existing Firebase credentials and device tokens.
4. Calls: configure STUN/TURN; TURN credentials use coturn's shared-secret REST authentication.
5. Scheduler: send `Authorization: Bearer <JOBS_SECRET>` to `POST /api/jobs/community` and `/api/jobs/notifications` every minute, and `/api/jobs/cleanup` hourly. Repeat community batches while `queued` is 500. Cleanup expires calls, removes old signaling payloads, and retains search/watch history for 90 days.

No provider accounts, paid products, cron schedules, or live charges are created by the migration. Unconfigured billing/auth delivery services report their unavailable state. Secrets remain server-side.

## Validation

- `npm test`: **58 tests passed**, including the TypeScript build and API/domain tests; network calls are replaced with explicit fixtures.
- `npm run test:db`: **passed** all migrations plus transaction/constraint/RLS assertions in a disposable **local** PostgreSQL database. Set `PGHOST`, `PGPORT`, `PGUSER`, and optionally `PSQL_BIN`. The harness rejects remote hosts. Its minimal `auth`/`storage` tables are test scaffolding, not a substitute for Supabase Auth integration tests.
- Provider credential flows, Stripe test-mode checkout, scheduled delivery, and real two-browser WebRTC remain deployment integration checks.

The new backend contracts are ready for the corresponding frontend controls. The earlier visual-review Chromium fixtures do not verify these new endpoints. Account MFA, trial cards, calls, billing, and notification matrices need client wiring before those controls can be presented as working end to end.

Post-migration checks confirmed all 16 new tables have RLS enabled and deny anonymous reads and direct authenticated inserts. The Supabase advisor reported no new warnings. It retains 19 pre-existing [mutable function search-path warnings](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable) and two pre-existing [extensions in the public schema](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public). The no-policy informational notices are expected for this server-only access model: table grants and RPC execution are revoked from browser roles.
