# Mockup implementation review

The reference PNGs were reviewed against the existing React routes. The implementation now shares an 80px app header, a 1584px desktop content area, green/yellow accents, neutral borders, rounded panels, and responsive page layouts. Existing uncommitted changes to routing, search, settings, and global styles were preserved.

| References | Routes | Implemented alignment |
| --- | --- | --- |
| `onboard/*.png` | `/welcome`, `/register`, `/login`, `/onboard/identity`, `/onboard/interests` | Welcome columns, preview cards, centered forms, input borders, buttons, topic pills, spacing, and typography. Welcome social sign-in uses the existing OAuth flow. |
| `home-feed/*.png` | `/feed` | Shared brand header, three columns, separate tabs/composer/highlight/post cards, compact sidebar actions, real highlight data and links, topic search navigation. |
| `profile/Profile*.png` | `/profile`, `/profile/:username` | Cover/avatar, identity and metrics, seven selectable tabs, profile editor, overview cards, highlight grid, season table and meters, career, endorsements, snapshot and availability. |
| `profile/Search.png` | `/search` | Shared header, aligned content widths, category underline, filters/results/sidebar, profile highlight links. |
| `message/Messages.png` | `/messages` | Conversation list/search, chat header/options, message bubbles and timestamps, composer/attachments, profile/actions sidebar, mobile inbox navigation. |
| `message/notifications .png` | `/notifications` | Heading actions, unread summary/filter, category tabs, date groups, notification cards, activity/settings sidebar. |
| `highlights/*.png` | `/highlights` | Portrait player, caption, independent reaction rail, like/repost/save, previous/next, comment/reply drawer, profile and shortlist links. |
| `settings/Settings*.png` | `/settings?section=…` | All 14 navigation destinations, account field grid, active sidebar state, profile, privacy, messaging, notifications, discovery, content, security, downloads, and account controls. |

## Verification

- Production build passed (`npm run build`). Vite still reports the existing large-bundle warning.
- ESLint passed for the changed header and page components. The full repository lint reports 37 errors and one warning in other existing components/pages.
- Chromium checked 12 routes at 1728×1117 and 390×844: 24 page/viewport checks, no uncaught JavaScript errors, and no page-level horizontal overflow. Mobile tab/section strips intentionally scroll within their containers.
- Interaction checks exercised all 14 settings sections, preference updates, account saves, all seven profile tabs, the profile editor, highlight likes/saves/comments/navigation, conversation options, sending, mobile inbox navigation, notification filters, account-menu keyboard dismissal, and global search.
- API responses in browser checks are local fixtures. They validate rendering and client interactions; they do not validate production authentication, persistence, OAuth providers, or media streaming.

Screenshots and machine-readable results are in [artifacts/mockup-review](artifacts/mockup-review/). Examples: [profile](artifacts/mockup-review/profile-1728.png), [settings](artifacts/mockup-review/settings-1728.png), [mobile messages](artifacts/mockup-review/messages-390.png), [highlight comments](artifacts/mockup-review/highlights-comments-1728.png).

## Remaining specification differences

The PNGs include product features and sample content beyond the current API contract. The backend contracts for these features are now implemented; see [backend API and setup](server/MOCKUP_BACKEND.md). The following remain limits of the current frontend alignment:

- Exact sample photos, counts, posts, and video frames depend on account data and original media assets. The source PNGs are design references; complete screenshots are not embedded as page UI. Browser fixtures intentionally exercise absent cover images and unavailable video playback.
- Account settings expose supported name, username, location, and website updates. Email uses the existing password-confirmed change flow. Phone is still read-only in this UI. Confirmed phone changes, language/timezone, and connected-provider APIs now exist and need frontend controls.
- The backend now supports multiple profile layers with per-layer verification and an active role context. The existing UI still uses the legacy role-switch flow.
- Verification, blocked/muted account management, and opportunity alerts link to the existing dedicated workflows. Help provides existing support/safety destinations. Support-ticket and Stripe subscription APIs now exist; the UI still shows subscriptions as unavailable until client wiring and provider configuration are completed.
- Backend APIs now support rich trial invitations, WebRTC signaling, shared-media indexes, notification analytics, and per-channel matrices. Their corresponding frontend components and provider integration checks remain.
- The existing additional onboarding role/completion screens remain in the route flow. No reference PNG was supplied for every extra route.

## Re-running the browser review

Start the app with `npm run dev -- --host 127.0.0.1`, then run `node scripts/review-mockups.cjs` from `app` with Puppeteer available. `PUPPETEER_MODULE` may point to an existing Puppeteer installation; `CHROMIUM_PATH` may point to an installed Chromium executable. `REVIEW_BASE_URL` overrides the local preview URL. `SKIP_CAPTURE=1` skips the initial 24 route screenshots while retaining interaction checks and tab-state captures.
