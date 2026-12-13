# Homerents · Stage 3 / Manual payments

Private property management workspace for Nigeria. Next.js App Router, TypeScript and Tailwind; Supabase Auth, Postgres and private Storage; Vercel deployment. This branch contains the foundation, records and **Stage 3 manual payments and invoice automation**. Finance Stages 3–6 add verified Paystack checkout, repairs, statements and payouts, and the manager and owner finance dashboards. The separate reminders and full overdue follow-up modules are not part of this finance release. Do not load real tenant information into the test environment.

## Local preview and tests

Use **Node.js 22** and npm.

```sh
npm ci
npm test          # embedded PostgreSQL; no cloud credentials needed
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:3000`. Without Supabase configuration, the login and recovery screens are reviewable, but sign-in and sending email are disabled. There is no mock session or demo password. The RLS suite runs the shipped migrations against PostgreSQL via PGlite and supplies minimal substitutes for Supabase-managed Auth identity and Storage metadata. It is not a hosted Auth, PostgREST or Storage integration test.

## Review Stage 2 without live data

Run `HOMERENTS_DEMO_PREVIEW=1 npm run dev`, then open `/records-preview` or follow **Explore fictional records** from the sign-in screen. This optional read-only UI preview uses only the checked-in fictional fixture, not Supabase or a mock sign-in. It is disabled by default and explicitly unavailable on Vercel. Real workspace routes require authentication in every environment.

## Stage 2 records and CSV

- Managers maintain owners, properties and units; managers, admins and agents maintain occupants and stays; agents can change unit status and availability. An owner's view is read-only and tenant names come from the existing limited owner projection. Stage 2 does not invite owners or grant them accounts automatically.
- On **Properties → Import CSV**, download the template. Copy an existing owner UUID from the **Owners** register. Use one row per unit, plain decimal naira, `regular` or `shortlet`, `daily`, `weekly`, `monthly` or `yearly`, and optional `available_from` in `YYYY-MM-DD`. Blank status means `available`. The batch is limited to 500 rows and 250 KB; all rows succeed or none are applied.
- Import reuses a property with the same owner and case-insensitive name when its address matches. It creates missing properties and units but never updates existing rows or creates owners. Case-insensitive duplicate names/labels must be resolved before applying the Stage 2 migration to any previously populated environment.
- Parent links (property→owner, unit→property, stay→unit) stay fixed after creation. Ending a stay records the database time and preserves its history. Unit status remains a separate staff decision. Architectural card images are illustrations, not photos of the managed properties.

### Fake data for a fresh test database only

`supabase/seed.sql` contains 3 owners, 3 properties and 20 units, including 6 shortlets over all four billing cycles, plus 3 historical paid samples and 2 pending claims. One active stay is overdue at the fictional demo date (12 Dec 2026, Lagos); overdue is a stay condition, not a payment status. It creates no Auth accounts, invoices, or invoice jobs, and uses `example.com` addresses. Keep the n8n worker stopped when changing fixture payments; never use these addresses for a delivery test. Do not seed production. After applying the migrations, follow your CLI's connection instructions and run `psql --single-transaction --set ON_ERROR_STOP=1 --file supabase/seed.sql` with the connection to the **test database** configured in your own terminal. The seed refuses to run if owners or occupants already exist. `npm run seed:generate` regenerates both the SQL and read-only demo fixture from `scripts/generate-seed.mjs`.

## Finance Stage 2: Manual payments and invoices

