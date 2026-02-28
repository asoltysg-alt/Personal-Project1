module.exports = function createShelterMode(api) {
  const BOX_SIZE = 5;
  const WALL_HEIGHT = 3;
  const SEARCH_RADIUS = 48;
  const DOOR_HEIGHT = 2;

  const WOOD_FAMILIES = {
    oak: ["oak_log", "oak_wood", "stripped_oak_log", "stripped_oak_wood"],
    spruce: ["spruce_log", "spruce_wood", "stripped_spruce_log", "stripped_spruce_wood"],
    birch: ["birch_log", "birch_wood", "stripped_birch_log", "stripped_birch_wood"],
    jungle: ["jungle_log", "jungle_wood", "stripped_jungle_log", "stripped_jungle_wood"],
    acacia: ["acacia_log", "acacia_wood", "stripped_acacia_log", "stripped_acacia_wood"],
    dark_oak: ["dark_oak_log", "dark_oak_wood", "stripped_dark_oak_log", "stripped_dark_oak_wood"],
    mangrove: ["mangrove_log", "mangrove_wood", "stripped_mangrove_log", "stripped_mangrove_wood"],
    cherry: ["cherry_log", "cherry_wood", "stripped_cherry_log", "stripped_cherry_wood"],
    pale_oak: ["pale_oak_log", "pale_oak_wood", "stripped_pale_oak_log", "stripped_pale_oak_wood"],
    crimson: ["crimson_stem", "crimson_hyphae", "stripped_crimson_stem", "stripped_crimson_hyphae"],
    warped: ["warped_stem", "warped_hyphae", "stripped_warped_stem", "stripped_warped_hyphae"]
  };

  const WOOD_BLOCK_NAMES = new Set(Object.values(WOOD_FAMILIES).flat());

  let running = false;
  let enabled = false;
  let retryTimer = null;
  let lastRequester = "player";

  function inventoryCountByName(name) {
    return api.bot.inventory
      .items()
      .filter((item) => item.name === name)
      .reduce((total, item) => total + item.count, 0);
  }

  function totalPlanks() {
    return api.bot.inventory
      .items()
      .filter((item) => item.name.endsWith("_planks"))
      .reduce((total, item) => total + item.count, 0);
  }

  function getNearbyWoodPositions() {
    return api.bot.findBlocks({
      maxDistance: SEARCH_RADIUS,
      count: 256,
      matching: (block) => WOOD_BLOCK_NAMES.has(block.name)
    });
  }

  async function mineNearbyWood(minTarget = 8) {
    let mined = 0;
    while (mined < minTarget) {
      const positions = getNearbyWoodPositions();
      if (!positions.length) break;

      positions.sort((a, b) => api.bot.entity.position.distanceTo(a) - api.bot.entity.position.distanceTo(b));
      const targetPos = positions[0];
      const targetBlock = api.bot.blockAt(targetPos);
      if (!targetBlock || !api.bot.canDigBlock(targetBlock)) break;

      await api.moveNear(targetPos, 2);
      await api.equipBestToolForBlock(targetBlock);
      await api.bot.dig(targetBlock, true);
      mined += 1;
      await api.delay(100);
    }
    return mined;
  }

  async function craftPlanks() {
    const mcData = require("minecraft-data")(api.bot.version);

    for (const [family, logNames] of Object.entries(WOOD_FAMILIES)) {
      const plankDef = mcData.itemsByName[`${family}_planks`];
      if (!plankDef) continue;

      const logs = logNames.reduce((sum, n) => sum + inventoryCountByName(n), 0);
      if (!logs) continue;

      const recipes = api.bot.recipesFor(plankDef.id, null, 1, null);
      if (!recipes.length) continue;

      await api.bot.craft(recipes[0], logs, null);
      await api.delay(80);
    }
  }

  async function ensureCraftingTable() {
    const mcData = require("minecraft-data")(api.bot.version);
    const tableDef = mcData.itemsByName.crafting_table;
    if (!tableDef) return;

    if (inventoryCountByName("crafting_table") > 0) return;

    const recipes = api.bot.recipesFor(tableDef.id, null, 1, null);
    if (recipes.length) {
      await api.bot.craft(recipes[0], 1, null);
      await api.delay(80);
    }
  }

  async function ensureDoor() {
    const mcData = require("minecraft-data")(api.bot.version);

    if (api.bot.inventory.items().some((item) => item.name.endsWith("_door"))) return;

    const family = Object.keys(WOOD_FAMILIES).find((f) => inventoryCountByName(`${f}_planks`) >= 6);
    if (!family) return;

    const doorDef = mcData.itemsByName[`${family}_door`];
    if (!doorDef) return;

    let craftingTable = null;
    const heldTable = api.bot.inventory.items().find((item) => item.name === "crafting_table");
    if (heldTable) {
      const placePos = api.bot.entity.position.floored().offset(1, -1, 0);
      const ref = api.findPlaceReference(placePos.offset(0, 1, 0));
      if (ref) {
        await api.equipIfNeeded(heldTable, "hand");
        await api.moveNear(placePos, 2);
        await api.bot.placeBlock(ref.refBlock, ref.faceVector);
        craftingTable = api.bot.blockAt(placePos.offset(0, 1, 0));
      }
    }

    const recipes = api.bot.recipesFor(doorDef.id, null, 1, craftingTable);
    if (recipes.length) {
      await api.bot.craft(recipes[0], 1, craftingTable);
      await api.delay(80);
    }
  }

  function getWallTargets(origin) {
    const minX = origin.x;
    const maxX = origin.x + BOX_SIZE - 1;
    const minZ = origin.z;
    const maxZ = origin.z + BOX_SIZE - 1;
    const frontZ = minZ;
    const doorX = Math.floor((minX + maxX) / 2);

    const targets = [];
    for (let y = 1; y <= WALL_HEIGHT; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) {
          const edge = x === minX || x === maxX || z === minZ || z === maxZ;
          if (!edge) continue;

          const doorway = z === frontZ && x === doorX && y <= DOOR_HEIGHT;
          if (doorway) continue;

          targets.push(new api.Vec3(x, origin.y + y, z));
        }
      }
    }

    return { targets, doorX, frontZ };
  }

  function getRoofTargets(origin) {
    const minX = origin.x;
    const maxX = origin.x + BOX_SIZE - 1;
    const minZ = origin.z;
    const maxZ = origin.z + BOX_SIZE - 1;
    const roofY = origin.y + WALL_HEIGHT + 1;

    const targets = [];
    for (let x = minX; x <= maxX; x += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        targets.push(new api.Vec3(x, roofY, z));
      }
    }
    return targets;
  }

  async function clearBuildArea(origin) {
    const minX = origin.x;
    const maxX = origin.x + BOX_SIZE - 1;
    const minZ = origin.z;
    const maxZ = origin.z + BOX_SIZE - 1;
    const maxY = origin.y + WALL_HEIGHT + 1;

    for (let y = origin.y + 1; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) {
          const pos = new api.Vec3(x, y, z);
          const block = api.bot.blockAt(pos);
          if (!block || block.name === "air") continue;
          if (!api.bot.canDigBlock(block)) continue;

          try {
            await api.moveNear(pos, 2);
            await api.equipBestToolForBlock(block);
            await api.bot.dig(block, true);
            await api.delay(60);
          } catch (err) {
            // Ignore isolated dig failures and continue clearing.
          }
        }
      }
    }
  }

  async function prepareCobblestoneFloor(origin) {
    const minX = origin.x;
    const maxX = origin.x + BOX_SIZE - 1;
    const minZ = origin.z;
    const maxZ = origin.z + BOX_SIZE - 1;

    for (let x = minX; x <= maxX; x += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        const floorPos = new api.Vec3(x, origin.y, z);
        const current = api.bot.blockAt(floorPos);

        if (current && current.name === "cobblestone") continue;

        if (current && current.name !== "air") {
          if (!api.bot.canDigBlock(current)) {
            throw new Error(`Cannot clear floor block ${current.name} at ${floorPos.toString()}`);
          }
          await api.moveNear(floorPos, 2);
          await api.equipBestToolForBlock(current);
          await api.bot.dig(current, true);
          await api.delay(60);
        }

        const cobble = api.bot.inventory.items().find((item) => item.name === "cobblestone");
        if (!cobble) throw new Error("Need cobblestone to prepare 5x5 floor.");

        const existingAfterDig = api.bot.blockAt(floorPos);
        if (existingAfterDig && existingAfterDig.name !== "air") continue;

        const ref = api.findPlaceReference(floorPos);
        if (!ref) throw new Error(`No placement reference for floor at ${floorPos.toString()}`);

        await api.equipIfNeeded(cobble, "hand");
        await api.moveNear(floorPos, 2);
        await api.bot.placeBlock(ref.refBlock, ref.faceVector);
        await api.delay(60);
      }
    }
  }

  function findRoofBlockItem() {
    const preferred = [
      "_planks",
      "_stone",
      "cobblestone",
      "dirt",
      "grass_block",
      "netherrack"
    ];

    for (const pattern of preferred) {
      const item = api.bot
        .inventory
        .items()
        .find((entry) => entry.name === pattern || entry.name.endsWith(pattern));
      if (item) return item;
    }

    return api.bot.inventory.items().find((entry) => {
      if (entry.name.endsWith("_log")) return true;
      return entry.name.endsWith("_block");
    });
  }

  async function placeWallDoorAndRoof() {
    const planks = api.bot.inventory.items().filter((item) => item.name.endsWith("_planks"));
    if (!planks.length) throw new Error("No planks to build shelter.");

    const start = api.bot.entity.position.floored().offset(2, 0, 2);
    const baseY = api.bot.entity.position.floored().y - 1;
    const origin = new api.Vec3(start.x, baseY, start.z);
    const { targets, doorX, frontZ } = getWallTargets(origin);
    const roofTargets = getRoofTargets(origin);

    await clearBuildArea(origin);
    await prepareCobblestoneFloor(origin);

    for (const targetPos of targets) {
      const existing = api.bot.blockAt(targetPos);
      if (existing && existing.name !== "air") continue;

      const plankItem = api.bot.inventory.items().find((item) => item.name.endsWith("_planks"));
      if (!plankItem) throw new Error("Out of planks while building.");

      const ref = api.findPlaceReference(targetPos);
      if (!ref) continue;

      await api.equipIfNeeded(plankItem, "hand");
      await api.moveNear(targetPos, 3);
      await api.bot.placeBlock(ref.refBlock, ref.faceVector);
      await api.delay(60);
    }

    const doorItem = api.bot.inventory.items().find((item) => item.name.endsWith("_door"));
    if (!doorItem) return;

    const doorBottom = new api.Vec3(doorX, origin.y + 1, frontZ);
    const floor = api.bot.blockAt(doorBottom.offset(0, -1, 0));
    if (floor && api.bot.blockAt(doorBottom)?.name === "air") {
      await api.equipIfNeeded(doorItem, "hand");
      await api.moveNear(doorBottom, 2);
      await api.bot.placeBlock(floor, new api.Vec3(0, 1, 0));
    }

    for (const roofPos of roofTargets) {
      const existing = api.bot.blockAt(roofPos);
      if (existing && existing.name !== "air") continue;

      const roofItem = findRoofBlockItem();
      if (!roofItem) throw new Error("No block available for roof.");

      const ref = api.findPlaceReference(roofPos);
      if (!ref) continue;

      await api.equipIfNeeded(roofItem, "hand");
      await api.moveNear(roofPos, 3);
      await api.bot.placeBlock(ref.refBlock, ref.faceVector);
      await api.delay(60);
    }
  }

  async function runShelterWorkflow(player) {
    if (running || !enabled) return;
    running = true;
    const requester = player || lastRequester;
    let succeeded = false;

    try {
      api.bot.chat(`Shelter mode running for ${requester}.`);
      await mineNearbyWood(10);
      await craftPlanks();
      await ensureCraftingTable();
      await ensureDoor();

      if (totalPlanks() < 48) {
        await mineNearbyWood(10);
        await craftPlanks();
      }

      await placeWallDoorAndRoof();
      api.bot.chat("Shelter complete.");
      succeeded = true;
    } catch (err) {
      api.bot.chat(`Shelter failed: ${err.message || err}`);
    } finally {
      running = false;
      if (!enabled) return;

      if (succeeded) {
        api.setMode("idle");
        return;
      }

      if (!retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          runShelterWorkflow(lastRequester);
        }, 2000);
      }
    }
  }

  return {
    id: "shelter",
    commands: ["shelter", "build shelter", "build box", "build house", "woodbox"],
    onEnter({ player }) {
      enabled = true;
      lastRequester = player || lastRequester;
      runShelterWorkflow(lastRequester);
    },
    onExit() {
      enabled = false;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    },
    async onTick() {
      if (!running) {
        api.bot.pathfinder.setGoal(null);
      }
    }
  };
};
