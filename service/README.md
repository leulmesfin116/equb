# Equb Telegram Bot

A Telegram bot for managing a round-based Equb shuffle:
1. Participants join with `/join`.
2. Before each round, remaining participants upload a payment screenshot (photo).
3. The bot forwards each payment photo to the admin(s) with **Approve** / **Reject** buttons.
4. Once approved, the admin runs `/shuffle` to randomly pick 1 winner and remove them from the pool.
5. This repeats round by round until 1 participant remains (who becomes the final winner and completes the cycle).

## Setup

1. Create a bot with [@BotFather](https://t.me/BotFather) on Telegram and copy your `BOT_TOKEN`.
2. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Fill in `BOT_TOKEN` and `ADMIN_IDS` in `.env` (you can run the bot, send `/myid` to it, and copy your numeric user ID into `ADMIN_IDS`).
4. Start the bot:
   ```powershell
   npm run dev
   ```
   Or build and run in production:
   ```powershell
   npm run build
   npm start
   ```

## Commands

### Members
- `/start` — Instructions and command list
- `/join` — Join the current Equb cycle
- `/status` — View current round, remaining pool, payment statuses, and winners
- `/winners` — View winners selected so far
- `/myid` — Display your Telegram user ID and current chat ID
- *(Send a photo)* — Upload your payment screenshot for the current round

### Admins
- `/shuffle` — Shuffle all approved remaining members, pick 1 winner, and remove them from the pool
- `/shuffle force` — Shuffle only the currently approved members (if some members haven't paid yet)
- `/pending` — List members who haven't submitted or been approved for the current round
- `/restartround` — Clear all payment submissions/approvals for the current round and restart it
- `/remove <userId>` — Remove a member who hasn't won yet
- `/newcycle` — Start a new cycle keeping existing members
- `/newcycle fresh` — Start a new cycle and clear all members
