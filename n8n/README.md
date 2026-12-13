# Homerents n8n workflows

Finance Stage 2 ships the invoice worker plus its error workflow as **separate, importable JSON files**. Nothing is activated automatically. No credentials or deployment-specific IDs are embedded.

| Import file | Trigger | Inputs | Outputs |
| --- | --- | --- | --- |
| `03-invoice.json` | Every minute, Africa/Lagos | Up to 10 original or authorized resend jobs from Supabase | Original: private PDF, Gmail attachment, and recorded acceptance. Resend: reads the stored PDF and attaches it to a new email without changing the payment. |
| `00-invoice-error-handler.json` | n8n Error Trigger; assigned in the invoice workflow settings | Failed execution ID and the failing step (when available) | Manager alert via Gmail. It excludes raw request/response data and tenant information. |

## Install and verify in a test environment

1. Apply the app migrations, including `20261213054000_finance_payments.sql` (adds `claim_invoice_jobs_v2`), to the **test** Supabase project. The worker will not run against only the Stage 1 schema. Set `business_name`, `business_email` and `business_address` in the test project's `settings` table as desired; the values are captured at confirmation.
2. Import `00-invoice-error-handler.json` and then `03-invoice.json` via **Import from File**. In the invoice workflow settings select the imported error handler as the **Error Workflow**. The reference is per-instance and is intentionally not in the export.
3. In n8n Variables set `HOMERENTS_SUPABASE_URL` to the test project URL **without a trailing slash** and `HOMERENTS_MANAGER_EMAIL` to the manager's address. Where n8n Variables aren't available, replace these **non-secret** values wherever referenced in the HTTP URLs and Code nodes. Keep credentials in n8n's credential store, not as variables or literals in workflow nodes.
4. Make an n8n **Custom Auth** credential for Supabase and bind it to every Supabase REST RPC or Storage HTTP node. With the project's legacy `service_role` key, configure the credential headers `apikey` and `Authorization` (the latter is `Bearer ` followed by the same key). This is a privileged test credential: do not use it in the browser, share it, or paste it into exported JSON. Use the service role only on n8n and, if enabling signed staff PDF downloads, as a server-only Vercel secret.
5. On **Email invoice**, **Email manager**, and **Send error summary**, select a **Gmail OAuth2** credential connected to the Google Workspace mailbox you want email to come from. The built-in Gmail **Message → Send** node uses the connected mailbox as sender; `HOMERENTS_FROM_EMAIL` is no longer used. The invoice attachment is the `pdf` binary field restored by **Prepare invoice email**. Leave **Retry On Fail** off for **Email invoice**.
6. Use a real test inbox you control (not the `example.com` fixture email) on an occupant in the test project. Create a pending cash payment. Verify there is no invoice or job yet. Confirm it, run the worker, check the email attachment, verify the PDF is private and check invoice history. Rerun the worker to verify no second email. From Payments → History, choose **Resend invoice**, manually run the worker again, and compare both attachments and invoice numbers. Check that the expiry and original acceptance timestamp did not change. Test a failed send before enabling schedules. Keep success/error execution-data retention off unless actively diagnosing a test run; manual runs can still show personally identifiable data in the n8n editor.

## Updating an existing n8n import

Keep any previous invoice workflow inactive. Import both updated files as new workflows and reselect the new error handler in the new worker's settings. Credentials are not copied by the exports: select the existing Supabase Custom Auth and Gmail OAuth2 credentials again. If you previously fixed the Supabase URLs directly in the editor, repeat that change in the new import or set the shared variable. In **Claim invoices**, the endpoint must now end in `/rest/v1/rpc/claim_invoice_jobs_v2`. Bind your existing Supabase credential to the new **Download original PDF** node as well. Do not activate both invoice workflows.

To test the mailbox separately, make a temporary workflow with **Manual Trigger → Gmail (Message → Send)**, select the same credential, and send a plain test message to an inbox you control. This does not need an invoice job and does not claim any payments. Then test one real PDF from a confirmed test payment before activating the schedule.

## Delivery guarantees and limits

- The confirmation and outbox entry are one database transaction. Each payment maps to one original job, one invoice number and one file path. Admins and managers can request a separate, audited resend job after the original is marked sent. It uses the original PDF and recipient. One unresolved resend is allowed at a time; a five-minute cooldown prevents immediate repeated requests. The old worker cannot claim resend jobs. The worker retries PDF-stage failures, with at most five claims. It deliberately does not auto-resend after entering the Gmail send step if the outcome is unknown; this avoids duplicate emails on network timeouts.
- For **uncertain** or **failed** jobs, a privileged operator should check the invoice state and the sender's Gmail Sent folder by invoice number first. If Gmail accepted the original email, reconcile the job using `invoice_finish` with the original lease identifier; do not send it again. When there is reliable evidence that it was not sent, handle the resend manually. Do not bulk reset jobs or schedule automatic resends of uncertain deliveries.
- The PDF renderer is dependency-free. It uses built-in Latin PDF fonts; uncommon text can be transliterated or substituted in the PDF. Database records are unchanged. Amounts are explicitly labeled `NGN`. `npm run invoice:generate` rebuilds the JSON exports from the checked-in source.
- Reminders and statements will be added separately in their specified stages.

