module.exports = function createFishingMode(api) {
  const SEARCH_RADIUS = 40;
  const SEARCH_COUNT = 256;
  const RETRY_MS = 5000;
  const SKY_CHECK_HEIGHT = 40;

  let center = null;
  let fishingInProgress = false;
  let nextSearchAt = 0;

  function isWater(block) {
    if (!block) return false;
    const name = String(block.name || "");
    return name === "water" || name === "flowing_water";
  }

  function isAirLike(block) {
    if (!block) return true;
    const name = String(block.name || "");
    return name === "air" || name === "cave_air" || name === "void_air";
  }

  function isColumnOpenToSky(basePos) {
    for (let y = basePos.y + 1; y <= basePos.y + SKY_CHECK_HEIGHT; y += 1) {
      const block = api.bot.blockAt(new api.Vec3(basePos.x, y, basePos.z));
      if (!block) break;
      if (!isAirLike(block)) return false;
    }
    return true;
  }

  function isValidWaterCenter(candidate) {
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        const pos = candidate.offset(dx, 0, dz);
        const water = api.bot.blockAt(pos);
        if (!isWater(water)) return false;

        const above = api.bot.blockAt(pos.offset(0, 1, 0));
        if (!isAirLike(above)) return false;

        if (!isColumnOpenToSky(pos)) return false;
      }
    }

    return true;
  }

  function findFishingCenter() {
    const waters = api.bot.findBlocks({
      maxDistance: SEARCH_RADIUS,
      count: SEARCH_COUNT,
      matching: (block) => isWater(block)
    });

    if (!waters.length) return null;
    waters.sort((a, b) => api.bot.entity.position.distanceTo(a) - api.bot.entity.position.distanceTo(b));

    for (const pos of waters) {
      if (isValidWaterCenter(pos)) return pos;
    }

    return null;
  }

  async function fishAtCenter() {
    const rod = api.bot.inventory.items().find((item) => item.name === "fishing_rod");
    if (!rod) {
      api.bot.chat("Fishing mode requires a fishing rod.");
      api.setMode("idle");
      return;
    }

    if (!center || !isValidWaterCenter(center)) {
      center = findFishingCenter();
      if (!center) {
        nextSearchAt = Date.now() + RETRY_MS;
        return;
      }
    }

    await api.moveNear(center, 4);
    await api.equipIfNeeded(rod, "hand");
    await api.bot.lookAt(center.offset(0.5, 0.1, 0.5), true);

    fishingInProgress = true;
    try {
      await api.bot.fish();
    } finally {
      fishingInProgress = false;
    }
  }

  return {
    id: "fishing",
    commands: ["fishing", "fishing mode", "fish"],
    onEnter() {
      center = null;
      fishingInProgress = false;
      nextSearchAt = 0;
      api.bot.chat("Fishing mode active.");
    },
    onExit() {
      center = null;
      fishingInProgress = false;
    },
    async onTick() {
      if (fishingInProgress) return;
      if (Date.now() < nextSearchAt) return;

      await api.equipBestArmor();
      await fishAtCenter();
    }
  };
};
