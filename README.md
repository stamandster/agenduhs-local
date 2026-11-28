# Agenduhs Local

A private meeting workspace you open in a browser. Build an agenda, invite up to 14 others, record minutes, decisions, actions, and polls, then download the record. People using a hosted copy need no account or installation.

![Agenduhs Local landing page](docs/screenshots/landing.png)

## Windows desktop app

Download the Windows executable from [Releases](https://github.com/stamandster/agenduhs-local/releases) and double-click it. Agenduhs Local opens in its own app window. Windows x64 with WebView2 is required. The app works offline without a Node runtime or a server. It opens and saves the same Markdown meeting files as Agenduhs and exports PDF and DOCX through the Windows Save As dialog. The 0.3 preview adds direct pairing on the same network.

The executable is unsigned. Save a Markdown copy before closing the app to keep your work.

### Connect two devices on the same network

1. On the host device, open **People → Create invite** and send the invite code to the other person.
2. In Agenduhs Local on the other device, open **People**, paste the invite code, and choose **Join with invite**. Send the reply code back to the host.
3. On the host device, paste the reply and choose **Connect device**. Keep both apps open while you work.

Codes expire after ten minutes and contain network connection details. Share them directly with the person you trust. The meeting travels through an encrypted WebRTC connection between the two devices. No public signaling server or relay is used. The host manages the meeting record, and the guest can add and edit their own topics before the meeting starts and vote in open polls. Networks that isolate devices may prevent a connection.

### Other platform builds

- Android can be built with the Android SDK, NDK, and Java. Run `npm run tauri -- android init --ci`, `npm run android:prepare`, then `npm run tauri -- android build --debug --apk --target aarch64` for a test APK. On Android 17 and later, the app asks for local network access when you start pairing. Google Play distribution needs a release signing key.
- Build the Apple apps on a local Mac with Xcode and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). The macOS test app needs no distribution identity. Public distribution needs signing and notarization. Installing on a physical iPhone requires Apple signing and provisioning.

```sh
npm ci
rustup target add aarch64-apple-darwin x86_64-apple-darwin aarch64-apple-ios-sim
npm run tauri -- build --target universal-apple-darwin --bundles app
npm run tauri -- ios init --ci --skip-targets-install
node scripts/prepare-ios.mjs
npm run tauri -- ios build --debug --target aarch64-sim --no-sign
```

The Mac app is in `src-tauri/target/universal-apple-darwin/release/bundle/macos`. The iPhone simulator app is in `src-tauri/gen/apple/build/arm64-sim`.

### Build the desktop app

