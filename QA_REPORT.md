# Footfrica Web & Admin Live QA Report

**Targets:** `https://www.footfrica.com` & `https://www.footfrica.com/admin`  
**API:** `https://footfrica-api-production.up.railway.app`  
**Database:** Supabase (`oxdnavtmnwfwquyserhy`)

---

## P0 — Critical Functional Failures

1. **Profile & Players Directory `PGRST201` Ambiguous Foreign Key Errors (`404` / `500`)**
   - **Symptom:** `GET /api/profiles/:id` returned `404` and `GET /api/directory?role=player` returned `500` because PostgREST encountered multiple foreign key relationships between `profiles` and `player_profiles` (`profile_id` and `current_club_id`), `coach_profiles` (`profile_id` and `current_club_id`), and `fan_profiles` (`profile_id` and `favorite_club_id`).
   - **Fix:** Disambiguated all PostgREST embeds with explicit constraint hints (`!player_profiles_profile_id_fkey`, `!club_profiles_profile_id_fkey`, `!scout_profiles_profile_id_fkey`, `!coach_profiles_profile_id_fkey`, `!fan_profiles_profile_id_fkey`) across:
     - `app/server/src/routes/profiles.ts`
     - `app/server/src/routes/directory.ts`
     - `app/server/src/routes/coaches.ts`
     - `app/server/src/routes/players.ts`
     - `app/server/src/routes/scouts.ts`
     - `app/server/src/routes/accountData.ts`
     - `app/server/src/routes/recruitment.ts`
     - `app/server/src/services/search.service.ts`

2. **Admin Overview Verification Queue Column Error**
   - **Symptom:** `/api/admin/overview` failed to load the verification queue because `verification_requests` was queried for `note` instead of `notes`.
   - **Fix:** Updated `app/server/src/routes/admin/ops.ts` to select `notes`.

3. **Missing Email on Login Profile Payload**
   - **Symptom:** `POST /api/auth/login` omitted `email` on the returned `profile` object, affecting account display.
   - **Fix:** Merged `email: user.email` into the returned `profile` in `app/server/src/routes/auth.ts`.

4. **Seeded Trial Invitation Message Missing `invitation_id`**
   - **Symptom:** Seeded message `88888888-8888-4888-8888-000000000013` in `public.messages` lacked `invitation_id` in its payload, preventing the trial invitation card from linking properly.
   - **Fix:** Updated `public.messages` row `88888888-8888-4888-8888-000000000013` in Supabase with `invitation_id: '88888888-8888-4888-8888-000000000021'` and added fallback `invitation_id || trial_invitation_id` in `app/src/pages/MessagesPage.jsx`.

---

## P1 — Major UX, Contrast, Navigation & State Bugs

1. **Admin Console Light-Theme Heading & Label Contrast Leak**
   - **Symptom:** Global `h1..h6 { color: #f0f4f2 }` from `app/src/index.css` made headings invisible/low-contrast on light Admin Console backgrounds, login page, drawers, and modals; `<Suspense>` fallback also flashed dark text/background mismatch.
   - **Fix:** Added scoped dark-ink `--adm-text` overrides in `app/src/admin/styles/admin.css` for `.adm-shell`, `.adm-login-page`, `.adm-drawer`, and `.adm-modal`, raised drawer/modal backdrop z-indexes (`1100` / `1200`), and styled the `/admin/*` `<Suspense>` fallback in `app/src/App.jsx`.

2. **Admin Console Unauthenticated Request Races & Missing Verification Route**
   - **Symptom:** Admin pages fired API requests before `accessToken` was hydrated, producing transient error banners; `/admin/verification` had no dedicated sidebar item/route; Platform Settings dumped raw JSON for nested configs and system statuses.
   - **Fix:**
     - Guarded data fetching with `if (!accessToken) return` + error reset across `AdminOverviewPage.jsx`, `AdminAnalyticsPage.jsx`, `AdminModerationPage.jsx`, `AdminHighlightsPage.jsx`, `AdminSafetyPage.jsx`, `AdminMessagesPage.jsx`, `AdminUsersPage.jsx`, and `AdminSettingsPage.jsx`.
     - Added `/admin/verification` route and sidebar navigation (`AdminRoutes.jsx`, `AdminLayout.jsx`, `AdminUsersPage.jsx`, `AdminOverviewPage.jsx`).
     - Replaced raw JSON dumps in `AdminSettingsPage.jsx` with structured inputs and human-readable System Status labels (`Operational`, `PostgreSQL Search (Active)`, `Not Configured`).

