const mineflayer = require("mineflayer");
const { pathfinder, Movements, goals } = require("mineflayer-pathfinder");
const { Vec3 } = require("vec3");

const host = process.env.MC_HOST || "localhost";
const port = Number.parseInt(process.env.MC_PORT || "25565", 10);
const username = process.env.MC_USERNAME || "Herobrine";
const version = process.env.MC_VERSION || false;
const autoSurvival =
  (process.env.MC_AUTO_SURVIVAL || "true").toLowerCase() !== "false";
const autoAttack =
  (process.env.MC_AUTO_ATTACK || "true").toLowerCase() !== "false";
const ATTACK_RANGE = Number.parseFloat(process.env.MC_ATTACK_RANGE || "3");
const ATTACK_TICK_MS = Number.parseInt(process.env.MC_ATTACK_TICK_MS || "700", 10);

const BOX_SIZE = 5;
const WALL_HEIGHT = 3;
const SEARCH_RADIUS = 48;
const DOOR_WIDTH = 1;
const DOOR_HEIGHT = 2;
const RECONNECT_MS = Number.parseInt(process.env.MC_RECONNECT_MS || "5000", 10);

let bot;
let reconnectTimer = null;
let manualQuit = false;
let huntingEnabled = autoAttack;
let attackTimer = null;

function createAndConnectBot() {
  bot = mineflayer.createBot({
    host,
    port,
    username,
    version
  });

  bot.loadPlugin(pathfinder);
  registerBotHandlers();
}

const WOOD_FAMILIES = {
  oak: ["oak_log", "oak_wood", "stripped_oak_log", "stripped_oak_wood"],
  spruce: [
    "spruce_log",
    "spruce_wood",
    "stripped_spruce_log",
    "stripped_spruce_wood"
  ],
  birch: ["birch_log", "birch_wood", "stripped_birch_log", "stripped_birch_wood"],
  jungle: [
    "jungle_log",
    "jungle_wood",
    "stripped_jungle_log",
    "stripped_jungle_wood"
  ],
  acacia: [
    "acacia_log",
    "acacia_wood",
    "stripped_acacia_log",
    "stripped_acacia_wood"
  ],
  dark_oak: [
    "dark_oak_log",
    "dark_oak_wood",
    "stripped_dark_oak_log",
    "stripped_dark_oak_wood"
  ],
  mangrove: [
    "mangrove_log",
    "mangrove_wood",
    "stripped_mangrove_log",
    "stripped_mangrove_wood"
  ],
  cherry: [
    "cherry_log",
    "cherry_wood",
    "stripped_cherry_log",
    "stripped_cherry_wood"
  ],
  pale_oak: [
    "pale_oak_log",
    "pale_oak_wood",
    "stripped_pale_oak_log",
    "stripped_pale_oak_wood"
  ],
  crimson: [
    "crimson_stem",
    "crimson_hyphae",
    "stripped_crimson_stem",
    "stripped_crimson_hyphae"
  ],
  warped: [
    "warped_stem",
    "warped_hyphae",
    "stripped_warped_stem",
    "stripped_warped_hyphae"
  ]
};

const WOOD_BLOCK_NAMES = new Set(Object.values(WOOD_FAMILIES).flat());
const PLANK_NAMES = new Set(
  Object.keys(WOOD_FAMILIES).map((family) => `${family}_planks`)
);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function inventoryCountByName(name) {
  return bot.inventory
    .items()
    .filter((item) => item.name === name)
    .reduce((total, item) => total + item.count, 0);
}

function totalPlanksCount() {
  return bot.inventory
    .items()
    .filter((item) => PLANK_NAMES.has(item.name))
    .reduce((total, item) => total + item.count, 0);
}

function findBestPlankItem() {
  const planks = bot.inventory.items().filter((item) => PLANK_NAMES.has(item.name));
  if (!planks.length) return null;

  return planks.sort((a, b) => b.count - a.count)[0];
}

function estimateRequiredPlanks() {
  const perimeterPerLayer = BOX_SIZE * 4 - 4;
  const rawWallCount = perimeterPerLayer * WALL_HEIGHT;
  const doorwayOpening = DOOR_WIDTH * DOOR_HEIGHT;
  return rawWallCount - doorwayOpening;
}

async function moveNear(position, range = 1) {
  await bot.pathfinder.goto(new goals.GoalNear(position.x, position.y, position.z, range));
}