Install the [Tauri build prerequisites](https://v2.tauri.app/start/prerequisites/), run `npm ci`, then run `npm run desktop:build` from the Visual Studio Developer PowerShell. The executable is at `src-tauri/target/release/agenduhs-local.exe`. The Rust app embeds the shared meeting interface and assets.

## Earlier Windows browser package

1. Download **Agenduhs-Local-Windows-x64.zip** from [version 0.1.0](https://github.com/stamandster/agenduhs-local/releases/tag/v0.1.0).
2. Extract the ZIP and double-click **Start Agenduhs Local.cmd**. The meeting opens in your usual browser. Enter your name to start.
3. Keep the launcher window open while you work. Download a Markdown copy before closing the browser tab or stopping the app.

The package includes everything it needs for Windows x64. You can create meetings, open Markdown records, and export Markdown, PDF, and DOCX offline. The launcher runs a small server that accepts connections only from your own computer. Invite links in this package work in other browser tabs on the same computer.

To explore a filled-in meeting, choose **Try an example meeting** from the Agenduhs Local home page. The sample includes four agenda topics, minutes, a decision, an action, and a draft poll. For collaboration across devices, use the [private meeting workflow on Agenduhs](https://agenduhs.com/private-meeting?utm_source=github&utm_medium=referral&utm_campaign=agenduhs-local).

![Example meeting workspace](docs/screenshots/workspace.png)

## What the app does

- Keeps the meeting document in browser memory. Close the tab and its working copy is gone.
- Lets an owner share a link or QR code. Connected browsers exchange the meeting document through encrypted WebRTC data channels. The owner controls the meeting status, details, minutes, decisions, actions, and agenda order. Invitees can add and edit their own topics before the meeting starts.
- Records up to five polls per topic, with one response per connected participant. Poll totals are informational.
- Downloads a versioned Markdown file that can be reopened, plus styled PDF and DOCX sharing copies generated in the browser.
- Uses the same Markdown file format as the private meeting workflow in [Agenduhs](https://agenduhs.com/).

## Where data goes

The Windows package skips Cloudflare verification. Starting and working in a meeting uses no public server. If you open an invite in another tab, the two tabs exchange meeting content over WebRTC and use only the local process to exchange connection details.

For a separately hosted copy, the server briefly holds room IDs, peer access tokens, and encrypted connection messages in memory. A TURN relay may carry encrypted traffic where direct peer connections fail. Participants on direct connections may see each other's network addresses. Cloudflare Turnstile verifies meeting creators and receives verification data. Anyone with the complete invite link can join. Names are self-reported. See the site's `/privacy` page for details.

This is not a substitute for independently audited end-to-end encrypted document storage. Keep a Markdown backup before closing the tab. The project does not provide audio or video conferencing.

## Run your own copy

Requires Node.js 22 or later for the operator. Visitors only need a modern browser.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and set a Cloudflare Turnstile site key and secret for your domain. [Cloudflare's test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) can be used for local development; never deploy with them.
3. `npm run dev` and open `http://localhost:3000`.

For production, run `npm run build` then `npm run start` behind HTTPS. Deploy as **one Node process**. Rooms and verification tokens are held in process memory, so multiple independent instances will not share collaboration state. Configure a TURN service if people must connect through restrictive networks. HTTPS is required for dependable WebRTC and clipboard access on remote devices.

## Build the portable Windows package

On Windows x64, run `npm ci`, set `AGENDUHS_PORTABLE_BUILD=1` and `NEXT_PUBLIC_AGENDUHS_PORTABLE=1` in your build environment, then run `npm run build`. Run `node scripts/package-windows.mjs <extracted-official-node-zip-directory>` with the official Node.js Windows x64 ZIP extracted locally. This copies the app and runtime to `dist/Agenduhs Local`. Run `npm run test:portable` and ZIP the resulting folder for distribution.

## Markdown file format

The editable file begins with a format marker and revision number. The readable Markdown holds the title, schedule, description, agenda, minutes, decisions, and actions. HTML comment markers identify fields and poll data so the app can reopen the file without guessing. Other Markdown editors can display and edit the readable parts; to preserve reopening here, retain the comment markers.

```markdown
<!-- agenduhs-private-meeting:1 revision:1 -->
# Example planning meeting

- Created by: Morgan
- Scheduled: Now
- Status: planned

## Agenda

<!-- topic:00000000-0000-4000-8000-000000000001 -->
### Project updates
- Presenter: Alex
- Planned minutes: 10

<!-- field:description -->
> Share progress and blockers.

<!-- field:minutes -->
> The first milestone is complete.

<!-- field:decisions -->
- Try the revised approach for two weeks.

<!-- field:actions -->
- [ ] Alex will prepare the trial plan.

<!-- field:polls -->

<!-- end:agenduhs-private-meeting -->
```

Use **Example Markdown** in the workspace for a complete, valid file with multiple topics and a poll. The schema is versioned; incompatible future files are rejected with an explanation. PDF and DOCX are for reading and sharing, not for reopening in the editor.

## Project layout

`app/` contains the landing page, meeting route, privacy page, and a small signaling API. `components/` contains the browser editor and shared UI controls. `lib/private-meeting-markdown.ts` defines the file format; the other `lib/private-*` modules handle peer sessions and browser exports. There is no database.

## Development

Run `npm run typecheck`, `npm run lint`, and `npm run build` before proposing a change. Keep the private meeting format compatible with Agenduhs unless a versioned migration is documented. Do not send meeting content to the signaling API or analytics. Changes that affect access or peer messages need a threat review.

With the app running on port 3001, `npm run test:ui` checks the sample editor, Markdown/PDF/DOCX downloads, and phone width and refreshes the README screenshots. `npm run test:api` checks the signaling API; set `AGENDUHS_TEST_URL` and `AGENDUHS_TEST_TURNSTILE_TOKEN` to exercise verified room creation. `npm run test:collaboration` checks the owner and guest browser flow against a server built with Cloudflare's documented test keys. Test keys belong only in a local test environment.

When this repo is checked out inside the Agenduhs source folder, `npm run check:upstream` compares the shared meeting core with the primary app. The standalone landing page and example mode are intentional differences. Update both repositories when changing the shared workflow or file format.

## License

MIT. The bundled DejaVu fonts have their own license in `public/fonts/LICENSE-DejaVu.txt`.