3. **Feed Composer, Hashtags, Bookmarks & Empty States**
   - **Symptom:** Composer buttons didn't pre-select `image` or `poll` modes or route `Video` to `/upload-highlight`; inline composer lacked user `<Avatar>`; duplicate `#hashtags` appeared; `PostCard` lacked a `Save` bookmark action; empty feed and `"Lagos Elite U19 Open Trials"` typo/link needed polish.
   - **Fix:** Updated `app/src/pages/FeedPage.jsx`, `app/src/components/Poll.jsx`, and `app/src/pages/HighlightsPage.jsx`.

4. **Messages Call Controls & Composer Polish**
   - **Symptom:** Low-contrast call emoji icons, duplicate `View Profile` link in Football Actions, and resizable composer textarea.
   - **Fix:** Updated `app/src/pages/MessagesPage.jsx` (`Audio Call` / `Video Call` buttons, removed duplicate link, `resize: 'none'`) and `app/src/components/messages/CallModal.jsx` (high-contrast `#0f172a` heading + `'Calling…'` status).

5. **Header Unread Badge Flicker & Page Loading/Empty State Flashes**
   - **Symptom:** Unread notification count reset to 0 on route transitions; Notifications, Communities, Search, and Profile Layers flashed empty states before loading completed.
   - **Fix:** Added module-level `cachedUnread` in `app/src/components/AppHeader.jsx`; added loading guards in `NotificationsPage.jsx`, `CommunitiesPage.jsx`, `SearchPage.jsx`, and `ProfileLayersSection.jsx`.

---

## P2 — UI Polish & Role-Based Ergonomics

- **Role-Based Recruitment Sidebar & Readable Select Labels:** Filtered `RecruitmentPage.jsx` sidebar links by user role (`moderation` for admins, `cv` for players, `applications`/`squad` for players/clubs, `Scout watchlist` for scouts), capitalized analytics metric labels, and added `{ value, label }` select options in `RecruitmentPage.jsx` and `SettingsPage.jsx`.
- **Login & Account Copy:** Updated password placeholder in `LoginPage.jsx` to `"Enter your password"`, capitalized `'Not set'` in `AccountSection.jsx`, and fixed singular/plural counts across `Poll.jsx`, `FeedPage.jsx`, `SearchPage.jsx`, and `CommunitiesPage.jsx`.

---

## Round 2 — Live Re-Verification Fixes

1. **CORS Preflight Caching & Clean `GET` Headers (`app/server/src/index.ts`, `app/src/context/AuthContext.jsx`)**
   - Added `maxAge: 86400` to Fastify CORS config so browsers cache `OPTIONS` preflight responses for 24 hours.
   - Updated `apiFetch` in `AuthContext.jsx` to only attach `Content-Type: application/json` when `options.body !== undefined && !(options.body instanceof FormData)`.

2. **Profile Avatar Clipping & Atomic Profile + Stats Hydration (`app/src/styles/mockup-alignment.css`, `app/src/pages/ProfilePage.jsx`)**
   - Added `overflow: hidden; flex-shrink: 0;` to `.design-profile-avatar` and positioned `.design-profile-avatar img` inside the circle so portrait images never overlap the player's name/handle.
   - Updated `ProfilePage.jsx` to fetch `posts`, `career`, `stats`, `endorsements`, and `videos` in parallel before committing `setProfile` so initial render never flashes `0` stats or empty career.

3. **Search Player Stats Aggregation (`app/server/src/routes/directory.ts`)**
   - Added `show_stats` check and aggregated `player_stats` (`appearances`, `goals`, `assists`) onto `player_profile` in `GET /api/directory?role=player` so Search cards display real season totals.

4. **Messages Trial Invitation Card Fallback & Parallel Hydration (`app/src/pages/MessagesPage.jsx`)**
   - Hydrated `/api/messages/invitations/:id` in parallel with thread metadata and rendered the Trial Invitation card immediately from `inv || m.payload` whenever `m.kind === 'trial_invitation'`.

