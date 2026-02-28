module.exports = function createFollowMode(api) {
  let targetName = null;

  return {
    id: "follow",
    commands: ["follow", "follow me", "follow mode"],
    onEnter({ player }) {
      targetName = player;
      api.bot.chat(`Follow mode active (${targetName}).`);
    },
    onExit() {
      targetName = null;
    },
    async onTick() {
      const target = api.getPlayerEntityByUsername(targetName) || api.getNearestPlayerEntity();
      if (!target) {
        api.bot.pathfinder.setGoal(null);
        return;
      }

      await api.equipBestArmor();
      api.bot.pathfinder.setGoal(
        new api.goals.GoalNear(target.position.x, target.position.y, target.position.z, 2),
        true
      );
    }
  };
};
