# Homerents n8n workflows

Stage 3 ships the invoice worker plus its error workflow as **separate, importable JSON files**. Nothing is activated automatically. No credentials or deployment-specific IDs are embedded.

| Import file | Trigger | Inputs | Outputs |
| --- | --- | --- | --- |
| `03-invoice.json` | Every minute, Africa/Lagos | Up to 10 confirmed-payment invoice jobs from Supabase | A PDF in the private `invoices` bucket, a Gmail attachment to the occupant, and an invoice path and delivery timestamp in Supabase |
| `00-invoice-error-handler.json` | n8n Error Trigger; assigned in the invoice workflow settings | Failed execution ID and the failing step (when available) | Manager alert via Gmail. It excludes raw request/response data and tenant information. |

## Install and verify in a test environment

1. Apply the app migrations, including `20261212000400_manual_payments.sql`, to the **test** Supabase project. The worker will not run against only the Stage 1 schema. Set `business_name`, `business_email` and `business_address` in the test project's `settings` table as desired; the values are captured at confirmation.
2. Import `00-invoice-error-handler.json` and then `03-invoice.json` via **Import from File**. In the invoice workflow settings select the imported error handler as the **Error Workflow**. The reference is per-instance and is intentionally not in the export.
3. In n8n Variables set `HOMERENTS_SUPABASE_URL` to the test project URL **without a trailing slash** and `HOMERENTS_MANAGER_EMAIL` to the manager's address. Where n8n Variables aren't available, replace these **non-secret** values wherever referenced in the HTTP URLs and Code nodes. Keep credentials in n8n's credential store, not as variables or literals in workflow nodes.
4. Make an n8n **Custom Auth** credential for Supabase and bind it to every Supabase REST RPC or Storage HTTP node. With the project's legacy `service_role` key, configure the credential headers `apikey` and `Authorization` (the latter is `Bearer ` followed by the same key). This is a privileged test credential: do not use it in the browser, share it, or paste it into exported JSON. Use the service role only on n8n and, if enabling signed staff PDF downloads, as a server-only Vercel secret.
5. On **Email invoice**, **Email manager**, and **Send error summary**, select a **Gmail OAuth2** credential connected to the Google Workspace mailbox you want email to come from. The built-in Gmail **Message → Send** node uses the connected mailbox as sender; `HOMERENTS_FROM_EMAIL` is no longer used. The invoice attachment is the `pdf` binary field restored by **Prepare invoice email**. Leave **Retry On Fail** off for **Email invoice**.
6. Use a real test inbox you control (not the `example.com` fixture email) on an occupant in the test project. Create a pending cash payment. Verify there is no invoice or job yet. Confirm it, run the worker, check the email attachment, verify the PDF is private and check invoice history. Rerun the worker to verify no second email. Test a failed send before enabling schedules. Keep success/error execution-data retention off unless actively diagnosing a test run; manual runs can still show personally identifiable data in the n8n editor.

## Updating an existing n8n import

Keep any previous invoice workflow inactive. Import both updated files as new workflows and reselect the new error handler in the new worker's settings. Credentials are not copied by the exports: select the existing Supabase Custom Auth and Gmail OAuth2 credentials again. If you previously fixed the Supabase URLs directly in the editor, repeat that change in the new import or set the shared variable. Do not activate both invoice workflows.

To test the mailbox separately, make a temporary workflow with **Manual Trigger → Gmail (Message → Send)**, select the same credential, and send a plain test message to an inbox you control. This does not need an invoice job and does not claim any payments. Then test one real PDF from a confirmed test payment before activating the schedule.

## Delivery guarantees and limits

- The confirmation and outbox entry are one database transaction. Each payment maps to one job, one invoice number and one file path. The worker retries PDF-stage failures, with at most five claims. It deliberately does not auto-resend after entering the Gmail send step if the outcome is unknown; this avoids duplicate emails on network timeouts.
- For **uncertain** or **failed** jobs, a privileged operator should check the invoice state and the sender's Gmail Sent folder by invoice number first. If Gmail accepted the original email, reconcile the job using `invoice_finish` with the original lease identifier; do not send it again. When there is reliable evidence that it was not sent, handle the resend manually. Do not bulk reset jobs or schedule automatic resends of uncertain deliveries.
- The PDF renderer is dependency-free. It uses built-in Latin PDF fonts; uncommon text can be transliterated or substituted in the PDF. Database records are unchanged. Amounts are explicitly labeled `NGN`. `npm run invoice:generate` rebuilds the JSON exports from the checked-in source.
- Paystack, reminders and statements will be added separately in their specified stages.