- Open **Payments → Record payment**. Select an active or upcoming stay, choose 1–120 billing cycles and select cash or bank transfer. Agents can confirm cash and submit a pending bank-transfer claim; an admin or manager must verify the bank alert before confirming a transfer. Agents can see their own claims, not transfers entered by others. Amounts are calculated in the database at the unit rate, with no fees. A transfer needs the unique reference from the bank transaction. Verify the bank alert or statement before confirming it.
- Search for a stay by tenant or property. The database function `staff_stay_amounts_owed()` calculates rent multiplied by overdue cycles for active stays only. Month and year boundaries are anchored to the original Lagos deadline (e.g. a January 31 monthly deadline resumes on March 31 after February). The form suggests overdue cycles, at most 120 per entry; staff may adjust the actual cycles paid.
- Confirmation marks the payment paid, extends the Lagos deadline using its original billing-cycle snapshot, assigns one invoice number, and queues the PDF and email together. Confirmations are idempotent. Agent cash confirmations go into **Agent review** for an admin or manager. Paystack cannot be marked paid manually.
- Import and configure the two files described in [n8n/README.md](n8n/README.md) to run invoice automation. Invoices aren't sent just because the app is deployed. After the PDF is stored, permitted staff can download it from **History** via a 60-second signed URL if `SUPABASE_SERVICE_ROLE_KEY` is set server-side. The `invoices` bucket stays private. Do not enable the worker on a real account before running the test checklist.
- In **Payments → History**, admins and managers can explicitly resend an already-sent invoice. It goes to the original recipient using the existing private PDF. The action is audited and does not change expiry, payment, or invoice number. Check the original or an uncertain attempt in Gmail before trying another send.
- Apply `20261213054000_finance_payments.sql` and replace the old invoice n8n worker, which cannot claim resend jobs. The updated worker calls `claim_invoice_jobs_v2`; keep automation inactive until one controlled original-and-resend test passes.
- This migration replaces the earlier direct draft insert with validated RPCs. Older pending rows created manually before Stage 3 lack the snapshot/request metadata and cannot be confirmed automatically; reconcile them with your manager rather than changing their status via SQL.

## Dashboard follow-up (before Paystack)

- **Properties → Due for payment** or **Due soon** in staff navigation shows active apartments with deadlines in the next seven days, plus all active stays at or past their deadline. Both the property register and Due soon show the exact Lagos deadline, time remaining, or how long it has been expired; the due list can be filtered. This is a deadline list, not arrears maths; it shows rent for one cycle, not total owed. It sends no reminders.
- Staff can click an occupant name to see contact details and current/historical property and apartment links. Managers can click an owner to see their properties. Owners still cannot open occupant contact details.
- The manager can set a property's location/street address and each apartment's optional physical type and bedroom count (0 for studio layout). **Rental type** (regular vs shortlet) is separate. Existing CSV headers remain supported; add the new fields through the unit editor after import.
- **Finances** is a manager-only collections view: confirmed rent for the current Lagos month excluding fees, and pending rent across all dates. It is not profit, available cash, arrears, commissions, or owner balances.
- Apply `20261213053000_workspace_visibility.sql` before deploying this revision. If the existing hosted database was migrated with the connector, do **not** push an unaligned local history; consult `Homerents-Hosted-Migrations.md` outside the source folder and apply only the new migration through the agreed deployment process. The optional demo route stays fictional and read-only.

## Finance Stage 3: Paystack

