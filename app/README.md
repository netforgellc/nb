# The phone app

Nate's Box as an Android and iPhone app. [Capacitor](https://capacitorjs.com/) packs a copy of the
finished site into an app, so the games work with no internet. The games' own code is the same.

- `games.json`: the games in the app. The site can have more.
- `build-www.mjs`: builds the site, then makes `www/`, the copy that goes in the app.
- `src/shell.js`: what the app adds: safe saves, vibration, sharing and Android's Back button.
  `src/frame.js` hands those to each game.
- `android/`, `ios/`: the two app projects. `npm run icons` draws their icons from the site's favicon.

## Try it

You need Node 24 or newer, plus Android Studio for Android, or a Mac with Xcode 27 for iPhone.

```bash
cd app
npm install
npm run sync            # build the site and copy it into both projects
npx cap open android    # or: npx cap open ios
```

No tools? Every pull request that touches the app builds it. Open the **App** check, and download
`android-test-app` from its summary page to install on an Android phone.

Set `NB_SITE_URL` to the public site before `npm run sync` to put links in messages players share.