function getNearbyWoodPositions() {
  return bot.findBlocks({
    maxDistance: SEARCH_RADIUS,
    count: 256,
    matching: (block) => WOOD_BLOCK_NAMES.has(block.name)
  });
}

async function mineAllNearbyWood() {
  let mined = 0;

  while (true) {
    const positions = getNearbyWoodPositions();
    if (!positions.length) break;

    positions.sort((a, b) => bot.entity.position.distanceTo(a) - bot.entity.position.distanceTo(b));
    const targetPos = positions[0];
    const targetBlock = bot.blockAt(targetPos);
    if (!targetBlock || !WOOD_BLOCK_NAMES.has(targetBlock.name)) continue;
    if (!bot.canDigBlock(targetBlock)) continue;

    await moveNear(targetPos, 2);
    await bot.dig(targetBlock, true);
    mined += 1;
    await delay(120);
  }

  return mined;
}

async function craftPlanksFromWood() {
  const mcData = require("minecraft-data")(bot.version);
  let crafted = 0;

  for (const [family, woodNames] of Object.entries(WOOD_FAMILIES)) {
    const plankName = `${family}_planks`;
    const plankDef = mcData.itemsByName[plankName];
    if (!plankDef) continue;

    const woodCount = woodNames.reduce(
      (total, woodName) => total + inventoryCountByName(woodName),
      0
    );
    if (woodCount <= 0) continue;

    const recipes = bot.recipesFor(plankDef.id, null, 1, null);
    if (!recipes.length) continue;

    await bot.craft(recipes[0], woodCount, null);
    crafted += woodCount * 4;
    await delay(80);
  }

  return crafted;
}

function getBoxBuildTargets(origin) {
  const minX = origin.x;
  const maxX = origin.x + BOX_SIZE - 1;
  const minZ = origin.z;
  const maxZ = origin.z + BOX_SIZE - 1;

  const frontZ = minZ;
  const doorX = Math.floor((minX + maxX) / 2);
  const targets = [];

  for (let y = 1; y <= WALL_HEIGHT; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const onWestEastEdge = x === minX || x === maxX;
      for (let z = minZ; z <= maxZ; z += 1) {
        const onNorthSouthEdge = z === minZ || z === maxZ;
        if (!onWestEastEdge && !onNorthSouthEdge) continue;

        const isDoorGap = z === frontZ && x === doorX && y <= DOOR_HEIGHT;
        if (isDoorGap) continue;

        targets.push(new Vec3(x, origin.y + y, z));
      }
    }
  }

  return targets;
}

function findPlaceReference(targetPos) {
  const offsets = [
    new Vec3(0, -1, 0),
    new Vec3(1, 0, 0),
    new Vec3(-1, 0, 0),
    new Vec3(0, 0, 1),
    new Vec3(0, 0, -1),
    new Vec3(0, 1, 0)
  ];

  for (const offset of offsets) {
    const refPos = targetPos.plus(offset);
    const refBlock = bot.blockAt(refPos);
    if (!refBlock) continue;
    if (refBlock.name === "air") continue;
    if (!refBlock.boundingBox || refBlock.boundingBox !== "block") continue;

    const faceVector = targetPos.minus(refPos);
    return { refBlock, faceVector };
  }

  return null;
}

async function placeSingleBlock(targetPos, plankItemName) {
  const existing = bot.blockAt(targetPos);
  if (existing && existing.name === plankItemName) return true;
  if (existing && existing.name !== "air" && existing.boundingBox === "block") return true;

  const ref = findPlaceReference(targetPos);
  if (!ref) return false;

  const plankItem = bot.inventory.items().find((item) => item.name === plankItemName);
  if (!plankItem) return false;

  await bot.equip(plankItem, "hand");
  await moveNear(targetPos, 3);
  await bot.placeBlock(ref.refBlock, ref.faceVector);
  await delay(80);
  return true;
}

