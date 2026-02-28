const mineflayer = require("mineflayer");
const { pathfinder, Movements, goals } = require("mineflayer-pathfinder");
const { Vec3 } = require("vec3");

const createMiningMode = require("./modes/mining");
const createChatMode = require("./modes/chat");
const createFollowMode = require("./modes/follow");
const createEmptyMode = require("./modes/empty");
const createAttackMode = require("./modes/attack");
const createShelterMode = require("./modes/shelter");
const createDestroyMode = require("./modes/destroy");
const createSetSpawnMode = require("./modes/set_spawn");
const createFishingMode = require("./modes/fishing");

const config = {
  host: process.env.MC_HOST || "localhost",
  port: Number.parseInt(process.env.MC_PORT || "25565", 10),
  username: process.env.MC_USERNAME || "sam",
  version: process.env.MC_VERSION || false,
  authMode: (process.env.MC_AUTH || "offline").toLowerCase(),
  profilesFolder: process.env.MC_PROFILES_FOLDER || ".minecraft-bot-auth",
  autoReconnect: (process.env.MC_AUTO_RECONNECT || "false").toLowerCase() === "true",
  reconnectMs: Number.parseInt(process.env.MC_RECONNECT_MS || "5000", 10),
  autoSurvival: (process.env.MC_AUTO_SURVIVAL || "false").toLowerCase() === "true",
  attackTickMs: Number.parseInt(process.env.MC_ATTACK_TICK_MS || "700", 10),
  attackRange: Number.parseFloat(process.env.MC_ATTACK_RANGE || "3"),
  bowMinRange: Number.parseFloat(process.env.MC_BOW_MIN_RANGE || "8"),
  bowMaxRange: Number.parseFloat(process.env.MC_BOW_MAX_RANGE || "24"),
  miningOreRadius: Number.parseInt(process.env.MC_MINING_ORE_RADIUS || "6", 10),
  miningMaxDepth: Number.parseInt(process.env.MC_MINING_MAX_DEPTH || "-58", 10),
  idleWanderRadius: Number.parseInt(process.env.MC_IDLE_WANDER_RADIUS || "8", 10),
  idleWanderIntervalMs: Number.parseInt(process.env.MC_IDLE_WANDER_INTERVAL_MS || "9000", 10),
  openAiEnabled: (process.env.OPENAI_ENABLED || "false").toLowerCase() === "true",
  openAiApiKey: process.env.OPENAI_API_KEY || "",
  openAiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
  openAiTimeoutMs: Number.parseInt(process.env.OPENAI_TIMEOUT_MS || "20000", 10),
  openAiCooldownMs: Number.parseInt(process.env.OPENAI_CHAT_COOLDOWN_MS || "6000", 10),
  openAiChunkSize: Number.parseInt(process.env.OPENAI_CHAT_CHUNK_SIZE || "120", 10),
  openAiMaxChunks: Number.parseInt(process.env.OPENAI_CHAT_MAX_CHUNKS || "2", 10),
  openAiChunkDelayMs: Number.parseInt(process.env.OPENAI_CHAT_CHUNK_DELAY_MS || "1200", 10)
};

const ORE_BLOCK_NAMES = new Set([
  "coal_ore",
  "deepslate_coal_ore",
  "iron_ore",
  "deepslate_iron_ore",
  "copper_ore",
  "deepslate_copper_ore",
  "gold_ore",
  "deepslate_gold_ore",
  "redstone_ore",
  "deepslate_redstone_ore",
  "lapis_ore",
  "deepslate_lapis_ore",
  "emerald_ore",
  "deepslate_emerald_ore",
  "diamond_ore",
  "deepslate_diamond_ore",
  "nether_gold_ore",
  "nether_quartz_ore"
]);

const HOSTILE_MOB_NAMES = new Set([
  "blaze",
  "bogged",
  "breeze",
  "creaking",
  "zombie",
  "husk",
  "drowned",
  "skeleton",
  "stray",
  "wither_skeleton",
  "creeper",
  "spider",
  "cave_spider",
  "enderman",
  "endermite",
  "ghast",
  "guardian",
  "elder_guardian",
  "witch",
  "pillager",
  "vindicator",
  "evoker",
  "ravager",
  "shulker",
  "silverfish",
  "slime",
  "magma_cube",
  "phantom",
  "vex",
  "warden",
  "wither",
  "zombified_piglin",
  "piglin_brute",
  "hoglin",
  "zoglin"
]);

