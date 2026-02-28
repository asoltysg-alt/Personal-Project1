module.exports = function createMiningMode(api) {
  let state = null;

  function getForwardCardinalDirection() {
    const x = -Math.sin(api.bot.entity.yaw);
    const z = Math.cos(api.bot.entity.yaw);
    if (Math.abs(x) > Math.abs(z)) return new api.Vec3(x >= 0 ? 1 : -1, 0, 0);
    return new api.Vec3(0, 0, z >= 0 ? 1 : -1);
  }

  function isDangerous(blockName) {
    return blockName === "lava" || blockName === "flowing_lava" || blockName === "fire";
  }

  function getCurrentLightLevel() {
    const feet = api.bot.entity.position.floored();
    const block = api.bot.blockAt(feet);
    if (!block) return 15;
    const blockLight = Number.isFinite(block.light) ? block.light : 15;
    const skyLight = Number.isFinite(block.skyLight) ? block.skyLight : 15;
    return Math.max(blockLight, skyLight);
  }

  async function maybePlaceTorchOnFloor() {
    const torch =
      api.bot.inventory.items().find((item) => item.name === "torch") ||
      api.bot.inventory.items().find((item) => item.name === "soul_torch");
    if (!torch) return;

    const feet = api.bot.entity.position.floored();
    const floorPos = feet.offset(0, -1, 0);
    const floor = api.bot.blockAt(floorPos);
    const current = api.bot.blockAt(feet);
    if (!floor || floor.name === "air") return;
    if (!current || current.name !== "air") return;

    await api.equipIfNeeded(torch, "hand");
    await api.bot.placeBlock(floor, new api.Vec3(0, 1, 0));
    await api.delay(80);
  }

  async function digIfNeeded(position) {
    const block = api.bot.blockAt(position);
    if (!block || block.name === "air") return true;
    if (isDangerous(block.name)) return false;
    if (!api.bot.canDigBlock(block)) return false;

    await api.equipBestToolForBlock(block);
    await api.bot.dig(block, true);
    await api.delay(80);
    return true;
  }

  async function mineOreNearby() {
    const ores = api.bot.findBlocks({
      maxDistance: api.config.MINING_ORE_RADIUS,
      count: 64,
      matching: (block) => api.ORE_BLOCK_NAMES.has(block.name)
    });

    if (!ores.length) return false;
    ores.sort((a, b) => api.bot.entity.position.distanceTo(a) - api.bot.entity.position.distanceTo(b));

    const targetPos = ores[0];
    const block = api.bot.blockAt(targetPos);
    if (!block || block.name === "air" || !api.bot.canDigBlock(block)) return false;

    await api.moveNear(targetPos, 2);
    await api.equipBestToolForBlock(block);
    await api.bot.dig(block, true);
    await api.delay(120);
    return true;
  }

  return {
    id: "mining",
    commands: ["mining", "mining mode", "mine mode"],
    onEnter() {
      state = {
        direction: getForwardCardinalDirection()
      };
      api.bot.chat("Mining mode active.");
    },
    onExit() {
      state = null;
    },
    async onTick() {
      if (!state) {
        state = { direction: getForwardCardinalDirection() };
      }

      const currentY = api.bot.entity.position.floored().y;
      if (currentY <= api.config.MINING_MAX_DEPTH) {
        api.bot.chat(`Reached depth limit at Y=${currentY}.`);
        api.setMode("idle");
        return;
      }

      await api.equipBestArmor();

      if (await mineOreNearby()) {
        if (getCurrentLightLevel() === 0) {
          try {
            await maybePlaceTorchOnFloor();
          } catch (err) {
            // Ignore torch placement failures.
          }
        }
        return;
      }

      const here = api.bot.entity.position.floored();
      const forward = here.plus(state.direction);
      const head = forward.offset(0, 1, 0);
      const down = forward.offset(0, -1, 0);

      const blocks = [api.bot.blockAt(forward), api.bot.blockAt(head), api.bot.blockAt(down)];
      if (blocks.some((b) => b && isDangerous(b.name))) {
        api.bot.chat("Dangerous block in mining path. Switching to idle.");
        api.setMode("idle");
        return;
      }

      const okHead = await digIfNeeded(head);
      const okForward = await digIfNeeded(forward);
      const okDown = await digIfNeeded(down);
      if (!okHead || !okForward || !okDown) return;

      await api.bot.pathfinder.goto(new api.goals.GoalNear(down.x, down.y + 1, down.z, 1));

      if (getCurrentLightLevel() === 0) {
        try {
          await maybePlaceTorchOnFloor();
        } catch (err) {
          // Ignore torch placement failures.
        }
      }
    }
  };
};
