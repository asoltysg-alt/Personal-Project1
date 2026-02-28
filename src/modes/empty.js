module.exports = function createEmptyMode(api) {
  let dropping = false;

  return {
    id: "empty",
    commands: ["empty", "empty mode", "drop inventory"],
    async onEnter() {
      if (dropping) return;
      dropping = true;
      api.bot.chat("Empty mode active. Dropping inventory.");

      try {
        for (const item of api.bot.inventory.items()) {
          try {
            await api.bot.tossStack(item);
            await api.delay(50);
          } catch (err) {
            // Continue dropping other stacks.
          }
        }
        api.bot.chat("Inventory dropped.");
      } finally {
        dropping = false;
        api.setMode("idle");
      }
    },
    async onTick() {}
  };
};
