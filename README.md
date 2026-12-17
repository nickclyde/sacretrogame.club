# sacretrogame.club

Website for the Sac Retro Game Club. The homepage shows the next monthly meetup
and the game of the month, and `/meetup` has the details: directions, a map of
the venue, calendar links, and who's coming.
`/meeting-vote` and `/results` hold the ranked choice vote that picked the
schedule: day and time, week of the month, and which library branch, with a map
of the branches and drive time estimates from an address. Voting is closed and
the results stay up.

`/game-of-the-month` is where members choose the next game together. Between
meetups, signed-in members nominate up to two games each (searched from
[Wikidata](https://www.wikidata.org) with box art from Wikipedia, or typed in by
hand with an optional info link; a Wikipedia link also brings in the box art). Voting opens three hours before the meetup and closes 15 minutes
before it ends, and the page shows the instant runoff count live so the room can
watch the winner come in. People sign in with Discord (members of the club
server), Google, or a link sent by email.

Nominations picked from the search also show how long the game takes to beat,
which is the median for [RetroAchievements](https://retroachievements.org)
players, and link to the game's page on [HowLongToBeat](https://howlongtobeat.com).
The game is found by title in RetroAchievements' list for the nominated console,
or else through Wikidata, which also supplies the HowLongToBeat id. The time is
for casual play, or hardcore if fewer than 10 casual players have finished, and
a game without enough data shows no time. No data is taken from HowLongToBeat
itself.

`/game-of-the-month/nominations` lists every game that was up for an earlier vote,
how many times, and who nominated it. A game counts once per vote whichever
version was nominated, and withdrawn nominations don't count. Games that didn't
win have a link that fills in the nominate form, and the form and the current
nominations point out games that have come up before.

`/game-of-the-month/leaderboard` tracks who finished each month's game. Members
tick a box on the honor system, or link a
[RetroAchievements](https://retroachievements.org) account on their account page
so that "Game Beaten" awards for the month's game show up by themselves (only
awards earned after the game was picked count). Late finishes of older picks
count too. Linked members who are partway through the current game show up
under it with their progress toward beating it (the set's progression and win
condition achievements earned since the pick) and their latest achievement.
There is also an all-time board. The RetroAchievements sets for a vote winner are
found by its title and through Wikidata, and hosts can change them on their
account page.

Members who would rather not follow the Discord can turn on club emails on their
account page: a reminder a week before each meetup, a note when game of the
month voting opens, and the winner soon after the meetup. The winner email
quotes the opening of the game's Wikipedia article and carries a host's guide to
the ways to play it. Hosts write the guide on their account page the way they
would a Discord post, and can preview the email there. The email goes out the
morning after the meetup once a guide is saved, or without one two days later.
A host can also have a script of their own hand in a first draft through
`/api/gotm/guide-draft`. A draft is never sent: it fills the box on the account
page, the hosts listed in `ADMIN_EMAILS` get a note, and it only goes out once
a host saves it.
Every email has an unsubscribe link that works without signing in. The timing
and the daily sending cap are in `src/data/emails.ts`.

`/meetup` also takes RSVPs for the next meetup. Signed-in members answer
going, maybe, or can't make it, and can add a short note about what they are
bringing (a console, games, snacks). Everyone sees the headcount and the gear
list; the names behind them are shown to signed-in members only. The first note
a member saves while going is posted once to Discord, hosts can take a note
down, and the meetup reminder email carries the headcount. The note's length
limit is in `src/data/rsvp.ts`.

`/map` is a map of retro spots around Sacramento: game stores, arcades, and
places that repair or mod old hardware. Signed-in members suggest a place with
its street address, the server finds it with the Geocoding API, and it shows on
the map once a host approves it (a host's own additions show right away). A
host can also correct a place's name, kind, address, or link; a changed address
is looked up again, which moves the pin.
Members can leave one short tip per place. Everyone can read the tips; who
wrote them, and who suggested a place, is shown to signed-in members only. A
newly approved place and a member's first tip on a place are each posted once
to Discord, and hosts can take down any tip or place. The categories and
length limits are in `src/data/places.ts`.

`/calendar.ics` is a calendar feed of the meetups for calendar apps to subscribe
to, linked from `/meetup` and the footer of every page. It is generated from the schedule in
`src/data/meeting.ts`, lists every meetup from the first one through a year
ahead, and names the game of the month where one has been picked. A meetup that
moves is updated in place in subscribers' calendars.

## Develop

```sh
pnpm install
pnpm dev     # http://localhost:3000
pnpm test
```

Without `DATABASE_URL`, the site uses an in-memory Postgres
([PGlite](https://pglite.dev)) with `db/schema.sql` applied, so it runs with no
setup. Tests always use it. Without `GOOGLE_MAPS_API_KEY`, drive time lookups
and adding places to the map are disabled. Without `RESEND_API_KEY` in development, sign-in links and club
emails are printed to the server log instead of sent.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string (set by the Vercel Neon integration) |
| `GOOGLE_MAPS_API_KEY` | Server-side key for the Geocoding and Routes APIs |
| `DISCORD_WEBHOOK_URL` | Optional. Channel webhook that gets a results summary whenever a ballot is saved |
| `VOTING_CLOSES_AT` | Optional ISO timestamp. Overrides the closing time set in `src/data/polls.ts`, after which ballots are rejected |
| `SITE_URL` | Public origin, such as `https://sacretrogame.club`. Used for OAuth redirects and emailed links |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord OAuth app. Redirect URI: `<SITE_URL>/api/auth/discord/callback` |
| `DISCORD_GUILD_ID` | Only members of this Discord server can sign in with Discord |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client. Redirect URI: `<SITE_URL>/api/auth/google/callback` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sends sign-in links. `EMAIL_FROM` defaults to `Sac Retro Game Club <login@sacretrogame.club>` |
| `EMAIL_ANNOUNCE_FROM` | Optional. Sender of club emails. Defaults to `Sac Retro Game Club <admin@sacretrogame.club>` |
| `GUIDE_DRAFT_TOKEN` | Optional. A long random string. A script that shows it can ask which game needs a "how to play" guide and hand in a draft for a host to review |
| `DISCORD_GOTM_WEBHOOK_URL` | Optional. Channel webhook for new nominations, voting opening, and the winner |
| `DISCORD_MEETUP_WEBHOOK_URL` | Optional. Channel webhook that hears what members are bringing to the next meetup |
| `DISCORD_MAP_WEBHOOK_URL` | Optional. Channel webhook that hears about new places on the retro map and members' tips |
| `ADMIN_DISCORD_IDS`, `ADMIN_EMAILS` | Comma separated. Hosts who can open or close the game vote early, remove nominations, take down RSVP notes, describe the game of the month, and approve, edit, or remove map places and tips |
| `RA_API_KEY` | Optional. RetroAchievements web API key (from any RA account's settings). Without it, linking RetroAchievements is hidden, only the honor system box works, and nominations show no time to beat |
| `DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY` | Optional. The Discord app behind the intro gate: its bot token (needs Manage Roles and Send Messages) and its public key, used to verify requests to `/api/discord/interactions` |
| `DISCORD_MEMBER_ROLE_ID`, `DISCORD_INTRO_CHANNEL_ID` | The role a new member gets after introducing themselves, and the channel their intro is posted in |

Poll options live in `src/data/polls.ts` and branches in `src/data/libraries.ts`.
The meeting schedule shown on the homepage lives in `src/data/meeting.ts`, and the
game of the month picks in `src/data/games.ts`. Vote winners show up on the
homepage by themselves; an entry in `games.ts` for the same month takes over, to
add art and links. A host can add a sentence or two about the game on the account
page, which the homepage shows under the title. Game of the month limits and
timing are in `src/data/gotm.ts`.

## Setup scripts

- `scripts/gcp-setup.sh`: creates the GCP project, enables APIs, creates the restricted key.
- `pnpm migrate`: applies `db/schema.sql` to the database in `.env.local`.
- `scripts/backfill-play-times.mts`: fills in play times and HowLongToBeat links for nominations made before the site looked them up. A dry run unless given `--apply`.
- `scripts/dns.sh`: points the domain at Vercel through the Cloudflare API.

## How votes are counted

Instant runoff (`src/lib/irv.ts`). Voters may rank any subset. Each round the
last-place option is eliminated and its ballots move to their next pick, until
one option has more than half of the ballots still in play. Elimination ties are
broken by fewest first-round votes, then lowest Borda score, then list order.

Addresses entered for drive times are used for a single lookup and are never
stored or logged. The address of a place on the retro map is a business
address and is stored and shown.

For the game of the month, the site stores each member's display name, the id
Discord or Google gives their account, and their email address (for signing in
and recognizing the same person across sign-in options, never shown). Club
emails go to that address only if the member turns them on, and the site keeps
a record of which announcements each member was sent so nobody gets one twice.
Session and sign-in link tokens are stored only as hashes. Who voted is public;
how anyone ranked the games is not. Who finished each game is public. Members who
link RetroAchievements have their RA username stored and linked from the
leaderboard, and the site reads only their public awards and their public
progress on the current game.
