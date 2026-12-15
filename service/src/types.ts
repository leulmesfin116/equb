export type CycleStatus = 'COLLECTING_PAYMENTS' | 'COMPLETED';

export type PaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Member {
  userId: number;
  username?: string;
  firstName: string;
  joinedAt: string;
  hasWon: boolean;
  wonRound?: number;
}

export interface PaymentSubmission {
  userId: number;
  round: number;
  photoFileId: string;
  caption?: string;
  status: PaymentStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: number;
}

export interface WinnerRecord {
  round: number;
  userId: number;
  username?: string;
  firstName: string;
  wonAt: string;
  autoFinal?: boolean;
}

export interface EqubState {
  cycleNumber: number;
  currentRound: number;
  status: CycleStatus;
  members: Record<string, Member>;
  roundPayments: Record<string, PaymentSubmission>;
  winners: WinnerRecord[];
}

export interface ShuffleResult {
  round: number;
  winner: WinnerRecord;
  finalWinner?: WinnerRecord;
  cycleCompleted: boolean;
  remainingMembers: Member[];
  nextRound: number;
}
