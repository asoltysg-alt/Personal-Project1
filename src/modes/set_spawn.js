module.exports = function createSetSpawnMode(api) {
  const SEARCH_RADIUS = 16;
  let tried = false;

  function findNearbyBedBlock() {
    const bedPos = api.bot.findBlock({
      maxDistance: SEARCH_RADIUS,
      matching: (block) => block && String(block.name || "").endsWith("_bed")
    });
    return bedPos || null;
  }

  return {
    id: "set_spawn",
    commands: ["set spawn", "set spawn mode", "spawn mode"],
    onEnter() {
      tried = false;
      api.bot.chat("Set-spawn mode active.");
    },
    async onTick() {
      if (tried) {
        api.setMode("idle");
        return;
      }
      tried = true;

      const bed = findNearbyBedBlock();
      if (!bed) {
        api.bot.chat("No nearby bed found.");
        api.setMode("idle");
        return;
      }

      try {
        await api.moveNear(bed.position, 2);
        await api.bot.lookAt(bed.position.offset(0.5, 0.6, 0.5), true);
        await api.bot.activateBlock(bed);
        await api.delay(150);
        api.bot.chat("Bed used. Spawn should be set.");
      } catch (err) {
        api.bot.chat(`Failed to use bed: ${err.message || err}`);
      }

      api.setMode("idle");
    }
  };
};
