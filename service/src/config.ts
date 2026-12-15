import 'dotenv/config';
import { resolve } from 'node:path';

export interface BotConfig {
  botToken: string;
  adminIds: number[];
  groupChatId?: number;
  dataFile: string;
}

export function loadConfig(): BotConfig {
  const botToken = process.env.BOT_TOKEN?.trim();
  if (!botToken) {
    throw new Error('Missing BOT_TOKEN in environment variables (.env).');
  }

  const rawAdmins = process.env.ADMIN_IDS ?? '';
  const adminIds = rawAdmins
    .split(',')
    .map((id: string) => Number(id.trim()))
    .filter((id: number) => Number.isInteger(id) && id > 0);

  if (adminIds.length === 0) {
    console.warn('Warning: ADMIN_IDS is empty in .env. Send /myid to the bot to get your Telegram user ID and add it to ADMIN_IDS.');
  }

  const rawGroupId = process.env.GROUP_CHAT_ID?.trim();
  const groupChatId = rawGroupId ? Number(rawGroupId) : undefined;
  if (rawGroupId && !Number.isInteger(groupChatId)) {
    throw new Error('Invalid GROUP_CHAT_ID in environment variables (.env).');
  }

  const dataFile = resolve(process.env.DATA_FILE?.trim() || './data/equb-state.json');

  return {
    botToken,
    adminIds,
    groupChatId,
    dataFile,
  };
}
