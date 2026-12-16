import { Bot, Context, InlineKeyboard } from 'grammy';
import type { BotConfig } from './config.js';
import {
  formatMemberName,
  formatShuffleAnnouncement,
  formatStatusMessage,
  formatWinnerLine,
} from './formatters.js';
import type { EqubStore } from './store.js';

export function createBot(store: EqubStore, config: BotConfig): Bot {
  const bot = new Bot(config.botToken);
  const adminSet = new Set(config.adminIds);

  const isAdmin = (userId?: number): boolean => Boolean(userId && adminSet.has(userId));

  const broadcast = async (text: string, recipientIds: number[]): Promise<void> => {
    const targets = new Set<number>(recipientIds);
    if (config.groupChatId) {
      targets.add(config.groupChatId);
    }
    for (const chatId of targets) {
      try {
        await bot.api.sendMessage(chatId, text);
      } catch (err) {
        console.error(`Failed to send message to ${chatId}:`, err);
      }
    }
  };

  bot.command('start', async (ctx) => {
    const adminNote = isAdmin(ctx.from?.id)
      ? [
          '',
          '🛠 Admin Commands:',
          '/shuffle — Shuffle approved members & pick 1 winner',
          '/shuffle force — Shuffle only currently approved members',
          '/pending — Check who has not paid/been approved yet',
          '/restartround — Clear current round payments and restart the round',
          '/remove <userId> — Remove a member before they win',
          '/newcycle — Start a new Equb cycle (keeps members)',
          '/newcycle fresh — Start a brand-new cycle (clears members)',
        ].join('\n')
      : '';

    await ctx.reply(
      [
        '👋 Welcome to the Equb Shuffle Bot!',
        '',
        'How it works:',
        '1️⃣ Send /join to enter the Equb cycle.',
        '2️⃣ Each round, every member (including past winners) uploads a payment screenshot.',
        '3️⃣ The admin reviews and approves each payment.',
        '4️⃣ Once approved, the admin runs /shuffle to pick 1 winner from members who have not won yet.',
        '5️⃣ Past winners still pay each round, but are excluded from winning again until everyone has won!',
        '',
        'Commands:',
        '/join — Join the Equb',
        '/status — View current round, payments & winners',
        '/winners — View all winners so far',
        '/myid — Show your Telegram user ID',
        adminNote,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  });

  bot.command('myid', async (ctx) => {
    await ctx.reply(
      `Your Telegram User ID: ${ctx.from?.id ?? 'unknown'}\nCurrent Chat ID: ${ctx.chat?.id ?? 'unknown'}`,
    );
  });

  bot.command('join', async (ctx) => {
    const user = ctx.from;
    if (!user) return;

    try {
      const result = store.joinMember(user.id, user.first_name, user.username);
      if (!result.joined) {
        await ctx.reply(`ℹ️ ${result.reason}`);
        return;
      }

      const state = store.getState();
      await ctx.reply(
        `✅ You have joined Equb Cycle #${state.cycleNumber}!\nCurrently on Round ${state.currentRound}. Please upload a photo of your payment screenshot to enter the shuffle.`,
      );
    } catch (err) {
      await ctx.reply(`❌ ${(err as Error).message}`);
    }
  });

  bot.command('status', async (ctx) => {
    await ctx.reply(formatStatusMessage(store));
  });

  bot.command('winners', async (ctx) => {
    const { winners, cycleNumber } = store.getState();
    if (winners.length === 0) {
      await ctx.reply(`🏆 No winners yet in Equb Cycle #${cycleNumber}.`);
      return;
    }
    const lines = [`🏆 Equb Cycle #${cycleNumber} Winners:`, ...winners.map((w) => `• ${formatWinnerLine(w)}`)];
    await ctx.reply(lines.join('\n'));
  });

  bot.command('pending', async (ctx) => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply('⛔ Only admins can use /pending.');
      return;
    }

    const state = store.getState();
    const unapproved = store.getUnapprovedAllMembers();
    if (unapproved.length === 0) {
      await ctx.reply(`✅ All ${store.getAllMembers().length} members are approved for Round ${state.currentRound}! Run /shuffle when ready.`);
      return;
    }

    const lines = [`⏳ Unapproved members for Round ${state.currentRound}:`];
    for (const m of unapproved) {
      const sub = store.getPaymentStatus(m.userId);
      const status = sub ? sub.status : 'NOT SUBMITTED';
      const wonTag = m.hasWon ? ` (won R${m.wonRound})` : '';
      lines.push(`• ${formatMemberName(m)}${wonTag} — ${status}`);
    }
    await ctx.reply(lines.join('\n'));
  });

  bot.command('remove', async (ctx) => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply('⛔ Only admins can remove members.');
      return;
    }
    const arg = ctx.match?.trim();
    const targetId = Number(arg);
    if (!arg || !Number.isInteger(targetId)) {
      await ctx.reply('Usage: /remove <userId>');
      return;
    }
    const removed = store.removeMember(targetId);
    if (!removed) {
      await ctx.reply('❌ Member not found or has already won in this cycle.');
      return;
    }
    await ctx.reply(`✅ Removed member ${targetId} from the pool.`);
  });

  bot.command('shuffle', async (ctx) => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply('⛔ Only admins can run /shuffle.');
      return;
    }

    const force = ctx.match?.trim().toLowerCase() === 'force';
    try {
      const result = store.shuffleAndPickWinner(force);
      const announcement = formatShuffleAnnouncement(result);

      await ctx.reply(announcement);

      const allMemberIds = store.getAllMembers().map((m) => m.userId);
      const notifyIds = allMemberIds.filter((id) => id !== ctx.chat?.id);
      await broadcast(announcement, notifyIds);
    } catch (err) {
      await ctx.reply(`⚠️ ${(err as Error).message}`);
    }
  });

  bot.command('restartround', async (ctx) => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply('⛔ Only admins can restart the round.');
      return;
    }

    try {
      const state = store.restartRound();
      const msg = `🔄 Round ${state.currentRound} has been restarted by the admin.\nAll payment submissions for Round ${state.currentRound} were cleared. Every member must re-upload their payment screenshot.`;
      await ctx.reply(msg);

      const memberIds = store.getAllMembers().map((m) => m.userId);
      await broadcast(msg, memberIds.filter((id) => id !== ctx.chat?.id));
    } catch (err) {
      await ctx.reply(`⚠️ ${(err as Error).message}`);
    }
  });

  bot.command('newcycle', async (ctx) => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply('⛔ Only admins can start a new cycle.');
      return;
    }

    const fresh = ctx.match?.trim().toLowerCase() === 'fresh';
    const nextState = store.startNewCycle(!fresh);
    const msg = fresh
      ? `🔄 Started fresh Equb Cycle #${nextState.cycleNumber}! All members cleared — send /join to participate.`
      : `🔄 Started Equb Cycle #${nextState.cycleNumber} with existing ${Object.keys(nextState.members).length} members! Round 1 is now open — upload your payment screenshot.`;

    await ctx.reply(msg);
    const memberIds = store.getAllMembers().map((m) => m.userId);
    await broadcast(msg, memberIds.filter((id) => id !== ctx.chat?.id));
  });

  // Payment screenshot upload handler
  bot.on('message:photo', async (ctx) => {
    const user = ctx.from;
    const photos = ctx.message.photo;
    if (!user || !photos || photos.length === 0) return;

    const bestPhoto = photos[photos.length - 1];
    const caption = ctx.message.caption;

    try {
      const submission = store.submitPayment(user.id, bestPhoto.file_id, caption);
      const member = store.getMember(user.id)!;

      await ctx.reply(
        `📸 Payment screenshot received for Round ${submission.round}!\nSent to admin for approval. You will be notified once reviewed.`,
      );

      const keyboard = new InlineKeyboard()
        .text('✅ Approve', `approve:${submission.round}:${user.id}`)
        .text('❌ Reject', `reject:${submission.round}:${user.id}`);

      const adminCaption = [
        `💳 Payment Proof — Round ${submission.round}`,
        `👤 Member: ${formatMemberName(member)}`,
        caption ? `📝 Note: ${caption}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      for (const adminId of config.adminIds) {
        try {
          await bot.api.sendPhoto(adminId, bestPhoto.file_id, {
            caption: adminCaption,
            reply_markup: keyboard,
          });
        } catch (err) {
          console.error(`Failed to forward payment photo to admin ${adminId}:`, err);
        }
      }
    } catch (err) {
      await ctx.reply(`❌ ${(err as Error).message}`);
    }
  });

  // Admin inline button approval / rejection
  bot.callbackQuery(/^(approve|reject):(\d+):(\d+)$/, async (ctx: Context) => {
    const adminId = ctx.from?.id;
    if (!isAdmin(adminId)) {
      await ctx.answerCallbackQuery({ text: '⛔ Only admins can approve or reject payments.', show_alert: true });
      return;
    }

    const match = ctx.match as RegExpMatchArray;
    const action = match[1];
    const round = Number(match[2]);
    const userId = Number(match[3]);
    const decision = action === 'approve' ? 'APPROVED' : 'REJECTED';

    try {
      store.reviewPayment(round, userId, decision, adminId!);
      const member = store.getMember(userId);
      const memberLabel = member ? formatMemberName(member) : `User ${userId}`;

      const statusLine = decision === 'APPROVED' ? '✅ APPROVED' : '❌ REJECTED';
      await ctx.editMessageCaption({
        caption: `${statusLine} — Round ${round}\n👤 Member: ${memberLabel}`,
        reply_markup: undefined,
      });

      await ctx.answerCallbackQuery({ text: `Marked as ${decision}` });

      // Notify member
      try {
        const dmText =
          decision === 'APPROVED'
            ? member?.hasWon
              ? `✅ Your payment for Round ${round} has been approved! (You already won in Round ${member.wonRound}, so you are excluded from the shuffle pool.)`
              : `✅ Your payment for Round ${round} has been approved! You are entered into the Round ${round} shuffle.`
            : `❌ Your payment for Round ${round} was rejected by the admin. Please upload a valid payment screenshot.`;
        await bot.api.sendMessage(userId, dmText);
      } catch (err) {
        console.error(`Failed to notify user ${userId}:`, err);
      }

      // If all members are approved, notify the admin
      if (decision === 'APPROVED' && store.areAllMembersApproved()) {
        const totalCount = store.getAllMembers().length;
        const eligibleCount = store.getRemainingMembers().length;
        await bot.api.sendMessage(
          adminId!,
          `🎉 All ${totalCount} members are approved for Round ${round}! (${eligibleCount} eligible for shuffle). Run /shuffle to pick the winner.`,
        );
      }
    } catch (err) {
      await ctx.answerCallbackQuery({ text: (err as Error).message, show_alert: true });
    }
  });

  bot.catch((err) => {
    console.error('Bot error:', err.error);
  });

  return bot;
}
