# SwipeDine

Swipe on restaurants, match with a friend, then plan dinner in the chat. Starting in Stamford, Connecticut.

1. Add friends by username. Everyone sets their own filters and swipes whenever they like.
2. When you and a friend both say yes to a place, it's a match.
3. You each pick a favorite. Same pick? That's the place. Different picks? Sort it out in the chat.
4. One of you suggests a day and time, the other says yes, and dinner is set.

Swipes and matches clear after 24 hours, or sooner with "Reset swipes". A place you both picked stays for a week. Chats and dinners stay.

The app is one codebase for iPhone and Android, built with Expo (React Native). The server is Node with MongoDB.

## How the folder is organized

```
SwipeDine/
  App.tsx              The top bar, footer, pop-ups and which screen is showing
  src/                 The app
    screens/           Intro, Welcome, Swipe, Filters, Friends, Friend (the chat), Matches, Times, MatchPopup, Profile
    components/        Pieces screens share: buttons, cards, avatars, photos
    backend/           Where data comes from: demo.ts (pretend friends) or server.ts (real)
    data/              restaurants.json: real Stamford restaurants, made by the pipeline
    lib/               Small helpers: planning steps, distances, phone cache, picture resizing, types
  server/              The server
    app.js             Everything the app can ask for
    auth, friends, swiping, dinners, restaurants, google     One file per job
    db.js              The MongoDB connection
    live.js            Tells phones right away when something changes
    test/              Checks the whole server. Run with: cd server && npm test
  pipeline/            Turns raw listings into the finished app data. Run the notebooks in order
    01_ingest_restaurant_listings               Pull the raw lists, and see every data source
    02_clean_and_deduplicate_listings           Keep real, open Connecticut restaurants, once each
    03_curate_restaurant_data                   Fix wrong details, add prices and photos, and hide places, from my_picks.csv
    04_enrich_menus_hours_and_contacts          Add details from each restaurant's own website
    05_publish_restaurants_to_app               Load the finished list into the app and server
    06_enrich_why_people_go                     Add the reason to visit each restaurant, with its source
    07_generate_ai_restaurant_covers            Create an illustration for each restaurant from its reason
    08_validate_data_and_covers                 QA: what's closed, what's missing and which covers pass
    restaurant_tools.py                         Code every notebook uses, including your launch towns and the restaurant types
    review_tools.py                             The code behind notebooks 06, 07 and 08
    website_reader.py                           Reads one restaurant's website, and checks it's really theirs
    sample_google_data.py                       Makes up ratings, prices and hours in Google's format
  covers/              Makes the illustrated covers
    make_covers.py                              Draws them
    review_page.py                              Builds the page for looking over the covers
    cover_prompts.py                            Writes each prompt from data/why_people_go.csv, in one style
    food_ideas.py                               Typical dishes, for restaurants not researched yet
    backup_covers.py                            General covers that fill in until a restaurant has its own
  data/                What the pipeline makes: raw/, clean/, ready/, and the spreadsheets you edit
  old/                 Backups from before big changes, and the earlier Supabase version. The app never uses it
```

## 1. Try the demo (no server needed)

```
cd ~/Desktop/SwipeDine
npm install
npx expo start --clear
```

- **In your browser:** press `w`.
- **On your phone:** install the free **Expo Go** app and scan the QR code. Your phone and computer must be on the same Wi-Fi.
  If Expo Go says the project is too new, update Expo Go.

Friends are simulated. They pick favorites, answer in the chat and suggest times.

## 2. Load real Connecticut restaurants (free, no accounts)

In VS Code, open each notebook in `pipeline/` in order and click **Run All**. Python 3.9 or newer works.
Then restart the app, and the server if it's running.

**The spreadsheets you edit**, all in `data/`:

| File | What it decides |
|---|---|
| `why_people_go.csv` | Why people go, its source, and the picture for the cover |
| `open_check.csv` | `yes` or `no`: is it still open? Then run notebooks 02, 03 and 05 |
| `qa_covers.csv` | `pass` or `redo` for each cover |
| `my_picks.csv` | Corrections: websites, types, prices, and places to hide |

