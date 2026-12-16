import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EqubStore } from '../src/store.js';

describe('EqubStore', () => {
  it('registers members and prevents duplicate registration', () => {
    const store = new EqubStore();
    const first = store.joinMember(1, 'Abebe', 'abebe');
    const second = store.joinMember(1, 'Abebe', 'abebe');

    expect(first.joined).toBe(true);
    expect(second.joined).toBe(false);
    expect(store.getAllMembers()).toHaveLength(1);
  });

  it('requires payment approval before shuffling unless forced', () => {
    const store = new EqubStore();
    store.joinMember(1, 'Abebe');
    store.joinMember(2, 'Kebede');
    store.joinMember(3, 'Almaz');

    store.submitPayment(1, 'photo-1');
    store.reviewPayment(1, 1, 'APPROVED', 999);
    store.submitPayment(2, 'photo-2');
    store.reviewPayment(1, 2, 'APPROVED', 999);
    store.submitPayment(3, 'photo-3');
    // Member 3 is still PENDING

    expect(() => store.shuffleAndPickWinner(false)).toThrow(/Waiting on: Almaz/);

    // Force shuffle should work with the 2 approved members
    const res = store.shuffleAndPickWinner(true);
    expect([1, 2]).toContain(res.winner.userId);
    expect(res.cycleCompleted).toBe(false);
    expect(res.nextRound).toBe(2);
    expect(store.getRemainingMembers()).toHaveLength(2);
  });

  it('shuffles, removes winner each round, and completes when 1 remains', () => {
    const store = new EqubStore();
    store.joinMember(1, 'Abebe');
    store.joinMember(2, 'Kebede');
    store.joinMember(3, 'Almaz');

    // Round 1: all 3 pay & get approved
    for (const id of [1, 2, 3]) {
      store.submitPayment(id, `p1-${id}`);
      store.reviewPayment(1, id, 'APPROVED', 999);
    }
    expect(store.areAllMembersApproved()).toBe(true);

    const r1 = store.shuffleAndPickWinner();
    expect(r1.round).toBe(1);
    expect(r1.cycleCompleted).toBe(false);
    expect(r1.remainingMembers).toHaveLength(2);
    expect(r1.nextRound).toBe(2);

    // Round 2: remaining 2 pay, but Round 1 winner hasn't paid yet -> shuffle blocked
    for (const m of r1.remainingMembers) {
      store.submitPayment(m.userId, `p2-${m.userId}`);
      store.reviewPayment(2, m.userId, 'APPROVED', 999);
    }
    expect(() => store.shuffleAndPickWinner()).toThrow(/Waiting on:/);

    // Round 1 winner also pays & gets approved in Round 2 (still excluded from shuffle pool)
    store.submitPayment(r1.winner.userId, 'p2-win');
    store.reviewPayment(2, r1.winner.userId, 'APPROVED', 999);
    expect(store.areAllMembersApproved()).toBe(true);

    const r2 = store.shuffleAndPickWinner();
    expect(r2.round).toBe(2);
    expect(r2.winner.userId).not.toBe(r1.winner.userId);
    expect(r2.cycleCompleted).toBe(true);
    expect(r2.finalWinner).toBeDefined();
    expect(r2.remainingMembers).toHaveLength(0);
    expect(store.getState().status).toBe('COMPLETED');
    expect(store.getState().winners).toHaveLength(3);

    // All 3 unique members won
    const winnerIds = new Set(store.getState().winners.map((w) => w.userId));
    expect(winnerIds.size).toBe(3);
  });

  it('persists state to disk and reloads cleanly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'equb-test-'));
    const filePath = join(dir, 'state.json');

    try {
      const store1 = new EqubStore(filePath);
      store1.joinMember(10, 'Sara', 'sara');
      store1.joinMember(20, 'Dawit', 'dawit');
      store1.submitPayment(10, 'photo-10');
      store1.reviewPayment(1, 10, 'APPROVED', 999);

      const store2 = new EqubStore(filePath);
      expect(store2.getAllMembers()).toHaveLength(2);
      expect(store2.getPaymentStatus(10)?.status).toBe('APPROVED');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('starts a new cycle while preserving members', () => {
    const store = new EqubStore();
    store.joinMember(1, 'Abebe');
    store.joinMember(2, 'Kebede');
    store.submitPayment(1, 'p1');
    store.submitPayment(2, 'p2');
    store.reviewPayment(1, 1, 'APPROVED', 999);
    store.reviewPayment(1, 2, 'APPROVED', 999);
    store.shuffleAndPickWinner();

    expect(store.getState().status).toBe('COMPLETED');

    const next = store.startNewCycle(true);
    expect(next.cycleNumber).toBe(2);
    expect(next.currentRound).toBe(1);
    expect(next.status).toBe('COLLECTING_PAYMENTS');
    expect(store.getRemainingMembers()).toHaveLength(2);
  });

  it('restarts the current round by clearing round payments while keeping members and winners', () => {
    const store = new EqubStore();
    store.joinMember(1, 'Abebe');
    store.joinMember(2, 'Kebede');
    store.joinMember(3, 'Almaz');

    // Complete Round 1
    for (const id of [1, 2, 3]) {
      store.submitPayment(id, `p1-${id}`);
      store.reviewPayment(1, id, 'APPROVED', 999);
    }
    const r1 = store.shuffleAndPickWinner();
    expect(store.getState().currentRound).toBe(2);

    // Submit some Round 2 payments, then restart Round 2
    store.submitPayment(1, 'p2-1');
    store.reviewPayment(2, 1, 'APPROVED', 999);
    store.submitPayment(2, 'p2-2');

    const restarted = store.restartRound();
    expect(restarted.currentRound).toBe(2);
    expect(restarted.winners).toHaveLength(1);
    expect(restarted.winners[0].userId).toBe(r1.winner.userId);
    expect(store.getPaymentStatus(1)).toBeUndefined();
    expect(store.getPaymentStatus(2)).toBeUndefined();
  });
});
