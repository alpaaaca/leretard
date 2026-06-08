# LeRetard— Claude Context

## What this app does

LeRetard is a mobile app for friend-group punctuality accountability. Users create a meetup with a location, a scheduled time, a grace period ("retardation tolerance"), and a punishment for latecomers. The meetup is shared with friends via an invite link. The detail screen shows a live countdown; in a configurable tracking window (default 15 min before the scheduled time) any participant can activate live GPS tracking. The first person to physically arrive checks in; latecomers face the agreed punishment. The host can update the meetup time at any time and all participants are notified immediately.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | React Native + Expo (~52) |
| Navigation | Expo Router (file-based, v4) |
| Backend / DB | Supabase (PostgreSQL + real-time) |
| Identity | Device UUID (generated once, stored in SecureStore) + username |
| Client state | Zustand |
| Location | expo-location |
| Push notifications | expo-notifications + FCM |
| Animations | lottie-react-native |
| Language | JavaScript |

## Project structure

```
app/                        # Expo Router screens (file = route)
  _layout.jsx               # Root: font load, identity init, splash hide
  onboarding/               # First-launch flow (no username set yet)
    _layout.jsx             # Redirects to /(home) if identity exists
    index.jsx               # "Pick a username" screen
  home/                     # Main app (identity established)
    _layout.jsx             # Bottom tabs: Meetups | New | Profile — redirects to /onboarding if no identity
    index.jsx               # Meetup list
    create.jsx              # Create meetup form
    profile.jsx             # (to be built)
  meetup/
    [id].jsx                # Meetup detail + live check-in

components/
  meetup/
    MeetupCard.jsx          # Card shown in the meetup list
    ArrivalStatusRow.jsx    # Per-person row: invited / on-time / late / absent
    PunishmentBanner.jsx    # Shown when someone is late; calls them out
  ui/                       # (empty — shared primitives go here)
  shared/                   # (empty — cross-domain shared components go here)

hooks/
  useMeetups.js             # Fetch + real-time subscribe to meetup list
  useMeetupDetail.js        # Fetch + real-time subscribe to single meetup + participants

lib/
  supabase/
    client.js               # Supabase client (anon key; no auth session)
    identityStore.js        # Zustand store: deviceId, username, setUsername — persisted in SecureStore
    meetups.js              # DB functions: createMeetup, getMeetups, checkIn, joinMeetup
  location/                 # (empty — location logic goes here)
  notifications/            # (empty — push notification logic goes here)

constants/
  Colors.js                 # Minimalistic near-black palette; achromatic accent so Lottie animations supply all colour

supabase/
  schema.sql                # Full DB schema with RLS policies (run in Supabase SQL editor)
```

## Data model

### `meetups`
| Column | Type | Notes |
|---|---|---|
| id | uuid | PK |
| title | text | e.g. "Friday night drinks" |
| location | text | Free text for now |
| scheduled_at | timestamptz | When everyone should arrive |
| grace_period_minutes | int | Minutes after `scheduled_at` before a participant is marked late (default 5) |
| tracking_window_minutes | int | Minutes before `scheduled_at` when live tracking can be activated (default 15) |
| punishment | text | e.g. "First round of drinks" |
| status | text | `upcoming` → `active` → `finished` |
| created_by | uuid | FK → profiles |

### `participants`
| Column | Type | Notes |
|---|---|---|
| id | uuid | PK |
| meetup_id | uuid | FK → meetups |
| user_id | uuid | FK → profiles |
| status | text | `invited` → `on-time` or `late` or `absent` |
| arrived_at | timestamptz | Set on check-in |
| minutes_late | int | Calculated at check-in time |

### `profiles`
| Column | Type | Notes |
|---|---|---|
| id | uuid | PK — the device UUID generated on first launch |
| username | text | Chosen by the user on first launch; unique |
| created_at | timestamptz | |

No Supabase Auth. The device UUID is generated once in the app, stored in SecureStore, and used as the user's permanent identity. A row is inserted into `profiles` on first launch when the user sets their username.

## Key conventions

- **Colors** always come from `@/constants/Colors` — never hardcoded hex values in components.
- **Supabase calls** live in `lib/supabase/` functions, not inline in components or hooks.
- **Real-time subscriptions** are set up in hooks (`hooks/`) using `supabase.channel()` and cleaned up on unmount.
- **Navigation** uses `expo-router`'s `router.push/replace` and `<Redirect>` — not React Navigation directly.
- **Identity guard**: `app/onboarding/_layout.jsx` redirects to `/(home)` when a `deviceId` + `username` exist in SecureStore; `app/home/_layout.jsx` redirects to `/onboarding` when identity is missing.
- **Path aliases**: `@/` maps to the project root (configured in `babel.config.js` via `babel-plugin-module-resolver`).
- **No default exports from lib files** — named exports only for tree-shaking.

## Environment variables

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
```

Copy `.env.example` → `.env.local`. Variables must be prefixed `EXPO_PUBLIC_` to be accessible in the client bundle.

## What's built vs. still to do

### Done (scaffold)
- [x] Full project structure + navigation shell
- [x] Supabase client + auth store (Zustand)
- [x] DB schema + RLS policies
- [x] Meetup list screen + card component
- [x] Create meetup form
- [x] Meetup detail screen with real-time participant updates
- [x] Check-in button (manual)
- [x] Punishment banner for latecomers
- [x] Dark theme color system

### To build next (MVP priority order)
- [ ] Onboarding screen — pick a username, generate device UUID, insert `profiles` row (`app/onboarding/index.jsx`)
- [ ] Shareable invite link + deep link join flow (`tardy://meetup/:id`)
- [ ] Countdown timer displayed on meetup detail screen
- [ ] Live tracking activation — enabled in the last `tracking_window_minutes` before `scheduled_at`; any participant can turn it on
- [ ] Background location task (`lib/location/`) — auto check-in when device enters meetup location radius
- [ ] Host can update meetup time + push notification sent to all participants on change
- [ ] Meetup status transitions (`upcoming` → `active` → `finished`) via Supabase Edge Function or cron
- [ ] Mark absent after grace period expires
- [ ] Push notification scheduling (`lib/notifications/`) — countdown nudges, late alerts
- [ ] Profile screen (`app/home/profile.tsx`) with on-time stats
- [ ] Map view on meetup detail screen

## Running locally

```bash
npm install
cp .env.example .env.local   # fill in Supabase credentials
npx expo start               # scan QR with Expo Go
```

## Building for stores

```bash
npm install -g eas-cli
eas login
eas build --platform all
eas submit
```