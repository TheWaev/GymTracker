# RepFoundry

Log workouts set by set: a different weight, reps and set type (warm-up, working, drop, to failure) on every set, with optional RPE and notes. Scan the QR sticker on a machine to open its setup instructions, details and your history, then log sets against it in one tap.

Runs as a web app and as Tauri apps for Android, iOS and desktop. Everything server-side (API, web app and SQLite database) runs in one container.

The UI follows the Patch In Labs design system (`../main-website/style_guide.md`): dark by default, Geist Sans with Martian Mono labels, Off White primary buttons, and Burnt Orange only for the main action and the in-progress workout.

## Run the server

```sh
docker compose up -d --build
```

| Port | What |
| --- | --- |
| 3930 | HTTP: web app and API. The Android app talks to this. |
| 3931 | HTTPS with a self-signed certificate. Phone browsers only allow the live camera scanner on HTTPS. Accept the certificate warning once. |

Data lives in the `gymtracker-data` volume (`/data/gymtracker.db`, plus the TLS certificate).

### Settings (environment variables in `docker-compose.yml`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `REGISTRATION` | `open` | `open`: anyone can sign up. `invite`: sign-up needs `INVITE_CODE`. `closed`: no new accounts. |
| `INVITE_CODE` | | Code required when `REGISTRATION=invite`. |
| `TLS_HOSTS` | `192.168.1.250` | Extra IPs or host names for the self-signed certificate. Delete `/data/tls` to regenerate it. |
| `CORS_ORIGINS` | | Extra browser origins allowed to call the API. |
| `PRECOR_LOOKUP` | `on` | `off` stops live lookups of Precor codes that aren't in the catalogue. |
| `PUBLIC_URL`, `GOOGLE_*`, `APPLE_*` | | Sign in with Google / Apple. See below. |

Set `REGISTRATION=invite` before exposing the server to the internet.

### Backups

```sh
docker exec gymtracker node -e "new (require('node:sqlite').DatabaseSync)('/data/gymtracker.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker cp gymtracker:/data/backup.db ./gymtracker-backup.db
```

## Machines and QR codes

The Precor stickers hold manufacturer URLs (for example `https://www.precor.com/vsl621`). Scanning one finds the machine by that URL, so no new stickers are needed.

| File | What it holds |
| --- | --- |
| `server/src/gym-machines.json` | Codes for the machines at our gym. Each is added to the Machines list once; deleting one keeps it deleted. |
| `server/src/precor-catalogue.json` | Every Precor machine code with its name. Built by the scraper below. |
| `server/src/machine-guides.json` | Hand-written setup steps, muscles and category per code. Other Precor lines with the same exercise name reuse these. |

Scanning a Precor code that isn't in the Machines list adds it from the catalogue straight away, marked "Added from Precor". Codes newer than the catalogue are looked up live (see below). Any other QR code offers to add a machine by hand, and you can type a code like `VSL621` on the Scan screen instead of scanning.

Machines are shared by all users. Workouts, sets and "My setup" notes are private to each user.

### Refreshing the catalogue

```sh
node server/scripts/scrape-precor.mjs vsl          # Vitality (21 machines)
node server/scripts/scrape-precor.mjs rsl dsl dpl  # other lines; results are merged
docker compose up -d --build
```

The scraper tries codes 100–999 for each prefix, four requests at a time. Precor redirects unknown codes to its home page, and known ones to a Wistia video whose title is the machine name. Only that title is kept. The app doesn't embed Precor's videos because we don't hold the rights to them; each machine links to Precor's page instead. Precor publishes no instruction text, so the setup steps are written by hand.

### Scanning unknown QR codes safely

A QR code is untrusted input, since anyone can stick one on a machine. The server:

- never fetches the scanned URL. It only extracts a code matching `[a-z]{3}\d{3,4}`, and only when the host is exactly `precor.com` or `precor.co` with no port, login, query or fragment.
- only contacts fixed hosts (`precor.co`, `fast.wistia.com`). It doesn't follow redirects, and the redirect target must match an exact Wistia media URL.
- caps responses at 64 KB with 5-second timeouts, and keeps only the title, as plain text.
- allows 5 live lookups per user per minute and remembers misses for an hour. Set `PRECOR_LOOKUP=off` to turn live lookups off; the catalogue still works.

Other protections:

- Unknown QR contents are shown as text, never as a link.
- A manufacturer page link must be http or https.

Scanning options:
- **Android/iOS app:** native scanner.
- **Phone browser over HTTPS (3931):** live camera view.
- **Phone browser over HTTP (3930):** "Take a photo of the QR code", which decodes the photo.

## Past workouts

"Log a past workout" on the Today screen creates a finished workout at any past date and time. Add exercises and sets to it like any other workout. The pencil on a workout page changes its name, start and finish times, and notes. Weights are pre-filled from the session before that workout's date. Times can't be in the future, and a workout must finish after it starts.

## Insights and personal bests

The Today screen shows this month's workouts and volume against last month, a weekly streak, volume, sets or workouts per week for the last 12 weeks (hover or tab to a bar for its value, or open the table), working sets by muscle group over 30 days, and your latest personal best on each exercise.

A personal best is your heaviest working set on a machine or exercise; at the same weight, more reps counts. Warm-ups don't count, and neither does your first session on an exercise (there's nothing to beat yet). A PB set gets a PB tag as soon as you log it, and finishing a workout with PBs shows a summary with confetti.

