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
  const allMembers = store.getAllMembers();
  const remaining = store.getRemainingMembers();
  const approvedAll = store.getApprovedAllMembers();

  const lines: string[] = [
    `📊 Equb Cycle #${state.cycleNumber} — ${state.status === 'COMPLETED' ? '✅ COMPLETED' : `Round ${state.currentRound}`}`,
    `👥 Total Members: ${allMembers.length}`,
    `🎯 Eligible for Shuffle: ${remaining.length}`,
  ];

  if (state.status !== 'COMPLETED' && allMembers.length > 0) {
    lines.push(`💳 Approved Payments (Round ${state.currentRound}): ${approvedAll.length}/${allMembers.length}`);
    lines.push('');
    lines.push('Members (Round Payments):');
    for (const m of allMembers) {
      const payment = store.getPaymentStatus(m.userId);
      const icon =
        payment?.status === 'APPROVED'
          ? '✅'
          : payment?.status === 'PENDING'
            ? '⏳'
            : payment?.status === 'REJECTED'
              ? '❌'
              : '⬜';
      const wonTag = m.hasWon ? ` (won R${m.wonRound})` : '';
      lines.push(`${icon} ${formatMemberName(m)}${wonTag}`);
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
    lines.push(`➡️ Round ${result.nextRound} is now open! Every member (including past winners) must upload their payment screenshot for Round ${result.nextRound}. Eligible shuffle pool: ${result.remainingMembers.length} member(s).`);
  }

  return lines.join('\n');
}
