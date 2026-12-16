/**
 * Security Rules Test Specification (Dirty Dozen Verification Matrix)
 * Verifies all 12 adversarial payloads against Firestore rules invariants.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  actor: 'anon' | 'unverified' | 'pending_staff' | 'active_staff' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Product Read',
    actor: 'anon',
    operation: 'get',
    path: 'products/prod_001',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Self-Admin Escalation on User Create',
    actor: 'pending_staff',
    operation: 'create',
    path: 'users/staff_uid_1',
    payload: { uid: 'staff_uid_1', role: 'admin', active: true, orgId: 'default_store' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Self-Activation Update by Pending Staff',
    actor: 'pending_staff',
    operation: 'update',
    path: 'users/staff_uid_1',
    payload: { active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Unverified Email Admin Spoof',
    actor: 'unverified',
    operation: 'create',
    path: 'products/prod_spoof',
    payload: { sku: 'SPOOF-1', orgId: 'default_store' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Shadow Ghost Field Injection',
    actor: 'admin',
    operation: 'create',
    path: 'products/prod_ghost',
    payload: { orgId: 'default_store', sku: 'IP14-OLED', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Invalid Document ID Poisoning',
    actor: 'admin',
    operation: 'create',
    path: 'products/invalid$id$with$symbols',
    payload: { orgId: 'default_store', sku: 'BAD-ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Staff Wholesale Price Tampering',
    actor: 'active_staff',
    operation: 'update',
    path: 'products/prod_001',
    payload: { wholesalePrice: 1, landedCostBdt: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Client Timestamp Forgery',
    actor: 'active_staff',
    operation: 'create',
    path: 'sales/memo_001',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Identity Spoofing on SaleMemo',
    actor: 'active_staff',
    operation: 'create',
    path: 'sales/memo_002',
    payload: { createdBy: 'someone_else_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Terminal Paid Memo Mutation by Staff',
    actor: 'active_staff',
    operation: 'update',
    path: 'sales/memo_paid_001',
    payload: { paidAmount: 0, dueAmount: 5000, paymentStatus: 'due' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Oversized Items Array Denial-of-Wallet Attack',
    actor: 'active_staff',
    operation: 'create',
    path: 'sales/memo_huge',
    payload: { items: new Array(150).fill({ productId: 'p1', qty: 1 }) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Cross-User PII Read by Non-Admin',
    actor: 'active_staff',
    operation: 'get',
    path: 'users/other_staff_uid',
    expected: 'PERMISSION_DENIED',
  },
];