const FARM_MOB_NAMES = new Set(["pig", "cow", "sheep"]);

const MATERIAL_TIER = {
  wooden: 1,
  golden: 2,
  stone: 3,
  iron: 4,
  diamond: 5,
  netherite: 6
};

const ARMOR_ORDER = {
  head: [
    "netherite_helmet",
    "diamond_helmet",
    "iron_helmet",
    "chainmail_helmet",
    "golden_helmet",
    "turtle_helmet",
    "leather_helmet"
  ],
  torso: [
    "netherite_chestplate",
    "diamond_chestplate",
    "iron_chestplate",
    "chainmail_chestplate",
    "golden_chestplate",
    "leather_chestplate"
  ],
  legs: [
    "netherite_leggings",
    "diamond_leggings",
    "iron_leggings",
    "chainmail_leggings",
    "golden_leggings",
    "leather_leggings"
  ],
  feet: [
    "netherite_boots",
    "diamond_boots",
    "iron_boots",
    "chainmail_boots",
    "golden_boots",
    "leather_boots"
  ]
};

let bot;
let reconnectTimer = null;
let reconnectDelayMs = config.reconnectMs;
let manualQuit = false;
let behaviorTimer = null;
let behaviorBusy = false;
let activeModeId = "idle";
let activeMode = null;
let modeMap = new Map();
let commandToMode = new Map();
let idleNextWanderAt = 0;

let aiBusy = false;
let aiCooldownUntil = 0;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function chatInChunks(text, chunkSize = config.openAiChunkSize) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const chunks = [];
  let remaining = normalized;
  while (remaining.length > chunkSize) {
    let cut = remaining.lastIndexOf(" ", chunkSize);
    if (cut < 1) cut = chunkSize;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining.length) chunks.push(remaining);
  return chunks;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getMentionPrompt(message, botName) {
  const text = String(message || "");
  const mentionPattern = new RegExp(`@${escapeRegex(botName)}\\b`, "i");
  const match = text.match(mentionPattern);
  if (!match) return null;

  const withoutMention = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  return withoutMention.replace(/^[\s:,\-]+/, "").trim();
}

async function askOpenAI(question, player) {
  const input = String(question || "").trim();
  if (!input) return "Ask me a question.";
  if (!config.openAiEnabled) return "AI chat is disabled. Set OPENAI_ENABLED=true.";
  if (!config.openAiApiKey) return "OPENAI_API_KEY is not set.";

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.openAiTimeoutMs);
  let response;

  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.openAiApiKey}`
      },
      body: JSON.stringify({
        model: config.openAiModel,
        input: [
          {
            role: "system",
            content: "You are concise and practical in Minecraft chat."
          },
          {
            role: "user",
            content: `Player ${player} asks: ${input}`
          }
        ]
      }),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI API error ${response.status}: ${body.slice(0, 180)}`);
  }

  const json = await response.json();
  return (json.output_text || "").trim() || "I could not generate a response.";
}

async function handleAiChatPrompt(prompt, player) {
  if (aiBusy) {
    bot.chat("AI is busy. Try again in a moment.");
    return;
  }
  if (Date.now() < aiCooldownUntil) return;

  aiBusy = true;
  try {
    const reply = await askOpenAI(prompt, player);
    const chunks = chatInChunks(reply).slice(0, config.openAiMaxChunks);
    for (const chunk of chunks) {
      bot.chat(chunk);
      await delay(config.openAiChunkDelayMs);
    }
    aiCooldownUntil = Date.now() + config.openAiCooldownMs;
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    bot.chat(`AI error: ${msg.slice(0, 180)}`);
  } finally {
    aiBusy = false;
  }
}

function getEquippedItem(destination) {
  const slot = bot.getEquipmentDestSlot(destination);
  return bot.inventory.slots[slot] || null;
}

function getArmorRank(name, destination) {
  const list = ARMOR_ORDER[destination];
  if (!list || !name) return Number.POSITIVE_INFINITY;
  const rank = list.indexOf(name);
  return rank === -1 ? Number.POSITIVE_INFINITY : rank;
}

async function equipIfNeeded(item, destination) {
  if (!item) return false;
  const equipped = getEquippedItem(destination);
  if (equipped && equipped.type === item.type) return true;

  try {
    await bot.equip(item, destination);
    return true;
  } catch (err) {
    return false;
  }
}

