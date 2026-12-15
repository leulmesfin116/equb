import type { EqubStore } from './store.js';
import type { Member, ShuffleResult, WinnerRecord } from './types.js';

export function formatMemberName(member: Pick<Member, 'firstName' | 'username' | 'userId'>): string {
  return member.username ? `${member.firstName} (@${member.username})` : `${member.firstName} (ID: ${member.userId})`;
}

export function formatWinnerLine(winner: WinnerRecord): string {
  const tag = winner.autoFinal ? ' (Final remaining)' : '';
  return `Round ${winner.round}: ${formatMemberName(winner)}${tag}`;
}

export function formatStatusMessage(store: EqubStore): string {
  const state = store.getState();
  const remaining = store.getRemainingMembers();
  const approved = store.getApprovedRemainingMembers();

  const lines: string[] = [
    `📊 Equb Cycle #${state.cycleNumber} — ${state.status === 'COMPLETED' ? '✅ COMPLETED' : `Round ${state.currentRound}`}`,
    `👥 Total Members: ${store.getAllMembers().length}`,
    `🎯 Remaining in Pool: ${remaining.length}`,
  ];

  if (state.status !== 'COMPLETED' && remaining.length > 0) {
    lines.push(`💳 Approved for Round ${state.currentRound}: ${approved.length}/${remaining.length}`);
    lines.push('');
    lines.push('Remaining Members:');
    for (const m of remaining) {
      const payment = store.getPaymentStatus(m.userId);
      const icon =
        payment?.status === 'APPROVED'
          ? '✅'
          : payment?.status === 'PENDING'
            ? '⏳'
            : payment?.status === 'REJECTED'
              ? '❌'
              : '⬜';
      lines.push(`${icon} ${formatMemberName(m)}`);
    }
  }

  if (state.winners.length > 0) {
    lines.push('');
    lines.push('🏆 Winners:');
    for (const w of state.winners) {
      lines.push(`• ${formatWinnerLine(w)}`);
    }
  }

  return lines.join('\n');
}

export function formatShuffleAnnouncement(result: ShuffleResult): string {
  const lines: string[] = [
    `🎲 Round ${result.round} Shuffle Complete!`,
    `🏆 Winner: ${formatMemberName(result.winner)}`,
    `✨ ${result.winner.firstName} has been removed from the remaining pool.`,
  ];

  if (result.cycleCompleted && result.finalWinner) {
    lines.push('');
    lines.push(`🎉 Only 1 participant remained, so ${formatMemberName(result.finalWinner)} is the final winner!`);
    lines.push('🏁 This Equb cycle is now COMPLETE!');
  } else {
    lines.push('');
    lines.push(`➡️ Round ${result.nextRound} is now open! Remaining members (${result.remainingMembers.length}) may now upload their payment screenshot for Round ${result.nextRound}.`);
  }

  return lines.join('\n');
}
