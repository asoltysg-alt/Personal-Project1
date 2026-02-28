module.exports = function createChatMode(api) {
  let targetName = null;

  return {
    id: "chat",
    commands: ["chat", "chat mode"],
    onEnter({ player }) {
      targetName = player;
      api.bot.chat(`Chat mode active (${targetName}).`);
    },
    onExit() {
      targetName = null;
    },
    async onTick() {
      const target = api.getPlayerEntityByUsername(targetName) || api.getNearestPlayerEntity();
      if (!target) return;

      try {
        await api.bot.lookAt(target.position.offset(0, 1.5, 0), true);
      } catch (err) {
        // Ignore occasional look errors.
      }
    },
    async onChat({ player, message }) {
      if (!targetName || player !== targetName) return false;
      if (message.startsWith("gpt ")) return false;

      await api.handleAiChatPrompt(message, player);
      return true;
    }
  };
};