async function equipBestArmor() {
  for (const [destination, names] of Object.entries(ARMOR_ORDER)) {
    const equipped = getEquippedItem(destination);
    const equippedRank = getArmorRank(equipped ? equipped.name : null, destination);

    const bestCandidate = names
      .map((name) => bot.inventory.items().find((item) => item.name === name))
      .find(Boolean);

    if (!bestCandidate) continue;

    const candidateRank = getArmorRank(bestCandidate.name, destination);
    if (candidateRank < equippedRank) {
      await equipIfNeeded(bestCandidate, destination);
    }
  }
}

async function equipShieldIfPresent() {
  const equipped = getEquippedItem("off-hand");
  if (equipped && equipped.name === "shield") return true;

  const shield = bot.inventory.items().find((item) => item.name === "shield");
  if (!shield) return false;
  await equipIfNeeded(shield, "off-hand");
  return true;
}

function getMaterialTier(itemName) {
  const key = Object.keys(MATERIAL_TIER).find((material) =>
    itemName.startsWith(`${material}_`)
  );
  return key ? MATERIAL_TIER[key] : 0;
}

function getBestSword() {
  const swords = bot.inventory.items().filter((item) => item.name.endsWith("_sword"));
  if (!swords.length) return null;
  return swords.sort((a, b) => getMaterialTier(b.name) - getMaterialTier(a.name))[0];
}

function getBestBow() {
  return bot.inventory.items().find((item) => item.name === "bow") || null;
}

function hasArrows() {
  return bot.inventory
    .items()
    .some((item) => item.name === "arrow" || item.name === "spectral_arrow");
}

async function equipBestToolForBlock(block) {
  if (!block) return;
  try {
    const best = bot.pathfinder.bestHarvestTool(block);
    if (best) await equipIfNeeded(best, "hand");
  } catch (err) {
    // Ignore selection errors.
  }
}

async function shootBowAt(target) {
  const bow = getBestBow();
  if (!bow || !hasArrows()) return;

  await equipIfNeeded(bow, "hand");
  await bot.lookAt(target.position.offset(0, target.height ? target.height * 0.8 : 1.4, 0), true);
  bot.activateItem();
  await delay(850);
  bot.deactivateItem();
}

async function engageTargetWithWeapons(target) {
  if (!target || !target.position) return;

  const distance = bot.entity.position.distanceTo(target.position);
  const canRanged =
    distance >= config.bowMinRange &&
    distance <= config.bowMaxRange &&
    hasArrows() &&
    getBestBow();

  await equipBestArmor();

  if (canRanged) {
    bot.pathfinder.setGoal(
      new goals.GoalNear(target.position.x, target.position.y, target.position.z, config.bowMinRange),
      true
    );
    await shootBowAt(target);
    return;
  }

  const sword = getBestSword();
  if (sword) await equipIfNeeded(sword, "hand");

  bot.pathfinder.setGoal(
    new goals.GoalNear(target.position.x, target.position.y, target.position.z, 1),
    true
  );

  if (distance <= config.attackRange) {
    try {
      bot.attack(target);
    } catch (err) {
      // Ignore transient attack errors.
    }
  }
}

async function moveNear(position, range = 1) {
  await bot.pathfinder.goto(new goals.GoalNear(position.x, position.y, position.z, range));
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
    if (!refBlock || refBlock.name === "air") continue;
    if (refBlock.boundingBox !== "block") continue;
    return { refBlock, faceVector: targetPos.minus(refPos) };
  }

  return null;
}

function getNearestEntityByFilter(filterFn, maxDistance = 32) {
  const candidates = Object.values(bot.entities).filter((entity) => {
    if (!entity || !entity.position || entity === bot.entity) return false;
    if (!filterFn(entity)) return false;
    return bot.entity.position.distanceTo(entity.position) <= maxDistance;
  });

  if (!candidates.length) return null;

  candidates.sort(
    (a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position)
  );

  return candidates[0];
}

function isHostileMob(entity) {
  if (!entity) return false;
  const type = String(entity.type || "").toLowerCase();
  if (!(type === "mob" || type === "hostile" || type === "monster")) return false;

  const name = String(entity.name || "").toLowerCase();
  if (HOSTILE_MOB_NAMES.has(name)) return true;

  const kind = String(entity.kind || "").toLowerCase();
  if (kind.includes("hostile")) return true;

  const display = String(entity.displayName || "").toLowerCase();
  return (
    display.includes("zombie") ||
    display.includes("skeleton") ||
    display.includes("creeper") ||
    display.includes("spider") ||
    display.includes("witch") ||
    display.includes("pillager") ||
    display.includes("enderman") ||
    display.includes("blaze") ||
    display.includes("ghast") ||
    display.includes("warden") ||
    display.includes("wither")
  );
}

