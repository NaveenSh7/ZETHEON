# Zetheon

Discover the living world: take a photo of an animal or plant in India to find out what it is, add it to the map, and explore what others have found.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, SQLite through Drizzle, and MapLibre. Photos are identified by BioCLIP 2.5, which runs on your own machine.

## Run it

```bash
npm install
npm run identifier:setup   # once: downloads the 2.5 GB model
npm run dev
```

Open http://localhost:3000. `npm run dev` starts the website and the identifier together. The identifier needs about 3 GB of free memory. Without the model, everything else still works.

The first run creates `data/zetheon.db` and fills it with species and open sightings from `data/seed`. To start over, stop the server and delete `data/zetheon.db*` and `data/uploads`.

## What's in it

| Page             | What it does                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `/`              | India drawn from its sightings, month by month                        |
| `/map`           | Filter by species, group, state, month, year and source               |
| `/species`       | Browse and search, with descriptions, seasons and conservation status |
| `/sightings`     | Recent sightings, each with identifications and comments              |
| `/identify`      | Take or choose a photo and find out what it is, without an account    |
| `/sightings/new` | Add an identified photo to the map (needs an account)                 |
| `/communities`   | Find, join or start a group, and post in it                           |
| `/about`         | About us: what Zetheon is, how it works, and how to contact the team  |
| `/about/records` | How records, location privacy and sources work                        |
| `/settings`      | Choose the light blue or the green and black theme                    |

## Where things live

```
src/app          pages and route handlers
src/components   interface components (map/ holds everything MapLibre)
src/lib          shared code that is safe in the browser
src/server       database, sign-in, queries and server actions
identifier       the AI service that names photos, separate from the website
drizzle          database migrations
data/seed        species and open sightings, checked in (india-species.json.gz has the short pages)
scripts          database setup and the seed data importer
```

## How identifying works

1. The browser sends the photo to `/api/identify`. Photos taken with the in-page camera come with the device's location. For photos from a gallery, the server reads the place and date from the file.
2. The website sends a small copy without metadata to the identifier, with the state it was taken in.
3. The identifier turns the photo into 1,024 numbers, compares them with each species recorded in India (`identifier/model/names.bin`), and weighs in how often each is recorded in that state.
4. The answer comes back with a signed ticket. Nothing is stored. If the person wants to add the photo to the map, their browser keeps both through login (`src/lib/draft.ts`), and the ticket shows that the place, date and suggestions are the ones we gave out for that file.

Tested on 400 clear photos from India taken after the model was released: the first answer was the right species for 81.5%, and the right one was in the top five for 94%. It gave a single name for 77% of them, and 94% of those were right. Expect less from blurry or distant photos.

After refreshing the species with `npm run species:fetch`, run `python identifier/build-names.py` too, so the identifier knows the new names.

## Rules worth knowing before changing things

- **Identifying never needs an account**, and the photo isn't kept unless the person adds it.
- **The AI never counts as a vote.** Its suggestions are stored apart from people's, a sighting only it has named stays at an approximate location, and the status says so.
- **Evidence is labelled, not trusted.** A sighting's place and date are each `live`, `photo` or `hand`. Camera data can be edited and a browser can report a false location, so never call any of them verified.
- **Exact locations are private.** `exact_lat` and `exact_lng` are only read by `getOwnExactLocation`. Everything public uses `public_lat` and `public_lng`, which `applyConsensus` in `src/server/actions.ts` recalculates whenever an identification changes. The rules are in `src/lib/consensus.ts` and covered by tests.
- **Seed sightings are a sample**, spread on purpose across states and months. Don't count them to show how common a species is or when it appears. Use `monthlyRecords` for seasons.
- **Colours go through the theme.** Both themes are lists of the same names in `src/app/globals.css`. Use those names (`bg-paper`, `text-soft`, `themeColor("map-land")`) instead of raw colours. To add a theme, add a block there and an entry in `src/lib/theme.ts`.
- **Zetheon's own sightings come first.** The homepage map and its months, the map page, the sightings page and species pages all start with sightings shared on Zetheon. The open records from iNaturalist are one switch away, never the default.
- **Private communities stay private.** Only members see a private community's name, posts and comments. Others get "This community is private", and it never shows in search. `canSee` in `src/server/communities.ts` decides this, and the invite code in `?invite=` is the only way in. The creator can hide posts but not delete them; the writer can delete their own.
- **Count subqueries name their tables.** Drizzle leaves the table off columns when a query reads one table, so a bare `"id"` inside `(select count(*) ...)` means the subquery's own table. Wrap every column in those subqueries in `qualified()` from `src/server/db/qualified.ts`.
- **India's borders** come from DataMeet, not from the base map, so OpenStreetMap's boundary layers are left out in `src/components/map/base-map.ts`.

## Commands