Charts and figures follow [Arc UI](https://uiarc.dev/components/)'s Bar chart, Line chart, Sparkline, Metric card and Animated counter, rebuilt in plain React and CSS in `src/components/arc/` using Arc's geometry, timings and spring curve:
- Numbers roll digit by digit like an odometer.
- On the weekly bar chart, scrubbing a bar (drag, hover or arrow keys) rolls the headline to that week and dims the others; the dashed line is the average.
- The body-weight line draws itself in, with a crosshair and floating tooltip.

Each machine has a pictogram of the exercise in use (`src/components/MachineIcons.tsx`), matched by name: the figure is drawn bright and the machine dimmed. Free weights show their equipment, and anything unrecognised falls back to its muscle group.

The switches (Weights / Cardio, Machines / Free weights, chart measure, kg / lb and so on) are based on [Arc UI](https://uiarc.dev/components/segmented-control)'s Segmented control and Tabs, rebuilt in plain CSS in the Patch In Labs colours (`src/components/Switch.tsx`). Arc marks these components as free and open source but doesn't name a licence. A raised pill glides to the chosen option and resizes to fit it, arrow keys, Home and End move the selection, and lists slide in from the side you switched towards.

The effects (confetti, the shine border on sign-in, the light travelling round the in-progress workout, the counting numbers) are switched off when the device asks for reduced motion.

## Exercises: machines, free weights and cardio

The **Exercises** tab has a **Weights / Cardio** switch, and under Weights a **Machines / Free weights** switch. The same switches appear in "Add exercise" during a workout. Each exercise has an icon: muscle group for machines, equipment for free weights, and the machine itself for cardio.

- **Machines**: the Precor weight machines (scan their QR codes, or pick from the list).
- **Free weights**: 23 barbell, dumbbell, kettlebell and bodyweight exercises with setup steps (`server/src/free-weights.json`). They log weight × reps like machines and count towards PBs and insights. For bodyweight moves, log any added weight, or 0.
- **Cardio**: seven standard machines, no scanning needed (`server/src/cardio-machines.json`). A session logs time, distance (km, or miles if you use lb), the machine's level (incline, resistance or damper), calories, average heart rate and a note. Free-text cardio such as "Outdoor run" can be added from the Cardio tab. The weekly chart on Today has a Cardio view showing minutes per week.

Built-in exercises are added once; deleting one keeps it deleted. Use + to add your own machine or exercise.

## Body weight and BMI

The **Body** tab logs weigh-ins (back-dating allowed) and shows your latest weight, the change over 30 days, and a trend chart over 1 month, 3 months, a year or all time. BMI appears once your height is set, here or in Settings, in cm or feet and inches. BMI uses the NHS adult ranges; it doesn't account for muscle, so it can read high if you lift. Weigh-ins are private to each user.

## Sign in with Google or Apple

Both are off until configured, and need the server on a public **https** address (Google and Apple don't accept private IPs). Set `PUBLIC_URL` to that address, then:

**Google** (free): in Google Cloud Console, create an OAuth client ID of type *Web application*, with redirect URI `PUBLIC_URL/api/auth/oauth/google/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

**Apple** (needs a paid Apple Developer account): create a Services ID with Sign in with Apple enabled. Add your domain, and the return URL `PUBLIC_URL/api/auth/oauth/apple/callback`. Then create a Sign in with Apple key. Set `APPLE_CLIENT_ID` (the Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` (the `.p8` contents) or `APPLE_PRIVATE_KEY_FILE`.

How it works:
- Accounts are matched by the provider's account id, never by email. Existing users connect Google or Apple under Settings → Sign-in options.
- New accounts follow `REGISTRATION`. With `invite`, switch to "Create an account" and enter the code first.
- Accounts created this way have no password until the user sets one in Settings.
- The buttons are web-only for now. Google and Apple block sign-in inside app webviews, so the native apps keep username and password.

## Develop

```sh
npm install
docker compose up -d     # API on :3930
npm run dev              # Vite on :1420, proxies /api to :3930
```

The API lives in `server/` (Fastify on Node 24, using the built-in `node:sqlite`).

## Publishing on Google Play

See [`PLAY_STORE.md`](PLAY_STORE.md): putting the server online behind a reverse proxy, the upload key, release builds, Play Console forms, Data safety answers and the reviewer demo account (`server/scripts/create-demo.mjs`). Store listing copy and graphics are in [`store-listing/`](store-listing/). The privacy policy is served at `/privacy` and account deletion at `/delete-account`, both without signing in.

## Native apps

Prerequisites: Rust, the Android SDK and NDK (`ANDROID_HOME`, `NDK_HOME`), Java 17+.

```sh
# Android APK with this server built in (without VITE_API_URL, the sign-in screen asks for the address)
VITE_API_URL=https://repfoundry.patchin.co.uk npx tauri android build --apk --target aarch64 --debug
# -> src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk

# iOS (needs macOS and Xcode)
npx tauri ios init
VITE_API_URL=http://192.168.1.250:3930 npx tauri ios build

# Desktop
npx tauri build
```

Debug builds allow plain HTTP (`usesCleartextTraffic`) so they can reach the server on the home network; release builds are HTTPS-only (see `PLAY_STORE.md`).

### Logo and icons

The RepFoundry mark is two flasks joined neck to neck to make a dumbbell. `brand/mark.svg` is the mark on its own, `public/app-icon.svg` is the web icon, and `brand/app-icon-source.svg` is the full-bleed square the native icons come from (the mark sits inside Android's adaptive-icon safe zone). To regenerate the native icons, render the source to a 1024 × 1024 PNG and run `npx tauri icon <png>`, then set `ic_launcher_background` back to `#08090A` in `src-tauri/icons/android/values/` and `src-tauri/gen/android/app/src/main/res/values/` (the CLI resets it to white).