function isFarmMob(entity) {
  return entity && entity.type === "mob" && FARM_MOB_NAMES.has(String(entity.name || ""));
}

function getNearestHostile(maxDistance = 48) {
  return getNearestEntityByFilter(isHostileMob, maxDistance);
}

function getNearestFarmAnimal(maxDistance = 48) {
  return getNearestEntityByFilter(isFarmMob, maxDistance);
}

function getNearestPlayerEntity() {
  const entries = Object.values(bot.players)
    .filter((entry) => entry && entry.entity)
    .filter((entry) => entry.username !== bot.username);

  if (!entries.length) return null;

  entries.sort(
    (a, b) =>
      bot.entity.position.distanceTo(a.entity.position) - bot.entity.position.distanceTo(b.entity.position)
  );

  return entries[0].entity;
}

function getPlayerEntityByUsername(playerName) {
  if (!playerName) return null;
  const entry = bot.players[playerName];
  if (!entry || !entry.entity) return null;
  if (entry.username === bot.username) return null;
  return entry.entity;
}

function clearControlStates() {
  for (const state of ["forward", "back", "left", "right", "jump", "sprint", "sneak"]) {
    bot.setControlState(state, false);
  }
}

function randomIntBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function runIdleBaseBehavior() {
  await equipBestArmor();

  const now = Date.now();
  if (now < idleNextWanderAt) return;

  const base = bot.entity.position.floored();
  const dx = randomIntBetween(-config.idleWanderRadius, config.idleWanderRadius);
  const dz = randomIntBetween(-config.idleWanderRadius, config.idleWanderRadius);
  if (dx === 0 && dz === 0) {
    idleNextWanderAt = now + config.idleWanderIntervalMs;
    return;
  }

  bot.pathfinder.setGoal(new goals.GoalNear(base.x + dx, base.y, base.z + dz, 1));
  idleNextWanderAt = now + config.idleWanderIntervalMs;
}

function buildApi() {
  return {
    bot,
    goals,
    Vec3,
    delay,
    config: {
      MINING_ORE_RADIUS: config.miningOreRadius,
      MINING_MAX_DEPTH: config.miningMaxDepth
    },
    ORE_BLOCK_NAMES,
    setMode,
    handleAiChatPrompt,
    getNearestPlayerEntity,
    getPlayerEntityByUsername,
    getNearestHostile,
    getNearestFarmAnimal,
    engageTargetWithWeapons,
    equipBestArmor,
    equipBestToolForBlock,
    equipIfNeeded,
    equipShieldIfPresent,
    moveNear,
    findPlaceReference,
    clearControlStates
  };
}

function registerModes() {
  const api = buildApi();

  const modes = [
    createMiningMode(api),
    createChatMode(api),
    createFollowMode(api),
    createEmptyMode(api),
    createAttackMode(api),
    createDestroyMode(api),
    createSetSpawnMode(api),
    createFishingMode(api),
    createShelterMode(api),
    {
      id: "farm",
      commands: [
        "farm",
        "farm mode",
        "hunt pigs cows sheep",
        "hunt farm animals",
        "food mode"
      ],
      onEnter() {
        bot.chat("Farm-hunt mode active.");
      },
      async onTick() {
        const target = getNearestFarmAnimal(48);
        if (!target) {
          bot.pathfinder.setGoal(null);
          return;
        }

        await equipBestArmor();
        const sword = getBestSword();
        if (sword) await equipIfNeeded(sword, "hand");

        bot.pathfinder.setGoal(
          new goals.GoalNear(target.position.x, target.position.y, target.position.z, 1),
          true
        );

        if (bot.entity.position.distanceTo(target.position) <= config.attackRange) {
          try {
            bot.attack(target);
          } catch (err) {
            // Ignore transient attack errors.
          }
        }
      }
    }
  ];

  modeMap = new Map();
  commandToMode = new Map();

  for (const mode of modes) {
    modeMap.set(mode.id, mode);
    for (const command of mode.commands || []) {
      commandToMode.set(command.toLowerCase(), mode.id);
    }
  }
}

