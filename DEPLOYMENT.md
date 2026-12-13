# Homerents finance release: deployment checklist

**Status: local implementation complete; hosted rollout and integration smoke tests pending.** Deploy to an isolated preview first. Keep production and all mail/collection workflows unchanged during preview setup.

## 1. Database and Auth

- Fresh isolated test project: apply all SQL migrations in filename order, then use `supabase/seed.sql` only if you want the fictional test data. The seed has no Auth accounts and should never be run against production. Use an inbox you control for all test deliveries; do not send to the seed addresses.
- Existing Homerents Supabase project (`gjvpzcjrvjlkydebpbum`): back up and recheck migration history first. The first four source migrations are already registered under connector timestamps `20261213052020`, `20261213052056`, `20261213052111`, and `20261213052151`. Match them by name/content; don't run a blind `supabase db push` or rerun the first four SQL files. As of this handoff the six remaining migrations are `053000_workspace_visibility`, `054000_finance_payments`, `055000_paystack`, `060000_repair_costs`, `061000_statements_payouts`, `062000_finance_dashboards` (all prefixed `20261213`). Apply only pending changes and record the actual hosted migration versions.
- Preflight: review duplicate open repairs per unit and duplicate linked owner profiles before the new unique indexes. Review historical payout references and untagged management withdrawals. Older untagged management withdrawals are grouped by their Lagos payment quarter; new withdrawals have an explicit attribution quarter.
- Disable public sign-up and enable email/password; confirm private invoice, receipt and statement buckets. Set the Supabase Site URL, exact recovery redirect allowlist, recovery template and production SMTP as in [README](README.md#connect-a-fresh-supabase-test-project). Test the email link from a real controlled inbox. Provision the manager Auth account and its database profile out of band. Test representative admin, agent and two unrelated owner accounts. The manager's Portal login action does not send email: the owner starts **Forgot password**.

## 2. Source and Vercel preview

- Install from the lockfile using Node 22+ and upload the reviewed source through authenticated Git to `Joejoy001/Homerents`; the ZIP is not yet pushed. Use a non-production branch for the preview. The current Vercel production remains on the original Foundation commit (`bf4eaaf`).
- Use `homerents` with the Next.js preset and Preview-scoped environment variables. Supply the isolated Supabase URL and publishable key, exact `APP_ORIGIN`, and server-only service key. Keep the integration secrets server-only. Configure Paystack **test-mode** variables separately and only when ready to exercise test checkout. See `.env.example`. Rebuild after changing public variables. Never commit `.env.local`, credentials or real data to the public repository.
- Verify anonymous sign-in redirect, manager sign-in/Add property, permissions for all four roles, password reset, each owner's separate portal and attempted cross-owner private-file access. Keep the eventual production URL public at the Vercel layer; application sign-in and database RLS still protect workspace data.

## 3. n8n and controlled end-to-end tests

- Import the standalone JSON files following [n8n/README.md](n8n/README.md). Connect the business Gmail OAuth mailbox and the environment-specific Supabase/Paystack credentials. Retire the old invoice worker before enabling the replacement. Keep automatic statement closing off until the balances and recipients have been checked.
- Confirm one cash payment and one verified bank transfer through each allowed role. Check one expiry extension and one private invoice PDF; a resend should repeat the original number and attachment without changing the stay. Confirm a repair restores the prior unit status and that receipt download is staff-only.
- In Paystack test mode, verify exact net/gross/fee values, the signed webhook, replay idempotency, and a mismatch that remains unconfirmed. Do not switch to live Paystack or run a real charge for this test.
- Generate a closed-period statement for a controlled inbox. Verify Lagos period bounds, rent excluding fees, default 9% gross commission before repairs, negative carry-forward if applicable, the private PDF, Gmail attachment, and resend behavior. Record a payout and confirm it changes the owner's balance without moving money. Confirm the management fee worksheet uses posted commissions and attributed withdrawals, not cash at bank.
- Confirm with Joseph before promoting production or activating unattended workflows. After promotion, verify the stable production URL, then repeat the access and delivery checks before enabling real use.

## Accounting basis

Statements are immutable, non-overlapping snapshots. Commission uses the owner's rate at generation. Late-booked entries do not silently restate earlier periods; reconcile them before final reporting. Balances start at zero for the data held in Homerents: saved amounts owed (including negatives) less recorded owner payouts. No opening balance is assumed or imported automatically. Reconcile starting figures with the existing ledger before real payouts. The quarterly dashboard distinguishes current rent/repairs from saved commissions; quarter-to-date commission may be incomplete until statements are generated. The payout register never initiates money movement.
