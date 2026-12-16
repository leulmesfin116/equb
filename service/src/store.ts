import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  EqubState,
  Member,
  PaymentSubmission,
  ShuffleResult,
  WinnerRecord,
} from './types.js';

function createInitialState(cycleNumber = 1): EqubState {
  return {
    cycleNumber,
    currentRound: 1,
    status: 'COLLECTING_PAYMENTS',
    members: {},
    roundPayments: {},
    winners: [],
  };
}

/**
 * Cryptographically fair Fisher-Yates shuffle.
 */
export function cryptoShuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class EqubStore {
  private state: EqubState;

  constructor(private readonly filePath?: string) {
    this.state = filePath ? this.loadFromDisk(filePath) : createInitialState();
  }

  private loadFromDisk(filePath: string): EqubState {
    if (!existsSync(filePath)) {
      return createInitialState();
    }
    const raw = readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as EqubState;
  }

  private save(): void {
    if (!this.filePath) return;
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${this.filePath}.tmp`;
    writeFileSync(tempPath, JSON.stringify(this.state, null, 2), 'utf-8');
    renameSync(tempPath, this.filePath);
  }

  getState(): Readonly<EqubState> {
    return this.state;
  }

  getAllMembers(): Member[] {
    return Object.values(this.state.members);
  }

  getRemainingMembers(): Member[] {
    return this.getAllMembers().filter((m) => !m.hasWon);
  }

  getMember(userId: number): Member | undefined {
    return this.state.members[String(userId)];
  }

  joinMember(userId: number, firstName: string, username?: string): { joined: boolean; reason?: string; member: Member } {
    if (this.state.status === 'COMPLETED') {
      const existing = this.getMember(userId);
      if (existing) {
        return { joined: false, reason: 'This Equb cycle is already completed. Wait for the admin to start a new cycle.', member: existing };
      }
      throw new Error('This Equb cycle is already completed. Wait for the admin to start a new cycle.');
    }

    const key = String(userId);
    const existing = this.state.members[key];
    if (existing) {
      // Keep display info fresh
      existing.firstName = firstName;
      existing.username = username;
      this.save();
      return { joined: false, reason: 'You are already registered in this Equb.', member: existing };
    }

    const member: Member = {
      userId,
      firstName,
      username,
      joinedAt: new Date().toISOString(),
      hasWon: false,
    };
    this.state.members[key] = member;
    this.save();
    return { joined: true, member };
  }

  removeMember(userId: number): boolean {
    const key = String(userId);
    const member = this.state.members[key];
    if (!member || member.hasWon) {
      return false;
    }
    delete this.state.members[key];
    delete this.state.roundPayments[key];
    this.save();
    return true;
  }

  submitPayment(userId: number, photoFileId: string, caption?: string): PaymentSubmission {
    if (this.state.status === 'COMPLETED') {
      throw new Error('This Equb cycle is already completed.');
    }
    const member = this.getMember(userId);
    if (!member) {
      throw new Error('You must /join the Equb before uploading a payment screenshot.');
    }

    const submission: PaymentSubmission = {
      userId,
      round: this.state.currentRound,
      photoFileId,
      caption,
      status: 'PENDING',
      submittedAt: new Date().toISOString(),
    };
    this.state.roundPayments[String(userId)] = submission;
    this.save();
    return submission;
  }

  reviewPayment(
    round: number,
    userId: number,
    decision: 'APPROVED' | 'REJECTED',
    adminId: number,
  ): PaymentSubmission {
    if (round !== this.state.currentRound) {
      throw new Error(`This payment is from Round ${round}, but the bot is currently on Round ${this.state.currentRound}.`);
    }
    const submission = this.state.roundPayments[String(userId)];
    if (!submission) {
      throw new Error('No payment submission found for this member in the current round.');
    }

    submission.status = decision;
    submission.reviewedAt = new Date().toISOString();
    submission.reviewedBy = adminId;
    this.save();
    return submission;
  }

  getPaymentStatus(userId: number): PaymentSubmission | undefined {
    return this.state.roundPayments[String(userId)];
  }

  getApprovedAllMembers(): Member[] {
    return this.getAllMembers().filter(
      (m) => this.state.roundPayments[String(m.userId)]?.status === 'APPROVED',
    );
  }

  getUnapprovedAllMembers(): Member[] {
    return this.getAllMembers().filter(
      (m) => this.state.roundPayments[String(m.userId)]?.status !== 'APPROVED',
    );
  }

  areAllMembersApproved(): boolean {
    const all = this.getAllMembers();
    return all.length >= 2 && this.getUnapprovedAllMembers().length === 0;
  }

  getApprovedRemainingMembers(): Member[] {
    return this.getRemainingMembers().filter(
      (m) => this.state.roundPayments[String(m.userId)]?.status === 'APPROVED',
    );
  }

  /**
   * Shuffles approved remaining (non-winner) members, picks 1 winner, marks them as won,
   * and either advances to the next round or completes the cycle if 1 non-winner remains.
   */
  shuffleAndPickWinner(force = false): ShuffleResult {
    if (this.state.status === 'COMPLETED') {
      throw new Error('This Equb cycle is already completed. Use /newcycle to start a new one.');
    }

    const remaining = this.getRemainingMembers();
    if (remaining.length < 2) {
      throw new Error('At least 2 remaining members are required to run a shuffle.');
    }

    const unapproved = this.getUnapprovedAllMembers();
    if (!force && unapproved.length > 0) {
      const names = unapproved.map((m) => m.firstName).join(', ');
      throw new Error(
        `Not all members have approved payments for Round ${this.state.currentRound}. Waiting on: ${names}. (Or use /shuffle force to shuffle only approved eligible members.)`,
      );
    }

    const pool = this.getApprovedRemainingMembers();
    if (pool.length < 2) {
      throw new Error('At least 2 approved members are required to shuffle.');
    }

    const shuffled = cryptoShuffle(pool);
    const chosen = shuffled[0];
    const round = this.state.currentRound;
    const now = new Date().toISOString();

    chosen.hasWon = true;
    chosen.wonRound = round;

    const winner: WinnerRecord = {
      round,
      userId: chosen.userId,
      username: chosen.username,
      firstName: chosen.firstName,
      wonAt: now,
    };
    this.state.winners.push(winner);

    const nextRemaining = this.getRemainingMembers();
    let finalWinner: WinnerRecord | undefined;
    let cycleCompleted = false;

    if (nextRemaining.length === 1) {
      const lastPerson = nextRemaining[0];
      lastPerson.hasWon = true;
      lastPerson.wonRound = round + 1;
      finalWinner = {
        round: round + 1,
        userId: lastPerson.userId,
        username: lastPerson.username,
        firstName: lastPerson.firstName,
        wonAt: now,
        autoFinal: true,
      };
      this.state.winners.push(finalWinner);
      this.state.status = 'COMPLETED';
      this.state.roundPayments = {};
      cycleCompleted = true;
    } else {
      this.state.currentRound += 1;
      this.state.roundPayments = {};
    }

    this.save();
    return {
      round,
      winner,
      finalWinner,
      cycleCompleted,
      remainingMembers: this.getRemainingMembers(),
      nextRound: this.state.currentRound,
    };
  }

  restartRound(): EqubState {
    if (this.state.status === 'COMPLETED') {
      throw new Error('This Equb cycle is already completed. Use /newcycle to start a new cycle.');
    }
    this.state.roundPayments = {};
    this.save();
    return this.state;
  }

  startNewCycle(keepMembers = true): EqubState {
    const nextCycle = this.state.cycleNumber + 1;
    const previousMembers = this.state.members;
    this.state = createInitialState(nextCycle);

    if (keepMembers) {
      for (const [key, member] of Object.entries(previousMembers)) {
        this.state.members[key] = {
          ...member,
          hasWon: false,
          wonRound: undefined,
        };
      }
    }

    this.save();
    return this.state;
  }
}