- **Add towns:** change `LAUNCH_TOWNS` in `restaurant_tools.py`.
- **Remove a bad listing:** add its name and town to `data/my_picks.csv` with `yes` under `hide`.
- **Wrong picture?** Put `none` under `photo_url` in the same file.
- **Pictures are commercial-use only.** They're listed with their licenses in `data/sources/`. `data/ask_owners.csv` lists owners to ask for more. Once one says yes, put `yes` under `photo_ok` to use the photos from their website.
- **Add your own photos:** put a link in the `photo_url` column of the same file. Only use photos you have permission for.

## Illustrated covers

Restaurants with no real picture get an illustration, always labeled. Each restaurant gets its own, from its row in `data/why_people_go.csv`: its signature dish or the atmosphere people go for, and its colors. Branches of one place share a cover with `yes` under `all_locations`. Restaurants without a picture written down share covers planned by `covers/backup_covers.py`, made with `--all`.

You need [uv](https://docs.astral.sh/uv/). Use `07_generate_ai_restaurant_covers`, or in Terminal, from this folder:

```
uv run covers/make_covers.py --unique       # free, on an Apple chip Mac
```

- **Look-alikes:** each new cover is compared with the others and made again if it's too close. The review page shows the scores. Change `LIMIT` in `covers/cover_prompts.py` to be stricter or looser.
- **Made-up words:** each new cover is checked with your Mac's text recognition and drawn again if the AI added any.
- **Check every one:** run `open_review()` in notebook 07, click the bad ones and press Save. Then `finish_covers()` draws them again.
- **Want OpenAI's model instead?** Put `OPENAI_API_KEY=` and your key in `covers/.env`, then add `--openai`. It costs money, shows an estimate and asks first.
- **Made some in ChatGPT?** Run with `--prompts`, save each image in `covers/inbox` under its key, then run with no options.
- **More variety:** add `--variants 2`.
- **Records:** `covers/made.csv` keeps the prompt, tool, date and license for every image.

## 3. Use real accounts, with two phones

You need Node 20.19 or newer (`node --version`). Open two Terminal windows, both in `~/Desktop/SwipeDine`:

```
npm run server        # window 1: the server and database
npm run live          # window 2: the app, using that server
```

The first start downloads MongoDB, which can take a few minutes. After that, your data stays in `server/.data`.
Scan the QR code with both phones, create an account on each, and add one from the other by username.

- **Can't connect?** Allow Node through your Mac's firewall if it asks, and check that everything is on the same Wi-Fi.
- **Forgot a password?** While testing, the code shows up in the server's window instead of an email.

## 4. Put it online (later)

1. Create a free cluster at MongoDB Atlas and copy its connection string.
2. Host the `server` folder on a Node host such as Render. Set `MONGODB_URI`, `NODE_ENV=production` and `TRUST_PROXY=1` there.
3. Copy `.env.example` to `.env` and add your server's `https://` address.

With `NODE_ENV=production`, sample ratings, prices and hours are left out. Password reset is off until you connect an email service in `server/auth.js`.

**Live Google photos, ratings and hours:** add `GOOGLE_PLACES_KEY` to the server. It can cost money, so it stops after 30 of each a day
(`GOOGLE_DAILY_CAP`). Never put that key in the app or in a chat.

## What's saved and what's live

| Data | Where it lives |
|---|---|
| Accounts, friends, filters, swipes, matches, chats, dinners | MongoDB. Passwords are stored only as a one-way hash |
| Profile pictures | MongoDB, shrunk to a small square. Only friends, and people you've asked, can load them |
| Restaurant names, types and places | MongoDB, plus 7 days on the phone |
| Sample ratings, prices and hours | MongoDB, labeled "Sample" in the app |
| Google photos, ratings and hours | Loaded live with credit, never saved |

People you report are in the `blocks` collection with `reported: true`, and their chat is kept. Check it regularly once you launch.

## Not built yet

- Notifications when the app is closed
- Restaurant logos and OpenTable links
- App Store and Google Play setup: icon, privacy policy, store accounts
# swipeDine
# swipeDine
