# Homerents n8n workflows

This folder is reserved for one importable JSON per workflow. Stage 1 contains no workflows. As payments, Paystack, reminders and statements are built, each export will be added here with its trigger, inputs, outputs and credential setup. Import using **Import from File** in n8n. Bind the environment’s Supabase, Paystack and Google Workspace credentials inside n8n; never place credentials in exports or the repository. Keep workflows inactive until they have been tested against the test project.
