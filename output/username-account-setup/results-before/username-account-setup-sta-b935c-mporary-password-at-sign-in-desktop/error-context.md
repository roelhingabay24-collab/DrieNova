# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: username-account-setup.spec.ts >> staff prepare a username and the recipient must change the temporary password at sign-in
- Location: tests\e2e\username-account-setup.spec.ts:9:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('dialog', { name: 'Set up an account' }).getByLabel(/^Username/)
Expected: visible
Timeout: 3000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('dialog', { name: 'Set up an account' }).getByLabel(/^Username/) with timeout 3000ms
  - waiting for getByRole('dialog', { name: 'Set up an account' }).getByLabel(/^Username/)

```

```yaml
- link "Skip to content":
  - /url: "#main"
- complementary:
  - link "DrieNova home":
    - /url: /admin
    - text: DrieNova
  - text: Owner
  - 'button "Account menu: Ana"'
  - button "Search or jump to… Ctrl K"
  - navigation "Admin":
    - link "Overview":
      - /url: /admin
    - paragraph: Content
    - link "Courses":
      - /url: /admin/courses
    - link "Video Library":
      - /url: /admin/videos
    - link "Journal":
      - /url: /admin/trades
    - link "Community":
      - /url: /admin/community
    - paragraph: Commerce
    - link "Payments":
      - /url: /admin/payments
    - link "Plans":
      - /url: /admin/plans
    - link "Promotions":
      - /url: /admin/promotions
    - link "Revenue":
      - /url: /admin/revenue
    - paragraph: People
    - link "Invitations":
      - /url: /admin/invitations
    - link "Members":
      - /url: /admin/members
    - link "Moderation":
      - /url: /admin/moderation
    - paragraph: System
    - link "Audit log":
      - /url: /admin/audit
    - link "Settings":
      - /url: /admin/settings
  - group: Help
  - button "Sign out"
  - button "Dark theme. Switch to light theme"
