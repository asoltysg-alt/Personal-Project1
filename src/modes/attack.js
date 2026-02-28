module.exports = function createAttackMode(api) {
  let shieldRaised = false;

  function isCreeper(entity) {
    return entity && String(entity.name || "").toLowerCase() === "creeper";
  }

  function looksHostileByName(entity) {
    if (!entity || !entity.position) return false;
    const name = String(entity.name || "").toLowerCase();
    const display = String(entity.displayName || "").toLowerCase();
    return (
      name.includes("zombie") ||
      name.includes("skeleton") ||
      name.includes("creeper") ||
      name.includes("spider") ||
      name.includes("witch") ||
      display.includes("zombie") ||
      display.includes("skeleton") ||
      display.includes("creeper") ||
      display.includes("spider") ||
      display.includes("witch")
    );
  }

  function fallbackNearestHostile(radius = 64) {
    const entities = Object.values(api.bot.entities).filter(looksHostileByName);
    if (!entities.length) return null;
    entities.sort(
      (a, b) =>
        api.bot.entity.position.distanceTo(a.position) - api.bot.entity.position.distanceTo(b.position)
    );
    const nearest = entities[0];
    if (api.bot.entity.position.distanceTo(nearest.position) > radius) return null;
    return nearest;
  }

  return {
    id: "attack",
    commands: ["attack", "attack mode", "hunt hostile mobs", "kill hostile mobs", "combat mode"],
    onEnter() {
      api.bot.chat("Attack mode active.");
    },
    onExit() {
      if (shieldRaised) {
        try {
          api.bot.deactivateItem();
        } catch (err) {
          // Ignore.
        }
      }
      shieldRaised = false;
    },
    async onTick() {
      const target = api.getNearestHostile(64) || fallbackNearestHostile(64);
      if (!target) {
        api.bot.pathfinder.setGoal(null);
        if (shieldRaised) {
          try {
            api.bot.deactivateItem();
          } catch (err) {
            // Ignore.
          }
          shieldRaised = false;
        }
        return;
      }

      await api.equipBestArmor();
      const dist = api.bot.entity.position.distanceTo(target.position);
      const hasShield = await api.equipShieldIfPresent();

      if (hasShield && isCreeper(target) && dist <= 5) {
        try {
          api.bot.activateItem(true);
          shieldRaised = true;
        } catch (err) {
          // Ignore.
        }
      } else if (shieldRaised) {
        try {
          api.bot.deactivateItem();
        } catch (err) {
          // Ignore.
        }
        shieldRaised = false;
      }

      await api.engageTargetWithWeapons(target);
    }
  };
};
