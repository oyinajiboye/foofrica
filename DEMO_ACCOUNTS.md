# Footfrica Client Demo Accounts

**Shared Demo Password:** `Footfrica2026!`  
**Supabase Project:** `oxdnavtmnwfwquyserhy` (`https://oxdnavtmnwfwquyserhy.supabase.co`)

## 10 Demo Accounts

| # | Role | Name | Username | Email | Password | Best Things to Test |
|---|---|---|---|---|---|---|
| 1 | Super Admin | Ngozi Eze | `@ngozi_admin` | `admin@footfrica.com` | `Footfrica2026!` | `/admin` console, verification queue (Kofi Mensah), safety case `SC-2026-001`, moderation rules |
| 2 | Player (Verified) | Tunde Adeyemi | `@tunde4real` | `tunde@footfrica.com` | `Footfrica2026!` | Player CV & stats (`LW`), Coach Musa endorsements, pending trial invite from Emeka Scout |
| 3 | Player (Unverified) | Chiamaka Nwosu | `@chiamaka_st` | `chiamaka@footfrica.com` | `Footfrica2026!` | Open-to-trials striker (`ST`), showcase application, pending squad request, support ticket |
| 4 | Player (Verified) | Kwame Boateng | `@kwame_cm` | `kwame@footfrica.com` | `Footfrica2026!` | Ghana-based `CM`, scout shortlist target, community discussions |
| 5 | Club / Academy (Verified) | Mainland Football Academy | `@mainlandfa` | `mainland@footfrica.com` | `Footfrica2026!` | Squad management, open `Lagos U21 Open Scouting Showcase`, incoming applicant review |
| 6 | Club / Academy (Verified) | Lagos United FC | `@lagosunited` | `lagosunited@footfrica.com` | `Footfrica2026!` | `NNL Pre-Season First-Team Trials`, pending squad membership from Chiamaka |
| 7 | Scout (Verified) | Emeka Obi | `@emeka_scout` | `scout@footfrica.com` | `Footfrica2026!` | Player discovery filters, shortlist (`West Africa U21 Targets`), trial invitation thread with Tunde |
| 8 | Scout (Pending Verification) | Kofi Mensah | `@kofi_agent` | `kofi@footfrica.com` | `Footfrica2026!` | Unverified scout experience & pending verification request visible in `/admin` |
| 9 | Coach (Verified) | Coach Musa Bello | `@coachmusa` | `coach@footfrica.com` | `Footfrica2026!` | Player endorsements, tactical breakdown post (`4-3-3` high press) |
| 10 | Fan / Pundit (Contributor) | Ada Okonkwo | `@ada_tactics` | `ada@footfrica.com` | `Footfrica2026!` | Fan communities (`NPFL Matchday Central`, `African Tactics Room`), live match thread, fan poll |

## Live Database Status

- **Supabase (`oxdnavtmnwfwquyserhy`):** LIVE and healthy.
  - Migration `admin_console_and_communities` applied.
  - Seeded: 10 auth users & profiles, 9 posts (including tactical analysis & active poll), 3 communities, 2 match threads, 2 open trial opportunities, 2 conversations, 4 messages, 1 trial invitation, 1 verification request, 1 safety case (`SC-2026-001`), and 1 support ticket.
- **Web + Admin Console (Vercel):** Ready to deploy once Vercel plugin sign-in is completed.
- **Backend API (Railway):** `Dockerfile` and `railway.json` ready in `app/server/` (requires `SUPABASE_SERVICE_ROLE_KEY` and Railway plugin connection).
- **Mobile App (Android `.apk` / iOS Preview):** Expo project configured in `mobile/` (`eas.json` preview profile outputs direct-install Android `.apk`; iOS ready for Expo Go or ad-hoc EAS build).
