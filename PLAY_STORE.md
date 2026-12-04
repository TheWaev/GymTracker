# RepFoundry on Google Play: checklist

Written 28 November 2026 for version 0.1.0 (versionCode 1000). Nothing has been uploaded yet. The developer account is your **personal** Google Play account (the one in `patchtalk/apps/mobile/PLAY_STORE.md`). Anything about Play's rules that couldn't be checked against Google's own pages is marked **(unverified)**: Play Console shows the rule that applies to your account.

## 0. Status

| Step | State |
| --- | --- |
| Account deletion in the app and on the web | Done: Settings → Delete my account, and `/delete-account` |
| Privacy policy page | Done as a **draft** on the Patch In Labs website (`patchinlabs.co.uk/repfoundry/privacy/`) and in the app at `/privacy`: review the wording |
| Product website | Done and live: `patchinlabs.co.uk/repfoundry/` (main-website repository, `src/app/(repfoundry)`) |
| Release signing from a key outside the repo | Done |
| Upload key | Done 30 November 2026: `~/keys/repfoundry-upload.jks`, certificate SHA-256 `47:55:42:B2:1D:53:C4:BF:3C:D9:55:49:A9:71:3C:AA:28:09:3B:5D:38:0D:E0:C6:81:47:14:C8:38:92:4E:7D`. **Back it up** with its password (in `src-tauri/gen/android/keystore.properties`) |
| Release bundle 0.1.0 (versionCode 1000) | Built and signed from `main` at `ff6869e`; passes `scripts/check-android-release.sh` |
| Release builds HTTPS-only | Done (plain HTTP only with `repfoundryCleartext=true`) |
| Reviewer demo account | Created 1 December 2026 (`playreview`); password in `~/keys/playreview-password.txt` |
| Store listing copy and graphics | Done in `store-listing/` |
| Public HTTPS server | Done: `https://repfoundry.patchin.co.uk` through Cloudflare and Nginx Proxy Manager, invite-only, settings in `.env` |
| Release build tested on a phone | Done 1 December 2026 on the S23 Ultra: sign-in, start a workout, notification (repeat and typed sets from the background), scanner, PB toast and finish sheet, delete. It found and fixed two release-only crashes (R8 stripping the notification bridge and ML Kit) |
| Play Console forms, testing tracks | **To do** (sections 6, 8) |

## 1. Put the server online (reverse proxy)

Point your reverse proxy at the container's HTTP port, `http://<home server>:3930`. Don't expose 3930 or 3931 directly. Example for Caddy:

```
repfoundry.patchin.co.uk {
    reverse_proxy 192.168.1.250:3930
}
```

nginx needs `proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme;`.

**How it is set up now:**
- **DNS:** a proxied `*.patchin.co.uk` A record, kept on the home IP by the `cloudflare-ddns` container.
- **Proxy:** an Nginx Proxy Manager host for `repfoundry.patchin.co.uk` → `http://192.168.1.250:3930`, with the existing `*.patchin.co.uk` certificate and Force SSL. Don't put an access list (Authelia) on it, or the app can't reach its API.
- **No CNAME to another zone:** don't point a `repfoundry` CNAME at `patchinlabs.co.uk`. Cloudflare can't follow it to a proxied name in a different zone, and the site shows error 1016.

Then set these in `docker-compose.yml` (or a `.env` file beside it) and run `docker compose up -d`:

| Setting | Value | Why |
| --- | --- | --- |
| `REGISTRATION` | `invite` (or `closed`) | **Important.** `open` lets anyone on the internet sign up |
| `INVITE_CODE` | a code you give your testers | Needed with `invite` |
| `TRUST_PROXY` | `172.17.0.1,cloudflare`: the proxy as the container sees it, then Cloudflare's edge | Only those hops may set the client IP, so the wrong-password limit can't be dodged with a fake `X-Forwarded-For`. The default, `false`, believes nobody |
| `OPERATOR_NAME` | who runs it, e.g. `Patch In Labs` | Shown on the privacy and deletion pages |
| `PRIVACY_CONTACT_EMAIL` | an address you read | Shown on the privacy and deletion pages; Play wants a contact |
| `PUBLIC_URL` | `https://repfoundry.patchin.co.uk` | Needed later for Google / Apple sign-in |

Then make your own account an admin, so it can edit or delete any machine, including the built-in ones (everyone else can only change the machines they added):

```bash
docker exec gymtracker node scripts/set-admin.mjs <your username>           # --remove to take it away; no name lists admins
```