| Command                             |                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`                       | Set up the database if needed, then start the website and the identifier               |
| `npm run identifier:setup`          | Download the model                                                                     |
| `npm run identifier`                | Start only the identifier                                                              |
| `npm run build`, `npm start`        | Build and run for production                                                           |
| `npm test`                          | Test the identification, evidence, privacy and sign-in redirect and Google login rules |
| `npm run lint`, `npm run typecheck` | Check the code                                                                         |
| `npm run db:generate`               | Create a migration after editing `src/server/db/schema.ts`                             |
| `npm run species:fetch`             | Refresh the list of every species in India (about 45 minutes)                          |
| `npm run seed:fetch`                | Download fresh seed data (slow: the sources limit how fast you can ask)                |

## Settings

All optional. Put them in `.env` (copy `.env.example`, which explains each one); `.env` is never committed.

| Variable                                   | Default                    |                                                                                                                      |
| ------------------------------------------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |                            | Turn on "Continue with Google". See below                                                                            |
| `SITE_URL`                                 | the address in the browser | The site's public address, such as `https://zetheon.in`. Google sends people back to `SITE_URL/auth/google/callback` |
| `DATABASE_URL`                             | `file:./data/zetheon.db`   | A SQLite file or a hosted libSQL database                                                                            |
| `DATABASE_AUTH_TOKEN`                      |                            | Needed by hosted libSQL databases                                                                                    |
| `UPLOAD_DIR`                               | `data/uploads`             | Where photos are stored                                                                                              |
| `IDENTIFIER_URL`                           | `http://127.0.0.1:8787`    | Where the identifier runs. When set, `npm run dev` doesn't start one                                                 |
| `IDENTIFIER_KEY`                           |                            | A shared secret. Set it on both the website and a hosted identifier                                                  |
| `IDENTIFIER_THREADS`                       | half the processors        | How many the identifier may use                                                                                      |
| `ADMIN_EMAILS`, `ADMIN_PASSWORD`           |                            | Who can open the admin pages, and the password asked for there. See below                                            |
| `ALLOW_HTTP_SESSIONS`                      |                            | Set to `1` to sign in to a production build over plain HTTP on your own machine                                      |

## Admin pages

`/admin` lists every sighting, person and comment, and lets you edit or delete any of them.

1. In `.env`, set `ADMIN_EMAILS` to the email of your account (several are separated by commas) and `ADMIN_PASSWORD` to a password. Restart `npm run dev`.
2. Log in with that account. "Admin" appears in the account menu.
3. Enter the admin password. The admin pages stay open on that device for 12 hours, or until you lock them or log out.

Everyone else, logged in or not, gets "page not found" there. With either setting empty, nobody does.

Anyone can report a sighting from its page, logged in or not, by choosing what's wrong and saying why. Reports go to the Reports tab, which shows how many are open. Each person can send 10 reports an hour.

A sighting can also be hidden instead of deleted, from its admin page, from Reports, or by ticking several in Sightings. A hidden sighting stays in the database with its photo, comments and likes, but it's left out of every public page, list and map. Only the person who shared it can still open it, and they see a notice with the team's reason, if one was given. Hiding marks any open reports on it as dealt with. "Show it on the site again" puts it back as it was.

## Logging in with Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), set up the OAuth consent screen, then create an OAuth client ID of type _Web application_.
2. Add `http://localhost:3000/auth/google/callback` as an authorised redirect URI, and later `https://<your domain>/auth/google/callback`.
3. Put the client ID and secret in `.env` and restart `npm run dev`.

The code is in `src/server/google.ts` and `src/app/auth/google`. It asks Google only for the person's name and email. A Google login never joins up with an existing email-and-password account of the same address, because sign-up doesn't check that people own their email; that person is asked to log in with their password instead.

## Before deploying

Photos are saved to the server's disk, so a host with temporary storage (such as Vercel) needs object storage added in `src/server/photos.ts` first. The satellite map on the Map page uses EOX's Sentinel-2 cloudless tiles, which are free for non-commercial sites only. If Zetheon starts making money (ads, paid plans), change `SATELLITE_TILES` in `src/components/map/base-map.ts` to a provider you have a licence for. The limits on failed logins, photos per visitor, reports, comments, new communities and posts are kept in memory, so they only work with a single server.

**[deploy/README.md](deploy/README.md) puts Zetheon online on AWS, step by step:** the website on a Lightsail server (`Dockerfile`, `deploy/docker-compose.yml`, Caddy for https), the identifier on AWS Lambda (`identifier/lambda.Dockerfile`), and nightly backups to S3. `identifier/Dockerfile` packages the identifier for other container hosts such as Google Cloud Run: give it 4 GB of memory and 2 or more processors, let it scale to zero, and cap it at one or two instances so a flood of photos can't run up a bill. Either way, set `IDENTIFIER_URL` and `IDENTIFIER_KEY` on the website.

Browsers only allow the camera on `https` pages and on `localhost`, so opening the site from a phone by this computer's IP address won't start it.