async function buildPlankBox() {
  const needed = estimateRequiredPlanks();
  const available = totalPlanksCount();
  if (available < needed) {
    throw new Error(`Not enough planks. Needed ${needed}, have ${available}.`);
  }

  const buildBaseY = bot.entity.position.floored().y - 1;
  const start = bot.entity.position.floored().offset(2, 0, 2);
  const origin = new Vec3(start.x, buildBaseY, start.z);
  const targets = getBoxBuildTargets(origin);

  for (const targetPos of targets) {
    const plankItem = findBestPlankItem();
    if (!plankItem) throw new Error("Out of planks while building.");

    try {
      await placeSingleBlock(targetPos, plankItem.name);
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      console.log(`Skipped ${targetPos.toString()}: ${msg}`);
    }
  }
}

let working = false;

async function runWoodBoxPipeline(requester) {
  if (working) {
    bot.chat("Already working on a task.");
    return;
  }

  working = true;
  try {
    bot.chat(`Starting wood -> planks -> box workflow for ${requester}.`);

    const mined = await mineAllNearbyWood();
    bot.chat(`Mined ${mined} wood blocks.`);

    const crafted = await craftPlanksFromWood();
    bot.chat(`Crafted about ${crafted} planks. Building now.`);

    await buildPlankBox();
    bot.chat("Box complete with a centered doorway opening.");
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    bot.chat(`Task failed: ${msg}`);
    console.error(err);
  } finally {
    working = false;
  }
}

function getNearestPlayerEntity() {
  const candidates = Object.values(bot.players)
    .filter((entry) => entry && entry.entity)
    .filter((entry) => entry.username !== bot.username);
  if (!candidates.length) return null;

  candidates.sort(
    (a, b) =>
      bot.entity.position.distanceTo(a.entity.position) -
      bot.entity.position.distanceTo(b.entity.position)
  );

  return candidates[0].entity;
}

function startHuntLoop() {
  if (attackTimer) return;

  attackTimer = setInterval(() => {
    if (!bot || !bot.entity || !huntingEnabled) return;

    const target = getNearestPlayerEntity();
    if (!target) {
      bot.pathfinder.setGoal(null);
      return;
    }

    bot.pathfinder.setGoal(
      new goals.GoalNear(target.position.x, target.position.y, target.position.z, 1),
      true
    );

    const distance = bot.entity.position.distanceTo(target.position);
    if (distance <= ATTACK_RANGE) {
      try {
        bot.attack(target);
      } catch (err) {
        // Ignore occasional transient attack errors while target is moving.
      }
    }
  }, ATTACK_TICK_MS);
}

function stopHuntLoop() {
  if (!attackTimer) return;
  clearInterval(attackTimer);
  attackTimer = null;
}

function scheduleReconnect() {
  if (manualQuit) return;
  if (reconnectTimer) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    console.log(`Reconnecting to ${host}:${port}...`);
    createAndConnectBot();
  }, RECONNECT_MS);
}

function registerBotHandlers() {
  bot.once("spawn", () => {
    const mcData = require("minecraft-data")(bot.version);
    const defaultMove = new Movements(bot, mcData);
    bot.pathfinder.setMovements(defaultMove);

    console.log(
      `Connected as ${bot.username} to ${host}:${port} (version: ${bot.version})`
    );
    if (autoSurvival) {
      setTimeout(() => {
        bot.chat(`/gamemode survival ${bot.username}`);
      }, 700);
    }
    if (huntingEnabled) {
      bot.chat("Herobrine mode active. I will hunt the nearest player.");
    }
    bot.chat("Online. Say 'woodbox' to start mining, crafting, and building.");
    startHuntLoop();
  });

  bot.on("chat", async (player, message) => {
    if (player === bot.username) return;

    if (message === "woodbox") {
      await runWoodBoxPipeline(player);
      return;
    }

    if (message === "hunt on") {
      huntingEnabled = true;
      bot.chat("Hunt mode enabled.");
      return;
    }

    if (message === "hunt off") {
      huntingEnabled = false;
      bot.pathfinder.setGoal(null);
      bot.chat("Hunt mode disabled.");
      return;
    }

    if (message === "quit") {
      manualQuit = true;
      bot.chat("Goodbye!");
      setTimeout(() => bot.quit("Requested by player"), 300);
    }
  });

  bot.on("kicked", (reason) => {
    console.log("Kicked reason:", reason);
  });

  bot.on("error", (err) => {
    console.error("Bot error:", err.message);
  });

  bot.on("end", (reason) => {
    console.log("Disconnected from server.", reason || "");
    working = false;
    stopHuntLoop();
    scheduleReconnect();
  });
}

process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

createAndConnectBot();