Admin rights belong to the account, so deleting it removes them and a new account with the same username doesn't get them.

Check: `https://repfoundry.patchin.co.uk/delete-account` opens without signing in. The product website at `patchinlabs.co.uk/repfoundry/` links to it, so the two addresses must stay as they are, or change `APP_URL` in the website's `src/content/repfoundry.ts`.

## 2. Point the app at the public server

The address is baked into the build, and people can still change it on the sign-in screen:

```bash
export ANDROID_HOME=$HOME/Android/Sdk NDK_HOME=$HOME/Android/Sdk/ndk/29.0.14206865
VITE_API_URL=https://repfoundry.patchin.co.uk npx tauri android build --aab --target aarch64
```

Release builds allow **HTTPS only**. To build a release that can reach a plain-HTTP server on the home network (sideloading only, not for Play), add `ORG_GRADLE_PROJECT_repfoundryCleartext=true`. Debug builds always allow plain HTTP.

## 3. Upload key (once)

```bash
mkdir -p ~/keys && chmod 700 ~/keys
keytool -genkeypair -v -keystore ~/keys/repfoundry-upload.jks -storetype PKCS12 \
  -alias repfoundry-upload -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Patch In Labs, O=Patch In Labs, C=GB"
cd src-tauri/gen/android
cp keystore.properties.example keystore.properties   # fill in the two passwords
chmod 600 keystore.properties
```

- `keystore.properties`, `*.jks` and `*.keystore` are git-ignored. Check `git status` shows neither before committing.
- Back up the `.jks` and its password separately, e.g. in your password manager.
- To keep the properties file somewhere else: `ORG_GRADLE_PROJECT_repfoundryKeystoreProperties=/path/to/file`.
- Without the file, release builds come out **unsigned** and Play rejects them.
- On first upload, accept **Play App Signing**: Google keeps the app signing key, and yours only proves uploads come from you.

## 4. Build the release bundle

Section 2's command writes `src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab`.

- **Version:** raise `version` in `src-tauri/tauri.conf.json` before every upload. Tauri turns `0.1.0` into versionCode 1000, `1.0.0` into 1000000, and so on. Play never accepts the same versionCode twice.
- **Architecture:** `--target aarch64` builds 64-bit ARM only, which covers current phones. Add `--target armv7` etc. for older ones.
- **Check it before uploading:** `scripts/check-android-release.sh <the .aab>`. It fails if R8 stripped a method that native code calls by name. One build did (`getPluginManager`) and crashed on every launch.
- **Test on a phone first:** a release build has never run on a phone. Install it on the S23 Ultra, e.g. with `bundletool` from the `.aab`, or build `--apk` the same way. Then go through: sign in, scan a machine, log sets, finish with a PB, log cardio, weigh-in, delete a test account.
- **Target SDK:** 37 (Android 17), which meets Play's target-API rule for new apps.

## 5. Create the app in Play Console

Create app → name (see `store-listing/listing.md`), English (United Kingdom), App, Free. Accept the declarations. The package name is **`uk.co.patchinlabs.repfoundry`** and is permanent once uploaded.

## 6. App content forms (Policy → App content)

- **Privacy policy:** `https://patchinlabs.co.uk/repfoundry/privacy/` (set `DRAFT = false` in the website once reviewed).
- **App access:** "All or some functionality is restricted". Add the demo account from section 7, with these instructions:
  > RepFoundry needs an account; please sign in with the username and password below. The server address is already filled in. To try the main feature without a gym QR code: Exercises → Weights → Leg Press → "Log sets on this machine", then log a set heavier than the last one and tap Finish workout to see the personal-best summary. Scanning: Scan → "Or enter the code on the machine" → type VSL602. Body weight is under the Body tab. Account deletion is under Settings (gear icon) → Delete my account.
- **Ads:** No ads.
- **Content rating:** questionnaire, category "Reference, News, or Educational"/"Health & Fitness" as offered. No violence, user-to-user chat or location sharing. Expected rating: everyone (unverified).
- **Target audience:** 18 and over, so the app stays out of the Families programme.
- **Health apps:** declare fitness and exercise tracking, and weight / body measurements (unverified for the exact category names). It isn't a medical device and gives no medical advice.
- **Data safety:** section 9.
- **Account deletion URL:** `https://patchinlabs.co.uk/repfoundry/delete-account/`. It names the app and developer, gives the in-app, web and email routes, and says what is deleted and kept.
- **Government apps / financial features / news:** no.
- **Foreground service permissions:** the app declares `FOREGROUND_SERVICE_SPECIAL_USE` for the workout notification (`WorkoutService`), so Play asks what it's for. Choose *Special use* and describe it as: "While a workout is in progress, a notification stays on screen showing the current exercise and last set, with buttons to log the next set (repeat the last set, or type a different one) without opening the app. It starts when the user starts a workout and stops when they finish it." Play usually also wants a short video of the feature (unverified for special use): record the notification appearing when a workout starts, logging a set from it, and disappearing on Finish workout.
- **Notifications and camera:** no form. Android asks for notification permission when the first workout starts, and for the camera when the scanner first opens.

