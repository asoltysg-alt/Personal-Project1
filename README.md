# Minecraft Survival Builder Bot

Minecraft bot using `mineflayer` that joins your local world, mines nearby wood,
crafts planks, and builds a plank box with a centered doorway opening.

## 1) Requirements

- Node.js 18+ installed
- A Java Edition Minecraft world opened to LAN, or a local server running

## 2) Install

```bash
npm install
```

## 3) Run

Default (joins `localhost:25565` as `LocalBot`):

```bash
npm start
```

Or set custom values:

```bash
MC_HOST=localhost MC_PORT=54123 MC_USERNAME=MyBot npm start
```

Defaults now use `MC_USERNAME=Herobrine`.

Optional: force protocol version if auto-detect fails:

```bash
MC_VERSION=1.20.4 MC_HOST=localhost MC_PORT=54123 npm start
```

Optional: disable automatic survival command on join:

```bash
MC_AUTO_SURVIVAL=false MC_HOST=localhost MC_PORT=54123 npm start
```

Optional: disable auto-attack mode:

```bash
MC_AUTO_ATTACK=false MC_HOST=localhost MC_PORT=54123 npm start
```

## 4) Local world steps

1. In Minecraft, open your single-player world.
2. Use **Open to LAN**.
3. Note the port shown in chat (example: `54123`).
4. Start the bot with `MC_PORT` set to that port.

## 5) Main command (in-game)

- `woodbox` - mines nearby wood logs/stems, crafts planks, builds a 5x5 wall box with a center door gap
- `hunt on` - attack nearest player continuously
- `hunt off` - stop attacking nearest player
- `quit` - bot disconnects

## Notes

- If your world is in offline mode/LAN, this works with just a username.
- If you use an authenticated online server, additional auth setup is needed.
- By default, the bot sends `/gamemode survival <botname>` after spawn.
  Your LAN world needs cheats enabled for this to work.