5. **Admin Verification & Analytics Loading States (`app/src/admin/pages/AdminUsersPage.jsx`, `app/src/admin/pages/AdminAnalyticsPage.jsx`)**
   - Added `loadingVerifs` and `loading` states so `/admin/verification` and `/admin/analytics` show explicit loading indicators instead of flashing empty tables or `0` KPIs before API responses settle.

---

## Round 3 — Mobile Web (390×844) & Expo Mobile Apps QA

### Mobile Web (`390×844`) Issues Fixed
1. **Admin Console Mobile Overflow (`P0`):** Fixed `.adm-shell` / `.adm-content` / `.adm-split` / `.adm-settings-grid` grid tracks to `minmax(0, 1fr)`, added `overflow-x: clip` and internal `.adm-table-wrap` scrolling, collapsed `.adm-kpi-grid` to 1 column at `<= 640px`, stacked `.adm-toolbar` filters, converted the 12-item `.adm-settings-grid` sidebar into a horizontal scroll strip on mobile, added a mobile sidebar backdrop, and kept `.adm-topbar` single-line.
2. **Feed Action Bar & Tabs (`P1` / `P2`):** Wrapped `.post-footer` at `<= 768px` so `Like`, `Comment`, `Repost`, and `Save` fit inside the card without right-edge clipping, made `.feed-tabs` horizontally scrollable, and added `.feed-mobile-shortcuts` pills for quick mobile access to Opportunities, Football CV, Communities, Search Players, and Settings.
3. **Communities, Notifications, Settings & Recruitment Nav (`P1`):** Added `flexWrap: 'wrap'` on community cards in `CommunitiesPage.jsx` so descriptions don't squeeze beside `Open` / `Joined` buttons; constrained `.design-tabs`, `.notification-filterbar`, `.design-settings-nav`, and `.ff-work-nav` to horizontal scroll strips with pill styling so nothing clips off-screen; kept `Audio Call` / `Video Call` single-line in `MessagesPage.jsx`.
4. **Search & Profile Mobile (`P2`):** Made `.srch-tabs-bar__inner` horizontally scrollable, moved Filters above Results on mobile, added spacing on `.srch-trending-item`, and displayed compact player stats (`24 apps · 14 goals · 9 assists`) on mobile search cards.

### Expo Mobile Apps (`mobile/`, iOS & Android) Issues Fixed
1. **Safe Area & Tab Bar Insets (`ui.tsx`, `(tabs)/_layout.tsx`):** Added `edges` prop to `Screen`, used `useSafeAreaInsets()` in `TabsLayout` so the tab bar clears iOS home indicators and Android gesture bars, fixed `TopBar` title truncation, and added `ring` border prop to `Avatar`.
2. **API Headers & Search Stats (`AuthContext.tsx`, `(tabs)/search.tsx`):** Avoided sending `Content-Type: application/json` on `GET` requests, switched Players search to `/api/directory?role=player`, and rendered season stats (`apps · G · A`) on mobile player cards.
3. **Highlights, Messages & Profile UX (`(tabs)/highlights.tsx`, `(tabs)/messages.tsx`, `messages/[id].tsx`, `(tabs)/profile.tsx`, `profile/[username].tsx`):** Replaced hardcoded `SCREEN_H - 62` with `onLayout` height measurement, added bookmark toggle + keyboard-aware comments modal on Highlights, added `trial_invitation_id` fallback + immediate Trial Invitation card rendering + participant title in `messages/[id].tsx`, added `Assists`, pull-to-refresh, and role-aware CTA on Profile, and handled missing profiles (`404`) cleanly.
4. **Loading States, Billing & Keyboard Handling (`index.tsx`, `communities.tsx`, `opportunities.tsx`, `notifications.tsx`, `post/[id].tsx`, `settings/[section].tsx`, `login.tsx`, `register.tsx`, `upload-highlight.tsx`):** Added `loading` + `RefreshControl` states, unread notification badge on Home header, clean notification type labels & routing, `plans.some(pl => pl.available || pl.configured)` in Billing, initial active role in Profile Layers, and `KeyboardAvoidingView` on all forms/comment bars.


