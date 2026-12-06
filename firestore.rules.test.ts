/**
 * Security Rule Adversarial Verification Suite ("Dirty Dozen" specification).
 * Verifies PERMISSION_DENIED assertions against firestore.rules for cloud accounts,
 * RBAC admin controls, and user-scoped daily ledger collections.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actorUid: string | null;
  email?: string;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated transaction create is denied',
    actorUid: null,
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/transactions/tx_001',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Non-admin creating admin grant in /admins is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/admins/userA',
    payload: { userId: 'userA', grantedBy: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user transaction create is denied',
    actorUid: 'userB',
    email: 'userb@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/transactions/tx_003',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-assigned admin role on /accounts creation is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/accounts/userA',
    payload: {
      userId: 'userA',
      username: 'usera',
      displayName: 'User A',
      email: 'usera@sothuchi.local',
      role: 'admin',
      isActive: true,
      currency: 'VND',
      seededDemo: false,
      txCount: 0,
      totalIncome: 0,
      totalExpense: 0,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-admin mutating own isActive or role is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'update',
    path: '/accounts/userA',
    payload: { isActive: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-admin listing all /accounts is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'list',
    path: '/accounts',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Locked sub-account (isActive: false) transaction create is denied',
    actorUid: 'lockedUser',
    email: 'locked@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/lockedUser/transactions/tx_007',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Shadow ghost field injection is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/transactions/tx_008',
    payload: { isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Negative transaction amount is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/transactions/tx_009',
    payload: { amount: -10000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp is denied',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/transactions/tx_010',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unmodeled collection write is denied by catch-all',
    actorUid: 'userA',
    email: 'usera@sothuchi.local',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/shadow/doc1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Spoofed admin email with email_verified=false is denied',
    actorUid: 'attacker',
    email: 'kienm3525002@gstudent.ctu.edu.vn',
    emailVerified: false,
    operation: 'list',
    path: '/accounts',
    expected: 'PERMISSION_DENIED',
  },
];