- main:
  - heading "Invitations" [level=1]
  - button "New invite"
  - button "Set up account"
  - text: Review requests, send signup links, or prepare accounts with a temporary password.
  - navigation "Invitation views":
    - button "Requests"
    - button "Invitations"
    - button "Expiring setups"
    - button "Reviewed requests"
  - heading "Requests to review" [level=2]
  - paragraph: No requests waiting
  - text: New requests from the invitation page appear here.
  - dialog "Set up an account":
    - heading "Set up an account" [level=2]
    - button "Close dialog"
    - text: Sign-in email
    - textbox "Sign-in email"
    - text: Display name
    - textbox "Display name"
    - text: Role
    - combobox "Role":
      - option "Member" [selected]
      - option "Admin"
    - checkbox "I’ve verified that this email belongs to the recipient The recipient will use the setup link and temporary password to set their password."
    - text: I’ve verified that this email belongs to the recipient The recipient will use the setup link and temporary password to set their password.
    - button "Generate temporary password"
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test';
  2  | import { fixtureSession, mockSupabase } from './fixtures';
  3  | 
  4  | const username = 'member-one';
  5  | const email = `${username}@accounts.drienova.invalid`;
  6  | const temporary = 'Aa1!0123456789abcdef0123456789abcdef';
  7  | const permanent = 'new-member-password';
  8  | 
  9  | test('staff prepare a username and the recipient must change the temporary password at sign-in', async ({ page, browser }, info) => {
  10 |   const viewport = info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1366, height: 900 };
  11 |   const shot = (name: string) => `output/username-account-setup/${name}-${info.project.name}.png`;
  12 |   await page.setViewportSize(viewport);
  13 |   await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  14 |   await page.route('**/rest/v1/rpc/admin_prepare_username_account', (route) => {
  15 |     expect(route.request().postDataJSON()).toEqual({ p_username: 'Member-One' });
  16 |     return route.fulfill({ json: { setup_id: 'fixture-user', email, display_name: username, role: 'member', expires_at: '2099-01-01T00:00:00Z', temporary_password: temporary } });
  17 |   });
  18 | 
  19 |   const recipient = await browser.newPage({ viewport, isMobile: info.project.name === 'mobile', hasTouch: info.project.name === 'mobile' });
  20 |   try {
  21 |     const errors: string[] = [];
  22 |     recipient.on('pageerror', (error) => errors.push(error.message));
  23 |     await mockSupabase(recipient, { member: true });
  24 |     let checks = 0;
  25 |     let changes = 0;
  26 |     let signIns = 0;
  27 |     await recipient.route('**/functions/v1/activate-account', (route) => {
  28 |       const body = route.request().postDataJSON();
  29 |       expect(body).toMatchObject({ login_email: email, current_password: temporary });
  30 |       if (body.check_only) {
  31 |         checks++;
  32 |         return route.fulfill({ json: { ready: true } });
  33 |       }
  34 |       expect(body).toMatchObject({ new_password: permanent, confirm_password: permanent });
  35 |       changes++;
  36 |       return route.fulfill({ json: { email } });
  37 |     });
  38 |     await recipient.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => {
  39 |       signIns++;
  40 |       expect(changes).toBe(1);
  41 |       expect(route.request().postDataJSON()).toMatchObject({ email, password: permanent });
  42 |       return route.fulfill({ json: fixtureSession({ member: true }) });
  43 |     });
  44 | 
  45 |     await recipient.goto('/login');
  46 |     await expect(recipient.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  47 |     await recipient.screenshot({ path: shot('login'), scale: 'css' });
  48 |     await page.goto('/admin/invitations');
  49 |     await page.getByRole('button', { name: 'Set up account' }).click();
  50 |     const dialog = page.getByRole('dialog', { name: 'Set up an account' });
  51 |     await expect(dialog).toBeVisible();
  52 |     await page.screenshot({ path: shot('setup'), scale: 'css' });
> 53 |     await expect(dialog.getByLabel(/^Username/)).toBeVisible({ timeout: 3000 });
     |                                                  ^ Error: expect(locator).toBeVisible() failed
  54 |     await dialog.getByLabel(/^Username/).fill('Member-One');
  55 |     await dialog.getByRole('button', { name: 'Generate temporary password' }).click();
  56 |     await expect(page.getByText(temporary, { exact: true })).toBeVisible();
  57 |     await expect(page.getByText(email, { exact: true })).toHaveCount(0);
  58 |     await page.getByRole('button', { name: 'Done' }).click();
  59 | 
  60 |     await recipient.getByLabel(/^Email or username/).fill('Member-One');
  61 |     await recipient.getByLabel('Password', { exact: false }).fill(temporary);
  62 |     await recipient.getByRole('button', { name: 'Sign in', exact: true }).click();
  63 |     await expect(recipient.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
  64 |     await expect(recipient).toHaveURL(/\/login$/);
  65 |     expect({ checks, changes, signIns }).toEqual({ checks: 1, changes: 0, signIns: 0 });
  66 |     expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  67 |     await recipient.screenshot({ path: shot('choose-password'), scale: 'css' });
  68 | 
  69 |     await recipient.getByLabel(/^New password/).fill(temporary);
  70 |     await recipient.getByLabel(/^Confirm new password/).fill(temporary);
  71 |     await recipient.getByRole('button', { name: 'Set password' }).click();
  72 |     await expect(recipient.getByText(/different from the temporary one/i)).toBeVisible();
  73 |     expect(changes).toBe(0);
  74 |     await recipient.getByLabel(/^New password/).fill(permanent);
  75 |     await recipient.getByLabel(/^Confirm new password/).fill(permanent);
  76 |     await recipient.getByRole('button', { name: 'Set password' }).click();
  77 |     await expect(recipient).toHaveURL(/\/dashboard$/);
  78 |     expect({ changes, signIns }).toEqual({ changes: 1, signIns: 1 });
  79 |     expect(errors).toEqual([]);
  80 |   } finally {
  81 |     await recipient.close();
  82 |   }
  83 | });
  84 | 
```