## 7. Reviewer demo account

```bash
docker exec gymtracker node scripts/create-demo.mjs playreview
```

This creates the account directly, so it works even with registration closed, and fills it with 8 weeks of sample workouts, cardio and weigh-ins. It prints the password once; put it only in the App access form. Running the script again replaces the account and issues a new password.

## 8. Testing tracks

1. **Internal testing:** no review, ready in minutes. Upload the `.aab` and test it yourself.
2. **Closed testing:** personal developer accounts created after 13 November 2023 need **at least 12 testers opted in for 14 days in a row** before production (unverified: check the Play Console dashboard for your numbers). Your gym friends are ideal testers. Give them an invite code (`REGISTRATION=invite`). A closed release is reviewed, so the demo account must work.
3. **Production:** apply from the dashboard after the closed test, answer the questionnaire, then promote the release.

## 9. Data safety answers

General:
- **Data is collected:** yes.
- **Encrypted in transit:** yes (release builds are HTTPS-only).
- **Users can ask for deletion:** yes, in the app and at the URL.
- **Shared with third parties:** no. No ads, third-party analytics, crash reporting or advertising ID, and nothing is sold. The optional "about you" answers feed the server's own member statistics (groups of 5+, admins only), which counts as collection for *Analytics*, not sharing.

| Play data type | What happens | Collected | Shared | Optional? | Purposes |
| --- | --- | --- | --- | --- | --- |
| Personal info → **Name** | Display name, and the name Google or Apple shares if used | Yes | No | Required (defaults to the username) | App functionality, Account management |
| Personal info → **Email address** | Only when signing in with Google or Apple | Yes | No | Optional | Account management |
| Personal info → **User IDs** | Username, account id, the Google / Apple account id | Yes | No | Required | App functionality, Account management |
| Personal info → **Other info** | Optional "about you" answers: age band, gender and training experience | Yes | No | Optional | Analytics |
| Location → **Approximate location** | Optional "about you" region, chosen by the user from a list (never read from the device) | Yes | No | Optional | Analytics |
| Photos and videos → **Photos** | Optional profile picture, shrunk and stripped of metadata on the device; only its owner sees it | Yes | No | Optional | App functionality |
| Health and fitness → **Fitness info** | Workouts, sets, cardio time, distance and calories | Yes | No | Optional | App functionality |
| Health and fitness → **Health info** | Body weight, height (for BMI) and average heart rate | Yes | No | Optional | App functionality |
| App activity → **Other user-generated content** | Workout, set and machine setup notes | Yes | No | Optional | App functionality |
| Videos | The camera reads QR codes on the phone; no scans or videos are uploaded | No | | | |
| Everything else | Precise location, contacts, messages, files, web history, installed apps, diagnostics | No | | | |

The region is typed by the user, not taken from the device, so it may not strictly be "location" in Play's sense; declaring it as approximate location is the cautious choice (unverified). IP addresses appear briefly in the server's logs and the wrong-password limiter. They aren't used for location (unverified whether Play wants them declared). The privacy policy mentions them.

## 10. Before you submit

- [ ] Review the privacy policy on the website (fill in its [TO CONFIRM] items, set `DRAFT = false`) and the app's `/privacy`. `OPERATOR_NAME` and `PRIVACY_CONTACT_EMAIL` (admin@patchinlabs.co.uk) are set.
- [x] DNS and a proxy host for `repfoundry.patchin.co.uk`, and the website's "Open the deletion page" button reaches its form.
- [x] `REGISTRATION` is `invite` or `closed` on the public server.
- [x] Release build tested on a phone against the public server.
- [ ] Demo account created (done); App access form filled in.
- [ ] Store listing: contact email filled in, name decided (see `store-listing/listing.md`).
- [ ] Google / Apple buttons stay web-only: the Android app shows username and password only, which is fine for review.
