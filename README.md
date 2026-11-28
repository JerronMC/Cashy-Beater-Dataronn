# Cashy Beater 2.0.0 — by DataRonn

A mobile-friendly Cashy tapping game update with account improvements, levels, 12 shop upgrades, rank titles, owner controls, community screens, friends, notifications, sound effects, smoother taps, and a refreshed interface.

**Contributors:** Claude Contributor · Jerron Contributor  
**Owner account name:** `Jerron`

## GitHub Pages setup

1. Create a new GitHub repository.
2. Upload the files in this ZIP directly to the repository root. Do not create a wrapper folder.
3. Open **Settings → Pages**.
4. Choose **Deploy from a branch**, select `main` and `/(root)`, then save.
5. Open the published GitHub Pages address over HTTPS.

No build step is needed. This version does not use Firebase and has no external database connection.

## Progress and account compatibility

Version 2.0.0 intentionally keeps the original browser storage keys:

- `cb_users`
- `cb_session`
- `cb_state_<username>`

Old browser-local accounts are loaded using their existing username, password hash, and saved game state. New state fields (Cashy Level, upgrades, and settings) are added with defaults; the update does not clear the existing local account records. Older PBKDF2 password hashes continue to be checked with their stored/legacy iteration behavior. New accounts and password changes use PBKDF2-SHA-256 with 210,000 iterations. If an old online session and its locally cached `cb_state_<username>` are still present, the update can recover that cached progress and asks the player to create a new local password. Keep that session active until the migration password has been set.

**Important:** the 1.0.0 project was configured with a Firebase Realtime Database URL. Because this 2.0.0 build removes Firebase completely, it cannot automatically download accounts or progress that exist only in that old remote database. Those remote records are not deleted by this ZIP, but they are not accessible to this static version. To migrate them, you need an export of the old database and a real replacement backend or a supported import format. Do not delete the old repository/database until you have confirmed that all needed player data has been backed up.

Use **Me → Export account backup** before clearing browser data, switching devices, or changing browsers. Import merges backup data and does not delete accounts already stored in the browser.

## 2.0.0 features

- Login and registration with stronger password rules for new accounts.
- Password change after verifying the current password.
- Login-attempt cooldown after repeated incorrect passwords.
- Cashy Levels: earnings receive a level-based bonus.
- 12 shop upgrades, including Tap Power, Auto Earner, Tap Booster, Idle Engine, Cashy Multiplier, Critical Tap, Daily Bonus, Lucky Box Plus, Streak Master, Smart Saver, Combo Core, and Jackpot Spark.
- Rank titles and badges, including `Highest · Rank #1` and the `Jerron Owner` title.
- Owner panel for the local `Jerron` account: ban/unban, change Cashy, change level, reset player progress, and set a temporary password.
- Account display-name editing, in-site notifications, sound and animation settings.
- Community screen with chat, friend requests, friend list, and direct-message screens.
- Online/offline/total account counters, local leaderboard, changelog, and backup export/import.
- Faster tap response, smoother UI transitions, and sound effects.

## Important limitations (no backend)

GitHub Pages only serves static files. With no backend of any kind, some requested features can only work locally:

- Accounts and progress are saved in the current browser/device. They are not shared across devices.
- The screens named Global Chat, Friends, and Friend Chat save messages and relationships in this browser only. They are not worldwide or cross-device features.
- User counters and the leaderboard count local browser accounts only. They are not real global player statistics.
- Owner actions affect local browser accounts only. The owner panel is a client-side name check, not secure server-side owner authentication. A public competitive game must use a trusted backend before relying on bans, account resets, password resets, or currency changes.
- Passwords are hashed before being stored, but local browser storage is not a secure authentication server. There is no email verification or email-based forgotten-password recovery in this version. Do not reuse an important password.

To make global chat, genuine online counters, secure owner moderation, and cross-device accounts real, the game needs a backend (for example, a Cloudflare Worker with a database or another trusted service). This release deliberately does not include Firebase or pretend that GitHub Pages alone can provide those services.

## Files

`index.html` · `style.css` · `app.js` · `config.js` · `logo.svg` · `manifest.webmanifest` · `icon-192.png` · `icon-512.png` · `.nojekyll`
