import { createBot } from './bot.js';
import { loadConfig } from './config.js';
import { EqubStore } from './store.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const store = new EqubStore(config.dataFile);
  const bot = createBot(store, config);

  const shutdown = () => {
    console.log('Shutting down Equb bot...');
    bot.stop();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  console.log(`Starting Equb Bot (Cycle #${store.getState().cycleNumber}, Round ${store.getState().currentRound})...`);
  await bot.start({
    onStart: (botInfo) => {
      console.log(`Equb Bot @${botInfo.username} is running!`);
    },
  });
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
