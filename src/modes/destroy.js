module.exports = function createDestroyMode(api) {
  const FLAMMABLE_NAMES = new Set([
    "oak_planks",
    "spruce_planks",
    "birch_planks",
    "jungle_planks",
    "acacia_planks",
    "dark_oak_planks",
    "mangrove_planks",
    "cherry_planks",
    "bamboo_planks",
    "crimson_planks",
    "warped_planks",
    "oak_log",
    "spruce_log",
    "birch_log",
    "jungle_log",
    "acacia_log",
    "dark_oak_log",
    "mangrove_log",
    "cherry_log",
    "stripped_oak_log",
    "stripped_spruce_log",
    "stripped_birch_log",
    "stripped_jungle_log",
    "stripped_acacia_log",
    "stripped_dark_oak_log",
    "stripped_mangrove_log",
    "stripped_cherry_log",
    "oak_leaves",
    "spruce_leaves",
    "birch_leaves",
    "jungle_leaves",
    "acacia_leaves",
    "dark_oak_leaves",
    "mangrove_leaves",
    "cherry_leaves",
    "wool"
  ]);

  let lastFireAt = 0;
  let lastTntAt = 0;
  let blastCenter = null;

  function hasItem(name) {
    return api.bot.inventory.items().some((item) => item.name === name);
  }

  function getNearestLivingNonPlayer(maxDistance = 48) {
    const candidates = Object.values(api.bot.entities).filter((entity) => {
      if (!entity || !entity.position || entity === api.bot.entity) return false;
      const type = String(entity.type || "").toLowerCase();
      if (type === "player") return false;
      if (!(type === "mob" || type === "animal" || type === "hostile" || type === "monster")) {
        return false;
      }
      const dist = api.bot.entity.position.distanceTo(entity.position);
      return dist <= maxDistance;
    });

    if (!candidates.length) return null;
    candidates.sort(
      (a, b) =>
        api.bot.entity.position.distanceTo(a.position) - api.bot.entity.position.distanceTo(b.position)
    );
    return candidates[0];
  }

  function getForwardCardinalDirection() {
    const x = -Math.sin(api.bot.entity.yaw);
    const z = Math.cos(api.bot.entity.yaw);
    if (Math.abs(x) > Math.abs(z)) return new api.Vec3(x >= 0 ? 1 : -1, 0, 0);
    return new api.Vec3(0, 0, z >= 0 ? 1 : -1);
  }

  async function breakPathBlocks() {
    const dir = getForwardCardinalDirection();
    const base = api.bot.entity.position.floored();
    const front = base.plus(dir);
    const head = front.offset(0, 1, 0);

    for (const pos of [head, front]) {
      const block = api.bot.blockAt(pos);
      if (!block || block.name === "air") continue;
      if (!api.bot.canDigBlock(block)) continue;

      try {
        await api.equipBestToolForBlock(block);
        await api.bot.dig(block, true);
        await api.delay(80);
      } catch (err) {
        // Ignore transient dig failures.
      }
    }
  }

  function findNearbyFlammableBlock() {
    const positions = api.bot.findBlocks({
      maxDistance: 8,
      count: 32,
      matching: (block) => {
        if (!block) return false;
        if (FLAMMABLE_NAMES.has(block.name)) return true;
        return block.name.endsWith("_leaves") || block.name.endsWith("_log") || block.name.endsWith("_planks");
      }
    });

    if (!positions.length) return null;
    positions.sort((a, b) => api.bot.entity.position.distanceTo(a) - api.bot.entity.position.distanceTo(b));
    return api.bot.blockAt(positions[0]);
  }

  async function igniteFlammableBlock() {
    const now = Date.now();
    if (now - lastFireAt < 2500) return;
    if (!hasItem("flint_and_steel")) return;

    const block = findNearbyFlammableBlock();
    if (!block) return;

    try {
      const flint = api.bot.inventory.items().find((item) => item.name === "flint_and_steel");
      await api.equipIfNeeded(flint, "hand");
      await api.moveNear(block.position, 3);
      await api.bot.lookAt(block.position.offset(0.5, 1, 0.5), true);
      await api.bot.activateBlock(block);
      lastFireAt = now;
    } catch (err) {
      // Ignore ignition failures.
    }
  }

  async function placeAndIgniteTntNear(targetPos) {
    const now = Date.now();
    if (now - lastTntAt < 10000) return;
    if (!hasItem("flint_and_steel") || !hasItem("tnt")) return;

    const tntItem = api.bot.inventory.items().find((item) => item.name === "tnt");
    const flintItem = api.bot.inventory.items().find((item) => item.name === "flint_and_steel");
    if (!tntItem || !flintItem) return;

    const center = targetPos ? targetPos.floored() : api.bot.entity.position.floored().offset(2, 0, 0);
    const offsets = [
      new api.Vec3(0, 0, 0),
      new api.Vec3(1, 0, 0),
      new api.Vec3(-1, 0, 0),
      new api.Vec3(0, 0, 1)
    ];

    let placedAny = false;

    for (const offset of offsets) {
      const placePos = center.plus(offset);
      const existing = api.bot.blockAt(placePos);
      if (existing && existing.name !== "air") continue;

      const ref = api.findPlaceReference(placePos);
      if (!ref) continue;

      try {
        await api.equipIfNeeded(tntItem, "hand");
        await api.moveNear(placePos, 3);
        await api.bot.placeBlock(ref.refBlock, ref.faceVector);
        placedAny = true;
        await api.delay(120);
      } catch (err) {
        // Ignore placement failures.
      }
    }

    if (!placedAny) return;

    const tntBlock = api.bot.findBlock({
      maxDistance: 8,
      matching: (b) => b && b.name === "tnt"
    });

    if (!tntBlock) return;

    try {
      await api.equipIfNeeded(flintItem, "hand");
      await api.moveNear(tntBlock.position, 3);
      await api.bot.lookAt(tntBlock.position.offset(0.5, 0.5, 0.5), true);
      await api.bot.activateBlock(tntBlock);
      blastCenter = tntBlock.position.clone();
      lastTntAt = now;
    } catch (err) {
      // Ignore ignition failures.
    }
  }

  function runAwayFromBlast() {
    if (!blastCenter) return;

    const me = api.bot.entity.position.floored();
    const away = me.minus(blastCenter);
    const len = Math.max(1, Math.sqrt(away.x * away.x + away.z * away.z));
    const nx = Math.round((away.x / len) * 10);
    const nz = Math.round((away.z / len) * 10);
    const goalPos = me.offset(nx || 6, 0, nz || 6);

    api.bot.pathfinder.setGoal(new api.goals.GoalNear(goalPos.x, goalPos.y, goalPos.z, 1));
  }

  return {
    id: "destroy",
    commands: ["destroy", "destroy mode", "chaos mode"],
    onEnter() {
      api.bot.chat("Destroy mode active.");
    },
    onExit() {
      blastCenter = null;
    },
    async onTick() {
      await api.equipBestArmor();
      await breakPathBlocks();

      const target = getNearestLivingNonPlayer(64);
      if (target) {
        await api.engageTargetWithWeapons(target);
      }

      await igniteFlammableBlock();
      await placeAndIgniteTntNear(target ? target.position : null);
      runAwayFromBlast();
    }
  };
};