function setMode(nextModeId, ctx = {}) {
  if (activeMode && typeof activeMode.onExit === "function") {
    activeMode.onExit(ctx);
  }

  activeModeId = nextModeId;
  activeMode = modeMap.get(nextModeId) || null;

  clearControlStates();
  if (!activeMode) {
    bot.chat(`Unknown mode: ${nextModeId}`);
    return;
  }

  if (typeof activeMode.onEnter === "function") {
    activeMode.onEnter(ctx);
  }

  if (nextModeId === "idle") {
    bot.chat("Mode set to idle.");
  }
}

function startBehaviorLoop() {
  if (behaviorTimer) return;

  behaviorTimer = setInterval(async () => {
    if (behaviorBusy || !bot || !bot.entity) return;

    behaviorBusy = true;
    try {
      if (activeModeId === "idle") {
        await runIdleBaseBehavior();
      } else if (activeMode && typeof activeMode.onTick === "function") {
        await activeMode.onTick();
      }
    } catch (err) {
      console.error("Behavior tick failed:", err.message || err);
    } finally {
      behaviorBusy = false;
    }
  }, config.attackTickMs);
}

function stopBehaviorLoop() {
  if (!behaviorTimer) return;
  clearInterval(behaviorTimer);
  behaviorTimer = null;
}

function scheduleReconnect() {
  if (!config.autoReconnect) return;
  if (manualQuit || reconnectTimer) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    console.log(`Reconnecting to ${config.host}:${config.port}...`);
    createAndConnectBot();
  }, reconnectDelayMs);
}

function isDuplicateLoginKick(reason) {
  try {
    const translate = reason?.value?.translate?.value;
    return translate === "multiplayer.disconnect.duplicate_login";
  } catch (err) {
    return false;
  }
}

function registerBotHandlers() {
  bot.once("spawn", () => {
    reconnectDelayMs = config.reconnectMs;

    const mcData = require("minecraft-data")(bot.version);
    const movements = new Movements(bot, mcData);
    movements.canOpenDoors = true;
    bot.pathfinder.setMovements(movements);

    console.log(
      `Connected as ${bot.username} to ${config.host}:${config.port} (version: ${bot.version})`
    );

    if (config.autoSurvival) {
      setTimeout(() => {
        bot.chat(`/gamemode survival ${bot.username}`);
      }, 700);
    }

    bot.chat(
      "Online. Modes: mining | fishing | chat | follow me | empty | attack | destroy | hunt pigs cows sheep | shelter | set spawn | mode off."
    );

    startBehaviorLoop();
  });

  bot.on("chat", async (player, message) => {
    if (player === bot.username) return;

    const normalized = String(message || "").trim();
    const lower = normalized.toLowerCase();

    if (lower === "quit") {
      manualQuit = true;
      bot.chat("Goodbye!");
      setTimeout(() => bot.quit("Requested by player"), 300);
      return;
    }

    if (lower === "mode off" || lower === "idle") {
      setMode("idle", { player });
      bot.pathfinder.setGoal(null);
      return;
    }

    const modeId = commandToMode.get(lower);
    if (modeId) {
      setMode(modeId, { player });
      return;
    }

    if (activeMode && typeof activeMode.onChat === "function") {
      const consumed = await activeMode.onChat({ player, message: normalized });
      if (consumed) return;
    }

    if (lower.startsWith("gpt ")) {
      await handleAiChatPrompt(normalized.slice(4), player);
      return;
    }

    const mentionPrompt = getMentionPrompt(normalized, bot.username);
    if (mentionPrompt !== null) {
      await handleAiChatPrompt(mentionPrompt, player);
    }
  });

  bot.on("kicked", (reason) => {
    console.log("Kicked reason:", reason);

    if (isDuplicateLoginKick(reason)) {
      manualQuit = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      console.log("Duplicate login detected. Auto-reconnect disabled.");
      return;
    }
  });

  bot.on("error", (err) => {
    console.error("Bot error:", err.message || err);
  });

  bot.on("end", (reason) => {
    console.log("Disconnected from server.", reason || "");
    stopBehaviorLoop();
    scheduleReconnect();
  });
}

function createAndConnectBot() {
  const options = {
    host: config.host,
    port: config.port,
    username: config.username,
    version: config.version
  };

  if (config.authMode === "microsoft") {
    options.auth = "microsoft";
    options.profilesFolder = config.profilesFolder;
  }

  bot = mineflayer.createBot(options);
  bot.loadPlugin(pathfinder);

  registerModes();
  activeModeId = "idle";
  activeMode = null;

  registerBotHandlers();
}

process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

createAndConnectBot();
