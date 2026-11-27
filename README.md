# Agenduhs Local

A private meeting workspace you open in a browser. Build an agenda, invite up to 14 others, record minutes, decisions, actions, and polls, then download the record. People using a hosted copy need no account or installation.

![Agenduhs Local landing page](docs/screenshots/landing.png)

## Try it

Open the hosted site and choose **Try an example meeting**. The sample has four agenda items, minutes, a decision, an action, and a draft poll. You can edit it without verification. To start a new meeting or invite people, enter your name and complete human verification.

The standalone deployment is pending. You can [try the current private meeting workflow on Agenduhs](https://agenduhs.com/private-meeting?utm_source=github&utm_medium=referral&utm_campaign=agenduhs-local) now. The example mode shown in the screenshots belongs to this standalone repo.

![Example meeting workspace](docs/screenshots/workspace.png)

## What the app does

- Keeps the meeting document in browser memory. Close the tab and its working copy is gone.
- Lets an owner share a link or QR code. Connected browsers exchange the meeting document through encrypted WebRTC data channels. The owner controls the meeting status, details, minutes, decisions, actions, and agenda order. Invitees can add and edit their own topics before the meeting starts.
- Records up to five polls per topic, with one response per connected participant. Poll totals are informational.
- Downloads a versioned Markdown file that can be reopened, plus styled PDF and DOCX sharing copies generated in the browser.
- Uses the same Markdown file format as the private meeting workflow in [Agenduhs](https://agenduhs.com/).

## Where data goes

The app does **not** store the agenda or minutes on its server. For collaboration, its server briefly holds room IDs, peer access tokens, and encrypted connection messages in memory. A TURN relay may carry encrypted traffic where direct peer connections fail. Participants on direct connections may see each other's network addresses. Cloudflare Turnstile verifies meeting creators and receives verification data. Anyone with the complete invite link can join; names are self-reported. Downloaded copies cannot be recalled. See the site's `/privacy` page for the full explanation.

This is not a substitute for independently audited end-to-end encrypted document storage. Keep a Markdown backup before closing the tab. The project does not provide audio or video conferencing.

## Run your own copy

Requires Node.js 22 or later for the operator. Visitors only need a modern browser.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and set a Cloudflare Turnstile site key and secret for your domain. [Cloudflare's test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) can be used for local development; never deploy with them.
3. `npm run dev` and open `http://localhost:3000`.

For production, run `npm run build` then `npm run start` behind HTTPS. Deploy as **one Node process**. Rooms and verification tokens are held in process memory, so multiple independent instances will not share collaboration state. Configure a TURN service if people must connect through restrictive networks. HTTPS is required for dependable WebRTC and clipboard access on remote devices.

## Hosted web release

`render.yaml` prepares a single Node web service. Once connected to a Render account, it builds from this repository and gives visitors a public HTTPS link; visitors do not need Node or a GitHub account. The deployment asks for a Cloudflare Turnstile site key and matching secret. Create a production widget for the exact hosted domain (and any later custom domain); do not use Cloudflare's test keys in production. Both variables must be present before the build so the client widget and server verification match.

The Blueprint selects Render's free plan to make an initial public preview possible without a paid service. Render can suspend a free service after 15 minutes without incoming traffic and may restart it. Connected browsers poll the signaling service while collaboration is open, but a restart still ends active invitations because room state lives only in that process. Everyone should download a Markdown copy before leaving. For a dependable public release, move the service to an always-on plan while keeping it at one instance. Do not scale to multiple instances without replacing the in-memory signaling store.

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
