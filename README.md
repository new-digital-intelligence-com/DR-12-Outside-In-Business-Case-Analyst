# NDI Business Case

The production application is [outside-in-assessment on Railway](https://outside-in-assessment-production.up.railway.app). Changes to `main` deploy to that existing service. No separate preview environment is required.

## Workspaces and access

Set `NDI_ADMIN_EMAIL` to the primary administrator’s exact NDI Google Workspace email. This is a server setting. The account must be active and have a verified NDI Google identity. **Global administration → Global roles** shows the protected owner and lets NDI Admins grant or revoke other NDI Admins. Additional NDI Admins must be existing verified NDI analysts. An NDI email by itself conveys no access to the new workspaces.

NDI Admins start at **Choose a workspace**. The app remembers the selection in the current tab while navigating. **Switch workspace** returns to the chooser. A bookmark to another workspace requires a new selection. Opening a shared link as an NDI Admin prompts for the owning workspace before displaying the assessment. Client recipients retain direct access through the link with their existing access checks. Users with a single local assignment enter their workspace directly.

1. Choose **Global administration → Workspaces** to create a workspace for an NDI client, rename or suspend an external workspace, or open **Workspace administration** for NDI or any active client. The same page is available in the workspace sidebar. The **NDI Client Admin** role grants management of that workspace alone, including when that workspace is NDI. Only NDI Admins can grant local administrators. No invitation is sent automatically.
2. Select **NDI** for a direct end client or select an NDI client such as **NSC Global**. Under **Clients**, create the end client. **Assign users** grants the Client User role for that end client only. Use Google or a one-time email link with the assigned address. Microsoft sign-in remains available for the original portal and does not inherit email assignments.
3. **Business case tool** manages the selected workspace’s approved calculator. New workspaces start with an editable service savings example. Use **Upload or import a tool** to check a downloaded JSON tool or a formula definition (up to 600 KB), or import an approved model from the workspace. Use **Models** to review workbook and document uploads first. Review the results and approve changes to set the defaults for future assessments. Existing assessments keep their own copy, including the original formula definitions. Client Users cannot change the approved tool.
4. **New assessment** lets administrators select an end client and save a named draft. **Create client link** publishes to all current and future assigned users of that end client. Links require sign-in and can be copied or emailed to one assigned address after preview and confirmation. **Revoke link** withdraws the case. Suspending an organisation withdraws its links. Re-enabling requires publishing new links. Changes to live roles take effect on the next request. Workspace administration includes assigned roles and recent activity.
5. The original process and software tool is in NDI under **NDI transformation → AI assessments**. Existing analyst access to this tool, legacy client accounts, personal models, reports and anonymous legacy links remain separate. Only NDI Admins can update service-wide accounts.

### NSC Global

The first database open creates the NDI and NSC Global workspaces once. The server seeds the reviewed Field Service calculator from the supplied two-team example. No external administrator or end client is provisioned. Replace example inputs before presenting a case. Use the original unmodified NSC HTML file, a standard version 1 NSC case JSON export, or a downloaded tool JSON to import settings in this workspace. The HTML import matches the reviewed file by SHA-256. The app runs its own typed calculator and never executes uploaded scripts. Private cost files are rejected. Only include client-facing inputs and notes. Shared clients can view and print the assessment. Both pricing methods and all three scenarios are tested against the supplied example.

### Release and recovery

The Railway service uses `Dockerfile` and a 120-second `/api/health` check configured in the service settings. The Docker build gates release on the tests, lint, type checks and production build. The health check at `/api/health` opens persistent storage, checks the seeded workspace tools and verifies that the primary administrator setting is in an NDI domain on Railway. Keep the existing single replica and volume. Take and verify a volume backup before migration. The SQLite migration creates the workspace tables in one transaction. For existing installations it copies every role into the updated role table so a local NDI manager and an NDI Admin can be assigned independently. It adds a nullable workspace ID to `business_models`. Existing personal rows keep their original ownership. Re-running the migration preserves edits. If rolling back after workspace models have been created, retain the workspace filters in the model API. Earlier releases query models by creator alone. Set the health check to `/` before rolling back to a revision that predates `/api/health`. Legacy code ignores the new tables. For data recovery stop writes, preserve the current volume, restore the verified pre-release Railway backup to the service, then verify the database and accounts before resuming writes. A restore loses post-backup writes unless reconciled.

## Original NDI accounts and client assessments

- **NDI Sales Analyst:** verified Google Workspace users at `new-digital-intelligence.com` receive this role automatically. Analysts can research companies, create and edit assessments, assign assessments and upload client logos.
- **Client:** anyone holding a shared assessment link can review the business case, edit inputs and download a report without logging in. Saving settings requires Google, Microsoft or an emailed sign-in link. Each account saves its own settings; the analyst assessment and other clients' settings remain unchanged.

Clients register on first verified sign-in. Email links expire after 15 minutes, are stored hashed and work once. Password/activation sign-in has been replaced. NDI staff must use their verified NDI Google Workspace account. Microsoft identities are bound to their immutable tenant/object identifiers and never linked to existing accounts using a mutable email claim. Clients should use the same sign-in method to return to their saved settings. NDI Admins can create accounts in advance or disable an account.

Create an assessment through the research and process-mapping wizard, then save it. Under **Client access & branding**, optionally assign a client and upload a PNG/JPEG/WebP logo (up to 1 MB). In the top toolbar, **Create client link** explicitly saves and shares a draft. Shared assessments show the external URL beside **Download PDF** and **Download Excel**, with **Copy link** and **Open** directly beside the URL field. The controls remain available on shared client links and when clients reopen saved assessments. Copying reuses the existing shared link; personal settings stay associated with the signed-in account. Reading the toolbar never publishes a draft or creates a new link. Previously copied account URLs are private workspace links; use the client link for anonymous review. Returning an assessment to Draft revokes its client link. The first shared version is preserved as the original analyst assessment. Client downloads can use unsaved inputs, validated and recalculated server-side, with the analyst's logo. Clicking Save settings temporarily retains the draft in that browser for up to 30 minutes so email sign-in can continue in another tab; a successful save clears it.

The report contains one complete priority table with all 65 functions, the top ten marked, process metrics and **AI employee examples/templates to be reused**. Web, PDF and Excel include the same ranked functions. The formatted `.xlsx` report includes the client logo, summary, company inputs, process and function assumptions, priority table, financial detail, implementation waves, both 36-month cash flows, software assumptions and sensitivity, template demo links and methodology sources. Numbers retain their numeric types, with EUR/percentage formats, frozen headers, filters and print layouts. It is a report snapshot: edit assumptions in the web assessment and export again to rerun the model. The process summary also shows **Program implementation time**, derived from the go-live month of the last implementation wave, in the web, PDF and Excel reports. Both export formats support the current or original analyst assessment and enforce the same private/shared access boundaries.

During research, **Fill missing fields manually** stops the current search and opens the editable profile without clearing available figures. Research gaps remain blank; an explicit zero is preserved as a real value. The form identifies missing required inputs, accepts either headcount or revenue per FTE, and derives the other where appropriate. The assistant receives missing values as unknown. The landing page is rendered per request so fresh page loads use the current release.

## Model management

Open **Models** within the selected workspace. The active business case tool is shown above its model library. New drafts, review notes and approved models belong to the workspace and are available to its current administrators. A private model from the earlier portal remains visible only to its owner in the NDI library or original personal portal. Accounts without a workspace keep their original **Model management** page. On narrow screens, open the navigation menu first.

1. Choose **Create new model** to describe a product, its customers and the outcome to measure. Alternatively, choose **Upload model** and provide a file, public HTTPS page or worked example.
2. Review the AI suggestions and questions. Enter answers or instructions and choose **Apply answers with AI** to revise the draft. You can also edit names, units, inputs and formulas directly. Check the preview and save a draft to return later.
3. Confirm the assumptions and choose **Approve model**. The approved calculator becomes available in the same library as its draft. Adjust and save its parameter values at any time. **Edit model** opens a separate draft for changes to its structure. Approval replaces the live version with the reviewed draft, including its values.
4. Choose **Business case tool → Upload or import a tool** to review and activate a copy for new assessments. In the original NDI transformation editor, choose **Custom model** to attach an approved copy. Edit its inputs independently and save the assessment or personal settings. Later changes in the library leave saved copies intact. The web, PDF and Excel reports show this calculation separately from the two built-in cases. Sharing an assessment exposes the attached description, parameters, formulas and results. Sharing a case does not give the recipient access to the model library or review notes.

Models support up to 50 numeric parameters and 25 ordered results. Use unique letter-led keys with letters, digits and underscores. Formulas use decimal numbers, parameters, previous results, parentheses and the four arithmetic operations. A percentage input of 15 represents 15%, so use `volume * rate / 100`. The app checks and runs each formula without executing uploaded code. Complex workbook logic may require simplification. Check the draft against the source before approval.

AI review uses the existing Anthropic configuration and requires a signed-in session. Only provide material you are allowed to send to the provider. The app accepts one file up to 5 MB (XLSX, CSV, TSV, PDF, TXT, MD, JSON, PNG, JPEG or WebP). Text and visible Excel cells are limited to 60,000 characters. The browser extracts workbook values and formulas locally. Public pages use the provider's domain-restricted web fetch and require a matching fetch result. The application stores model definitions and review drafts in the `business_models` table on the existing SQLite volume. No new service or credentials are required.

## Generic Excel model

NDI Sales Analysts can download the generic Excel model from **AI assessments**. Select **Download model (Excel)** above the list of AI assessments. The same-origin `POST /api/admin/business-case-model` checks the current analyst session. It uses only the built-in assumptions, workforce benchmarks and public AI employee examples. It ignores assessment IDs, share links and request bodies. No company figures, research, client settings or logos are included.

Open the file in Excel with automatic calculation enabled. Enter revenue, profit (zero for break-even), loaded cost and either FTE or revenue per FTE on **Inputs**. Choose an industry segment or leave it blank for the generic profile. **Mapping** lets you override individual FTE counts and revenue allocation shares independently. Clear an override to restore its estimate. **Software** accepts either revenue-based estimates or both annual costs, including explicit zeros. The two cases calculate separately. The existing per-assessment Excel report remains a snapshot.

When updating `src/lib/calc.ts` or `src/lib/software.ts`, check the corresponding formulas in `src/lib/modelExcel.ts`. After the automated tests, compare ranked functions, waves, 36-month results and payback with the app in desktop Excel. Check a blank workbook, an industry above the scaling threshold, a zero replacement share and an actual-cost scenario. To roll back, revert the release commit and redeploy through `main`. No database or environment changes are required.

## Business cases

**Agentic process transformation** uses the existing Excel-derived calculation engine: 65 sub-functions across nine business functions, industry FTE profiles, AI coverage, delivery costs, benefits, priorities, sequencing and a 36-month model. Company inputs come from live/saved research or company figures entered by the analyst. Missing research figures must be supplied by the user. Company inputs and process assumptions remain editable; benchmarks are identified as estimates.

**AI-enabled software transformation** models replacing eligible COTS/SaaS and custom applications through AI-enabled rebuilding. The editable default replacement scenario is 85% of annual software cost, with 80%, 85% and 90% sensitivity views. Use either client-entered annual costs or a revenue-based IT/software budget estimate. Inputs include ongoing running cost, rebuild investment, migration/integration, rollout duration and contract-exit delay.

Annual savings equal retired software cost minus new running cost. The monthly calculation includes phased delivery, overlapping running costs, delayed contract exits and investment, producing annual cash flows, 36-month net benefit and payback. Monetary values are EUR, undiscounted and before tax. The sourced industry context and editable planning assumptions are distinguished in the report. Process and software benefits are separate to prevent double counting IT payroll or custom development. Code: `src/lib/software.ts`.

## Production configuration

Run the Dockerfile on Node 24 with Chromium. The authenticated portal requires persistent SQLite storage and a single application replica. Attach a Railway volume at `/data`; `RAILWAY_VOLUME_MOUNT_PATH` selects it automatically. `PORTAL_DATA_DIR` can explicitly override that directory. The portal refuses to create ephemeral account data on Railway without configured storage. Keep the volume when deploying, and include `assessments.sqlite` and its WAL in a consistent backup or use SQLite's backup facilities. The historical Cloudflare configuration does not support this SQLite portal.

Required settings:

| Variable              | Purpose                                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`    | Existing Google OAuth Web application client ID; supplied to the browser at runtime. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` remains a compatibility fallback.             |
| `MICROSOFT_CLIENT_ID` | Entra app `52591f15-648f-4830-a46a-48cb95fc81de`, registered in NDI tenant `3de8d36f-ea18-45fc-bed4-30843c969a17`; supports organizational and personal accounts. |
| `APP_ORIGIN`          | `https://outside-in-assessment-production.up.railway.app`; checked on state-changing requests.                                                                    |
| `NDI_EMAIL_DOMAINS`   | `new-digital-intelligence.com` by default; exact comma-separated Workspace domains eligible for analyst access.                                                   |

The OAuth client's authorized JavaScript origin must include the production HTTPS origin above. Google Identity Services uses its popup credential flow, so no redirect URI or client secret is needed. The server verifies Google signatures, audience, issuer, expiration, verified email and Workspace domain before granting access. Authentication uses opaque, hashed server sessions with Secure/HttpOnly cookies; client-side identity decoding is not authorization. Sessions expire after seven days and disabling an account revokes access immediately.

Google's OAuth audience must allow external clients. Microsoft uses MSAL Browser authorization-code/PKCE with SPA callback `https://outside-in-assessment-production.up.railway.app/auth/microsoft`, requesting only sign-in/profile/email scopes. No Microsoft client secret is needed. The server independently verifies token signature, audience, tenant issuer, expiration and a single-use nonce bound to an HttpOnly browser cookie. The redirect bridge is isolated from the application shell. Shared pages have origin-only referrer and noindex headers; authenticated settings endpoints enforce same-origin requests and access checks.

Optional integrations:

- `ANTHROPIC_API_KEY`: live company research and the assessment assistant. Research is restricted to analysts. The authenticated assistant recomputes figures before explaining them; it cannot edit records or send messages. Browser conversation storage is separated by account.
- `AI_EMPLOYEES_API_TOKEN`: refreshes NDI AI Employee names and demo links from the AI employee master API (`/api/ai-employees`, the system of record); every AI Employee it lists is used, "Concept" ones included. Without it, the bundled public catalogue is used. Mapping lives in `src/data/aiEmployeeMap.ts`; refresh the fallback with `npm run ai-employees:snapshot`.
- `SAVED_RESEARCH_DIR`: research cache directory, defaulting to the Railway volume. Saved research suggestions are shared among analysts only.
- `CHROMIUM_PATH`: browser executable for PDF generation; the Dockerfile sets `/usr/bin/chromium`.
- `GMAIL_USER` / `GMAIL_APP_PASSWORD`: required for the client's **Email me a sign-in link** action and retained for the legacy analyst report-email endpoint. No invitation or report is emailed automatically.

## Validation and code map

```sh
npm ci
npm test
npm run lint
npm run typecheck
npm run build
```

The Railway Docker build runs these checks before release. Tests cover Google role restrictions, email verification/replay/expiry, Microsoft identity isolation, session revocation, analyst-only model downloads, anonymous shared access, per-client settings, link revocation, original versions, concurrent saves, input validation, persistence and software cash flows.

`src/lib/portal/` owns storage, authentication and authorization. `/api/assessments/[id]/pdf` fetches the authorized saved assessment and calculates the report server-side. `src/lib/pdf.ts` renders the temporary internal `/print/[token]` report with Chromium. `src/lib/calc.ts` and `src/data/model-data.json` retain the original spreadsheet-based process model; `src/lib/assistant/` owns the grounded assistant.
