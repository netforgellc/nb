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

To put links in messages players share, make a file `app/.env` with the line `NB_SITE_URL=https://your-site`
before `npm run sync`. Git ignores that file.

## Put it on your own iPhone

This works with a free Apple Account. You need a Mac with Apple silicon, macOS 26.6 or newer, and Xcode 27.

1. In Xcode, open Settings, then Apple Accounts, and add your Apple Account.
2. Run the commands above, ending with `npx cap open ios`.
3. Click **App** in the file list, then the **App** target, then **Signing & Capabilities**. Pick your Personal Team.
4. Plug in the iPhone, choose it at the top of the window, and press Run.
5. The iPhone asks for Developer Mode: Settings, Privacy & Security, Developer Mode. It restarts.
6. If it says the developer is not trusted: Settings, General, VPN & Device Management, then trust yourself.

A free account's app stops opening after 7 days. Press Run again to renew it. Do not delete the app first, or
you lose its saves. Test builds use the ID `com.netforgellc.natesbox.test`, which leaves the real one free for the
store. Xcode writes your team into the project file, so leave that change out of your commits.