## Paystack checkout and webhook

Finance Stage 3 adds these inactive, standalone imports:

| Import | Trigger/input | Output |
| --- | --- | --- |
| `00-paystack-error-handler.json` | n8n Error Trigger | Manager alert with workflow, failed step and execution ID; no customer data or raw provider error |
| `01-paystack-link.json` | Private POST webhook with verified header credential; staff actor ID, stay ID, cycle count and request UUID | Pending Supabase payment, initialized Paystack checkout, and URL/amount/reference for staff |
| `02-paystack-webhook.json` | Public Paystack webhook; raw body and signature headers | Validated and re-verified charge, atomic Supabase confirmation/extension, then an invoice job for `03-invoice.json` |

### Configure a separate test setup first

1. Apply `20261213055000_paystack.sql` to the migrated test project. Seed settings follow [Paystack's Nigerian pricing](https://paystack.com/pricing): 1.5%, ₦100 flat, waived below ₦2,500, ₦2,000 cap. Verify your account's own schedule, limits and rounding. The SQL solver uses whole kobo and picks the lowest charged total that nets the rent after rounded fees under those settings. Test checkout uses Paystack's card simulation; live is deliberately restricted to Nigerian `bank_transfer` under local pricing, not international cards. Do not share test URLs with tenants.
2. Deploy the test app and import all three workflows. Assign the Paystack error handler as the **Error Workflow** for both Paystack workflows, and attach Gmail OAuth2 to its **Email manager** node. The existing invoice worker handles confirmed Paystack jobs exactly as it does manual payments. No Paystack credentials are needed on that worker.
3. Set n8n Variables: `HOMERENTS_SUPABASE_URL` and `HOMERENTS_APP_URL` (trusted HTTPS origins with no trailing slash), `HOMERENTS_MANAGER_EMAIL`, and `HOMERENTS_PAYSTACK_MODE` (`test`, the default; only use `live` in a separately validated live setup). If Variables aren't available, replace these non-secret references in both workflows with literal settings.
4. Bind credentials, not inline parameters:
   - **Staff link request** webhook: n8n **Header Auth** named header `X-Homerents-Link-Token`; set a random value at least 32 characters. Set the identical value as `N8N_HOMERENTS_LINK_TOKEN` on Vercel. Set `N8N_HOMERENTS_LINK_URL` to this node’s **Production URL**, not the public payment-events URL. Use the Production URL for an active test instance as well, not n8n’s temporary listening URL.
   - **Reserve pending payment**, **Save checkout URL**, **Confirm exact charge atomically**: Supabase **Custom Auth** (existing service role, see above).
   - **Initialize in Paystack** and **Reverify with Paystack**: n8n **Header Auth** with `Authorization` set to `Bearer ` followed by the API secret key for this mode. Test and live credentials are different; keep separate workflows/environments.
   - **Check raw signature**: n8n **Header Auth** with `X-Homerents-Signature-Token` set to a *different* random value at least 32 characters. Set the identical value as `PAYSTACK_SIGNATURE_BRIDGE_TOKEN` on the test app. Set `PAYSTACK_WEBHOOK_SECRET` to the mode-specific `whsec_…` from Paystack Developer settings. If the account still sends only `x-paystack-signature`, set `PAYSTACK_LEGACY_SECRET_KEY` to the matching API secret on the test app. A presented modern signature is never silently downgraded to legacy verification. The helper returns a validated reference, not the webhook body or any secrets.
5. In **Paystack's test mode**, set the webhook URL to the **Production URL** of the **Paystack event** node on this isolated test workflow. The webhook waits only for signature verification, provider re-verification and the database transaction before acknowledging. PDF generation and email are separate. No live workflows were activated as part of this build.
6. Test with a test manager, stay, and inbox you control. Create a link, verify the record remains pending, complete checkout using [Paystack test card details](https://paystack.com/docs/payments/test-payments/), and verify the exact charge, single stay extension and invoice. Replay using Paystack's official test resend capability if available; do not replay unsigned payloads as valid. Re-run the invoice worker to confirm no duplicate email. Test a private signed PDF download and one staff-triggered resend before live use.

### If checkout creation or settlement is ambiguous

- If the link request times out after saving the pending payment, open **Payments → Pending**. Reuse the saved checkout URL if present. A second link for the same stay, mode and deadline is blocked. If no URL was saved, reconcile the payment reference in the Paystack Dashboard before issuing another link; no automatic provider retry or local forced-confirm is provided.
- A valid charge for a changed stay or conflicting shortlet reservation remains pending locally and generates an operations alert. Reconcile against Paystack and follow your refund or manual accounting procedure; do not manually mark it paid or extend a different stay. The webhook deliberately returns a non-success status on unexpected verification/confirmation errors so the provider can retry.
- Keep execution data retention disabled. No workflow stores card data; the Paystack verification response is reduced to the charge identifiers required by Supabase before confirmation. Keep APIs, bank information and credentials out of logs, support messages and exports.
- `npm run paystack:generate` regenerates the workflow exports from the checked-in generator.

## Owner statements and payout reporting

| Import | Trigger | Inputs and outputs |
| --- | --- | --- |
| `00-statement-error-handler.json` | n8n Error Trigger | Emails the manager the sanitized failed step and execution reference. |
| `04-statements.json` | Daily at 06:00 Lagos, plus a five-minute delivery sweep | The daily branch queues the latest completed calendar month/quarter for each owner. The worker claims up to 10 saved jobs, renders or downloads the private PDF, attaches it with Gmail, and records Gmail acceptance. |

1. Apply `20261213061000_statements_payouts.sql`. Import both JSON files and assign **Homerents - Statement error handler** in the owner-statements workflow settings. The exports are inactive and carry no credentials.
2. Set `HOMERENTS_SUPABASE_URL` and `HOMERENTS_MANAGER_EMAIL`. Attach the same Supabase **Custom Auth** (service role) to **all** HTTP nodes in `04-statements.json`, including **Queue closed periods**. Attach the business mailbox Gmail OAuth2 to the send and alert nodes in both imports. Keep the schedule inactive until a controlled test is complete.
3. The daily branch starts the latest closed period on the first day after that period and rechecks daily to recover from short outages. It doesn’t automatically backfill multiple missed periods. Use **Statements → Generate statement** to backfill a completed period. Exact duplicates reuse the original; a calendar overlap (e.g. changing an owner’s frequency in a partially reported quarter) is rejected to prevent double-counting. Use manual non-overlapping monthly backfill for uncovered months.
4. Generate a single statement for a test owner whose email address is an inbox you control, then manually execute the delivery branch rather than running the scheduler against real owners. Verify the PDF, amount, privacy and send time. Re-run to confirm no duplicate, then use one explicit **Resend** to verify it attaches the same stored PDF. If a send outcome is uncertain, reconcile in Gmail before proceeding; it is never automatically retried after send begins.
5. Recorded payouts do not transfer money. They are accounting entries. A management fee withdrawal is assigned to the quarter whose fee was withdrawn, even if the payment date is later.

Rebuild the importable exports with `npm run invoice:generate && npm run statements:generate`.

### Statements: delivery review and recovery

- The **Manual delivery sweep** trigger claims up to 10 queued jobs in that database, not just one particular owner. Only use it in an isolated test database or after confirming that the whole eligible queue is safe to send. Leave `HOMERENTS_STATEMENT_AUTO_CLOSE` unset during setup; the daily scheduler queues nothing unless the value is exactly `true`.
- The staff statement register shows the latest delivery state. **Accepted by Gmail** means Gmail accepted the send request, not that the recipient opened it or that delivery is guaranteed. Resend uses the saved PDF and original recipient. If the address changed or was entered incorrectly, do not use Resend; verify the intended recipient and handle the correction under your manual statement review process.
- Stop the statement workflow and wait for in-flight runs to finish before reconciling. A trusted project administrator can inspect the specific `public.statement_jobs` record in Supabase SQL Editor using its statement ID, checking `id`, `state`, `is_resend`, `attempts`, and `updated_at`. Avoid displaying the payload in shared logs. Match the Gmail Sent message using the statement UUID in its subject and verify the recipient and attachment. If Gmail confirms the send for an `uncertain` job, call `public.statement_finish(job_id, lease_token)` with that exact job’s stored token, in SQL Editor. This marks the job sent without resending. If evidence is inconclusive, do not retry.
- For a job in `failed` (pre-send only), diagnose and fix the PDF, storage, or payload issue first. If the job can be retried without changing the recipient, an administrator can reset that exact job with `UPDATE public.statement_jobs SET state='queued', attempts=0, available_at=now(), lease_token=NULL, lease_until=NULL, last_error=NULL WHERE id=<verified job UUID> AND state='failed' RETURNING id;`. The UUID is a typed SQL literal, not user input. Do not reset an `uncertain` job using this command. Check that exactly one row was returned before restarting the worker.
