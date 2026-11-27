# Gym Tracker

Log workouts set by set: a different weight, reps and set type (warm-up, working, drop, to failure) on every set, with optional RPE and notes. Scan the QR sticker on a machine to open its instructions, video and your history, then log sets against it in one tap.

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

Set `REGISTRATION=invite` before exposing the server to the internet.

### Backups

```sh
docker exec gymtracker node -e "new (require('node:sqlite').DatabaseSync)('/data/gymtracker.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker cp gymtracker:/data/backup.db ./gymtracker-backup.db
```

## Machines and QR codes

The Precor Vitality stickers hold manufacturer URLs (for example `https://www.precor.com/vsl621`). The app matches the scanned URL against each machine's QR value, so no new stickers are needed. Four machines are seeded:

| QR | Machine |
| --- | --- |
| precor.com/vsl602 | Leg Press |
| precor.com/vsl606 | Prone Leg Curl |
| precor.com/vsl620 | Inner Thigh |
| precor.com/vsl621 | Outer Thigh |

Scanning a code the app doesn't know offers to add it as a new machine. You can also type the code (`VSL621`) on the Scan screen.

Machines are shared by all users. Workouts, sets and "My setup" notes (seat position and so on) are private to each user.

Scanning options:
- **Android/iOS app:** native scanner.
- **Phone browser over HTTPS (3931):** live camera view.
- **Phone browser over HTTP (3930):** "Take a photo of the QR code", which decodes the photo.

## Develop

```sh
npm install
docker compose up -d     # API on :3930
npm run dev              # Vite on :1420, proxies /api to :3930
```

The API lives in `server/` (Fastify on Node 24, using the built-in `node:sqlite`).

## Native apps

Prerequisites: Rust, the Android SDK and NDK (`ANDROID_HOME`, `NDK_HOME`), Java 17+.

```sh
# Android APK, with this server as the default address (changeable on the sign-in screen)
VITE_API_URL=http://192.168.1.250:3930 npx tauri android build --apk --target aarch64 --debug
# -> src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk

# iOS (needs macOS and Xcode)
npx tauri ios init
VITE_API_URL=http://192.168.1.250:3930 npx tauri ios build

# Desktop
npx tauri build
```

The Android app allows plain HTTP (`usesCleartextTraffic`) so it can reach the server on the home network. For a Play Store release build, set up signing in `src-tauri/gen/android` and move the server behind HTTPS.
