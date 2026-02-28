# Minecraft Modular Assistant Bot

Minecraft bot using `mineflayer` with modular behavior modes in `src/modes/`.

## 1) Requirements

- Node.js 18+ installed
- A Java Edition Minecraft world opened to LAN, or a local server running

## 2) Install

```bash
npm install
```

## 3) Run

Default (joins `localhost:25565` as `sam`):

```bash
npm start
```

Or set custom values:

```bash
MC_HOST=localhost MC_PORT=54123 MC_USERNAME=MyBot npm start
```

Defaults now use `MC_USERNAME=sam`.

Optional: force protocol version if auto-detect fails:

```bash
MC_VERSION=1.20.4 MC_HOST=localhost MC_PORT=54123 npm start
```

Optional: disable automatic survival command on join:

```bash
MC_AUTO_SURVIVAL=false MC_HOST=localhost MC_PORT=54123 npm start
```

Optional: enable ChatGPT replies in Minecraft chat:

```bash
OPENAI_ENABLED=true OPENAI_API_KEY=your_key_here OPENAI_MODEL=gpt-4o-mini npm start
```

Optional: use a Microsoft account (uses that account's uploaded skin):

```bash
MC_AUTH=microsoft MC_USERNAME=you@example.com npm start
```

Optional: choose where Microsoft auth tokens are cached:

```bash
MC_AUTH=microsoft MC_USERNAME=you@example.com MC_PROFILES_FOLDER=.minecraft-bot-auth npm start
```

## 4) Local world steps

1. In Minecraft, open your single-player world.
2. Use **Open to LAN**.
3. Note the port shown in chat (example: `54123`).
4. Start the bot with `MC_PORT` set to that port.

## 5) Main command (in-game)

- `mining` / `mining mode` - staircase mining, ore search in radius, torch placement in darkness
- `fishing` / `fishing mode` - finds a 5x5 water area open to sky and casts to the center (requires fishing rod)
- `chat` / `chat mode` - Sam looks at you; your chat messages route through AI
- `follow` / `follow me` - Sam follows the player who issued the command
- `empty` / `drop inventory` - throws all inventory items on the ground, then returns to idle
- `attack` / `hunt hostile mobs` - hunts hostile mobs with bow/sword switching
- `destroy` / `destroy mode` - attacks non-player entities, burns flammable blocks, uses TNT+flint-and-steel, and retreats from blasts
- `hunt pigs cows sheep` - hunts farm animals (pig, cow, sheep)
- `shelter` / `build shelter` / `woodbox` - gathers wood and builds a 5x5 shelter with a centered door
- `set spawn` / `set spawn mode` - if a nearby bed is found, Sam right-clicks it to set spawn
- `mode off` / `idle` - switches to idle base behavior
- `quit` - bot disconnects from the server
- `gpt <question>` - asks ChatGPT directly
- `@sam <question>` - mention the bot to ask ChatGPT

## Notes

- If your world is in offline mode/LAN, this works with just a username.
- If you want a custom uploaded skin, use `MC_AUTH=microsoft` and log in with the account that has that skin.
- On first Microsoft login, a device-code prompt appears in terminal; after approval, tokens are reused from `MC_PROFILES_FOLDER`.
- In offline/LAN username mode, skins are server-controlled and may not show your custom skin unless the server has a skin plugin/mod.
- AI chat is opt-in and off by default. Set `OPENAI_ENABLED=true` and `OPENAI_API_KEY`.
- If AI chat causes spam kicks, tune: `OPENAI_CHAT_COOLDOWN_MS`, `OPENAI_CHAT_MAX_CHUNKS`, `OPENAI_CHAT_CHUNK_DELAY_MS`, and `OPENAI_CHAT_CHUNK_SIZE`.
- Base behavior: Sam can open doors, equip better armor only (no downgrade swapping), and use ranged/melee weapon switching.
- Attack mode: Sam uses bow at longer range and sword at close range. If he has a shield, he equips it off-hand and blocks near igniting creepers.
- Mining mode tuning: `MC_MINING_ORE_RADIUS` (default `6`), `MC_MINING_MAX_DEPTH` (default `-58`).
- Mode files live in `src/modes/` (`mining.js`, `chat.js`, `follow.js`, `empty.js`, `attack.js`, `shelter.js`).
- Optional: set `MC_AUTO_SURVIVAL=true` to send `/gamemode survival <botname>` after spawn.
  Your LAN world needs cheats enabled for this to work.
