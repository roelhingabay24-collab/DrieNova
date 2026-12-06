// Demo sign-in details. Shown on the sign-in page in demo mode only. Not real accounts.
export const DEMO_PASSWORD = 'demo1234';
export const DEMO_MFA_CODE = '123456';
export const DEMO_ACCOUNTS = [
  { key: 'member', label: 'Member', email: 'ana@demo.test', description: 'Active membership and one owned course' },
  { key: 'owner', label: 'Owner', email: 'owner@demo.test', description: `Admin portal. Two-step code ${DEMO_MFA_CODE}` },
] as const;