- Managers and admins can create a checkout link under **Payments → Create Paystack link** and copy it to share. The saved link remains available in **Pending**. Agents and owners cannot create links or confirm Paystack payments by hand. The Stage 3 app does not publish a tenant pay-token page.
- The database quotes the tenant-facing amount from the settings and stores rent, fee and gross separately. See [Paystack Nigeria pricing](https://paystack.com/pricing) and the [n8n setup and test checklist](n8n/README.md#paystack-checkout-and-webhook). Live checkout currently uses Nigerian bank transfer; test checkout uses Paystack test cards. Confirm actual channel pricing and settlement in your account before live use.
- The n8n webhook verifies the raw signature through a protected Next.js helper, then calls the Paystack Verify API and uses a service-only database transaction to match the saved charge, extend the stay, and queue the invoice. If a Stay changed after issuing a link, the charge requires manual reconciliation instead of blindly extending another term. The callback screen never marks a payment as paid.
- Apply `20261213055000_paystack.sql` after the preceding migrations. Test with an isolated Supabase database, workflow pair, Paystack test key and inbox before you configure live. Never run these tests against real tenant records.

## Finance Stage 4: Repair costs and private receipts

- Managers and agents can report a repair from **Repairs → Report repair** or the apartment register. One open repair is tracked per apartment: group work under that repair until it is finished. Reporting saves the previous apartment status and sets **Under fixing**. Closing restores the saved status. A unit manually marked under fixing without a tracked repair needs the correct starting status set before a new repair can be reported; legacy repairs without a saved status do not guess a replacement.
- Under **Repairs → Add cost & close**, enter the full cost and Lagos fixed date. Attach a JPG, PNG, or WebP photo (up to 3 MB) for a paid repair. No photo is required for a zero-cost job. The upload is private, and an authorized staff member can download it using a 60-second signed URL. No owner can read the original receipt or the upload path; their repair view shows only their own costs and work history.
- Admins can filter by owner, property, status, or apartment text and see the matching completed costs without write permissions or access to owner contact details. The database transaction records the closing staff member, cost, date and receipt, and guards against changing the apartment status around an open repair.
- Apply `20261213060000_repair_costs.sql` in order. If migrating existing repair data, resolve multiple open repairs for the same apartment before applying the unique index. Configure the server-only `SUPABASE_SERVICE_ROLE_KEY` on the test deployment. With a controlled test manager or agent account, report one repair, upload a fake receipt, close it, verify the status restoration, then sign in as admin and owner to check their respective scopes. Unlinked uploads after failed/ambiguous requests stay private; before removing one via Storage, confirm no `repairs.receipt_path` references it. Never delete rows directly from `storage.objects`.

## Finance Stage 5: Statements and payouts

- Managers generate statements for completed Lagos months or quarters and can request a resend once the original was sent. Admins and linked owners can view authorized PDFs. The n8n worker emails one private statement per owner and closed period; frequency is selected per owner.
- Statements snapshot paid rent excluding fees, the owner’s commission rate, fixed repairs in the period, and the amount owed (including negative amounts). They are not rewritten when rates change or transactions are entered later. Late records after closing need reconciliation. Use non-overlapping manual backfill when changing statement frequency.
- Managers and admins record existing owner payouts or management fee withdrawals. This does not move money. The withdrawal is assigned to the quarter whose commission was withdrawn, while the payment date records when it actually happened. The quarterly financial RPC uses posted statement commission and carries negative remaining values as a visible over-withdrawal.
- Apply `20261213061000_statements_payouts.sql` and follow [the n8n statement setup](n8n/README.md#owner-statements-and-payout-reporting) for the new workflow and its manager error handler.

## Finance Stage 6: Manager dashboard and owner portal

- **Finances** shows the selected Lagos quarter’s rent collected and repairs, commission earned on posted statements, management fee withdrawals assigned to the quarter and the remaining fee. All-time owner balances use statement amounts owed less owner payouts; negative balances are carried forward. This is not a bank statement or a cash-at-bank figure.
- Owners land on **Overview** after signing in. They see only their linked owner’s properties, unit tenant names, property rent/repair totals, lifetime statement figures, payouts and balance. Private statement downloads are authorized by RLS and signed for 60 seconds.
- In **Owners → owner details → Portal login**, the manager can create one new account for the owner’s saved email. No password is displayed or sent by staff. The owner uses **Forgot password** to prove mailbox access and choose their password. The app never auto-links an existing Supabase Auth account; if the email is already in use, a trusted project administrator must review the existing account. Editing the owner contact email does not automatically change the login identity.
- **Finances → Business settings** configures invoice/statement business details, bank details and rates for future Paystack checkouts. The database restricts settings to the manager and validates them. Apply `20261213062000_finance_dashboards.sql` after the previous migrations. If existing data already has multiple logins for the same owner, reconcile before applying the one-login-per-owner index.
- A read-only fictional manager dashboard is available at `/records-preview?section=finances` when `HOMERENTS_DEMO_PREVIEW=1` locally. The public Vercel deployment cannot enable this demo route.

## Connect a fresh Supabase test project

1. In the Supabase dashboard choose **New project** → use your existing organisation (or create a separate one if you want separate billing/ownership) → name it **homerents-test**. Choose a region appropriate for your operation. Generate and save the database password in your password manager; don't send it in chat or add it to Git. Check the displayed plan and cost before creating it.
2. Apply the SQL migrations from `supabase/migrations` in filename order. With the Supabase CLI and an authenticated account this is `supabase link --project-ref <your-test-project-ref>` followed by `supabase db push`. If asked for the DB password, enter it in your own terminal. Use the new project, not any pre-existing production database.
3. In Supabase Auth settings, disable public sign-ups and enable email/password. Under **URL Configuration**, set the Site URL to the exact site origin and allow `<origin>/auth/confirm` for each environment you actually use (no broad wildcard). For local development the origin is `http://localhost:3000`.
4. In Auth email templates set the **Reset password** link to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}`. The app rejects invalid tokens and uses a fixed local redirect, not a caller-supplied destination. Configure a supported Auth email sender/SMTP for external test addresses before testing recovery; this is account recovery email, not payment/reminder email. Business invoices, reminders and statements will be sent through n8n.
5. Under Authentication → Users, add a test user whose email you control. In your project's **SQL Editor**, provision their manager profile using the exact Auth user UUID from that row:

   ```sql
   insert into public.profiles (id, full_name, email, role)
   select id, 'Test Manager', email, 'manager'
   from auth.users
   where id = '<paste the actual Auth user UUID here>'::uuid;
   ```

   Verify one row was inserted. Anonymous signup and self-assigned roles aren't supported. An owner profile also needs an existing `owner_id`. Managers provision new owner logins from the owner details page after setting the server-only service role key.
6. Copy `.env.example` to `.env.local`, fill in the project URL and publishable key, restart Next.js, then verify sign-in, sign-out and a real password reset using the test account. Keep the preview isolated until this smoke test passes.

### Environment variables

| Name | Used for | Safe for browser? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key; the user session is constrained by database RLS | Yes |
| `APP_ORIGIN` | Trusted canonical origin used to construct Auth recovery links | Not a secret; read server-side |
| `HOMERENTS_DEMO_PREVIEW` | Optional `1` to enable the fictional preview locally; ignored on Vercel | No secrets; server-side |
| `SUPABASE_SERVICE_ROLE_KEY` | Staff invoice/receipt signing, owner statement signing and owner account setup | **No — privileged server secret only** |
| `N8N_HOMERENTS_LINK_URL` | Production URL of the **staff link** n8n webhook in the corresponding test/live environment | Server-only |
| `N8N_HOMERENTS_LINK_TOKEN` | Random 32+ character token matching n8n staff webhook Header Auth | **No — secret** |
| `PAYSTACK_SIGNATURE_BRIDGE_TOKEN` | Separate random 32+ character token for n8n’s signature-helper request | **No — secret** |
| `PAYSTACK_WEBHOOK_SECRET` | Paystack mode-specific `whsec_…` signing secret for modern `Paystack-Signature` | **No — secret** |
| `PAYSTACK_LEGACY_SECRET_KEY` | Optional mode-specific `sk_…` key for legacy `x-paystack-signature` | **No — secret** |
| `VERCEL_URL` | Vercel-supplied fallback for `APP_ORIGIN`, https assumed | Not a secret |

Normal app sign-in and payment entry do not need a service-role key. For private receipt uploads, signing downloads, and running invoice jobs, keep privileged credentials only on the server or in n8n credentials, never in `NEXT_PUBLIC_*`, Git or exports.

## Deploy a preview

Use the [deployment checklist](DEPLOYMENT.md) for the existing Supabase migration history, isolated Vercel preview, and the controlled Auth, Storage, n8n/Gmail and Paystack tests. Do not treat a successful build as approval to roll out production.

## Repository map

- `app/`, `components/` — sign in, account recovery, protected records workspace, edit forms, CSV import and responsive styles.
- `lib/`, `proxy.ts` — Supabase SSR sessions and validated server actions.
- `supabase/migrations/` — schema and indexes, scoped grants and RLS, owner-safe projections, audit logging and three private file buckets.
- `tests/` — executable database permission and integrity tests with transactional fake fixtures and Stage 2 CSV/seed checks.
- `n8n/` — importable invoice, Paystack and error workflow JSON files, plus setup notes.

## Important choices

- Commission defaults to 9% of gross rent collected. Repairs affect what the owner is owed, not the commission. Statements store the historical rate and use an exclusive period end.
- Auth roles live in database profiles; the client cannot grant itself a role. Owner projections expose current tenant names and paid rent, not contact details, payment references or capability tokens. Repair receipts and PDFs are private; signed download endpoints belong to their feature stages.
- Pay tokens are random per stay, database-generated, and unreadable by normal authenticated clients. Tenant login isn't required for the planned pay page, which is not yet exposed.
- Current database rules allow agents to change unit status and availability and to enter pending cash only. Payment confirmation and review use the database RPCs; direct payment edits and repair writes remain closed to clients. No staff role can hard delete financial records.
- Later-stage decisions carried forward: restoring the old unit status on repair completion; counting all started billing cycles for arrears; one in-app admin notification per reminder plus one summary email per run; calendar months and quarters in `Africa/Lagos`. Stay deadlines already enforce noon Lagos time.
- UI direction: a cream and amber palette, Manrope headings, DM Sans for forms, dark pill accents, a single architectural image, and an orange split-screen sign-in. On mobile the artwork is a compact background above and behind the sign-in card, not a section below the form. UI UX Pro Max's local design tool and shadcn component guidance informed the layout and focus states. Remotion and Figma Context MCP were reviewed but are not app dependencies; this release needs neither motion video nor a Figma API connection.
