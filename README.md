# Entente

A browser game of alliances and betrayal on the map of 1901 Europe, for 2 to 7 players.
Players write secret orders whenever they like. When everyone has submitted, the turn resolves
on the server and the map updates for all players.

The stack: static files and two serverless functions on **Vercel**, with **Firebase**
handling sign-in and the realtime database. Both have free tiers that easily cover a group of friends.

## How it works

- `public/` is the game in the browser: map, order entry, standings, history and table talk.
- `public/engine.js` is the rules engine. The browser and the server share this one file.
- `api/game.js` is the only thing that changes a game: creating it, seats, starting it, and resolving turns.
- `api/cron.js` runs once a day and resolves any turn whose deadline has passed. Missing orders hold.
- `firestore.rules` locks things down. Browsers can't edit the board, and each player can read only their own orders.
  Everyone can see who has submitted, but not what they wrote, until the turn resolves.

## Setup (about 15 minutes)

### 1. Firebase

1. Create a project at https://console.firebase.google.com (Google Analytics is not needed).
2. **Build → Firestore Database → Create database.** Choose production mode and any location.
3. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.
4. **Build → Authentication → Get started.** Under **Sign-in method**, enable **Anonymous** and **Google**.
5. **Project settings → General → Your apps → Web app (`</>`).** Register an app, then copy the
   `firebaseConfig` values into `public/firebase-config.js`. These values are safe to commit;
   the security rules are what protect your data.
6. **Project settings → Service accounts → Generate new private key.** This downloads a JSON file.
   Keep it secret and never commit it.

### 2. Vercel

1. Push this folder to a GitHub repository and import it at https://vercel.com/new.
   - Framework preset: **Other**
   - Build command: leave empty
   - Output directory: `public`
2. Under **Settings → Environment Variables**, add:
   - `FIREBASE_SERVICE_ACCOUNT`: the whole contents of the service-account JSON file.
     If pasting multi-line JSON gives you trouble, base64-encode it first; both forms work.
   - `CRON_SECRET`: any long random string. Vercel sends it to the daily job automatically.
3. Deploy.

### 3. Connect the two

In Firebase, open **Authentication → Settings → Authorized domains** and add your Vercel domain
(for example `entente-yourname.vercel.app`, plus any custom domain). Google sign-in won't work until you do.

That's it. Open the site, sign in, create a game, and send the game link to your friends.

## Running it locally

```bash
npm install
npm test                 # rules engine + server logic tests (no Firebase needed)
npx vercel dev           # serves the site and the API at http://localhost:3000
```

For `vercel dev`, put `FIREBASE_SERVICE_ACCOUNT` in a `.env` file, and add `localhost` to the
authorized domains in Firebase (it's usually there by default).

## Notes

- **Deadlines.** Each game has a turn length of 1, 2 or 3 days, or a week. The daily job resolves overdue turns.
  Vercel's free plan runs cron jobs once a day, so a turn can run up to a day past its deadline. The game's
  creator can also press **Resolve turn now** at any time.
- **Guests vs Google.** Guest accounts live in one browser. If a guest clears their cookies or switches devices,
  they lose their seat. The game's creator can then remove them, and they can take the seat again.
- **Changing the rules.** All adjudication lives in `public/engine.js`. Run `npm test` after any change.
- **Costs.** A game with 7 players is a few thousand database reads and writes a week, well inside
  Firebase's free tier.
