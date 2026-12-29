---
description: Project-specific safety, privacy, and verification guardrails for หอพักบ้านพุทธรักษา เชียงใหม่.
---

# หอพักบ้านพุทธรักษา เชียงใหม่ (Dorm Contract System) — Workspace Rules

1. **Zero Secrets & Zero Customer PII:** Never commit, print, or embed real `API_KEY`, `BOTNOI_WEBHOOK_SECRET`, `SESSION_HMAC_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, admin passwords, service-account JSONs, or real tenant PII (National IDs, names, phones, emails, ID card images, live chat transcripts) in workspace files, diagrams (`.mmd`/Miro), reports, or docs. Always use `<SECRET>` / Script Properties placeholders and synthetic specimen test fixtures (`SAMPLE - IS 662110063 TEST ONLY`, mod-11 synthetic IDs such as `1100700123455`).
2. **Protect Live Botnoi Production Channels & Credits:**
   - Operate only on target bot **หอพักบ้านพุทธรักษา เชียงใหม่** (`<BOT_ID>` on `console.botnoi.ai`, `v6.46.0`) unless explicitly instructed otherwise.
   - **Never** modify, reset, or disconnect Botnoi `/channels` (connected channels: `LINE OA`, `WebChat`).
   - **Never** click credit-consuming actions (`Test bot` / `Test 5 Credits`, `5 credits / 1 message set`) or execute live `RUN API` write calls (`botnoiCreateContract`) without explicit user approval.
3. **Backend Verification Gate:** After any edit to `gas/` or `web/src/services/apiClient.ts`, run and confirm 100% pass before deploying a new version:
   - `node --test gas/tests/gasLogic.test.mjs`
   - `node docs/is-evaluation/integration-test-runner.mjs` (Target: Data Accuracy >= 95%, Process Success >= 90%)
   - In `web/`: `npm.cmd test -- --run` and `npm.cmd run build`
4. **PDPA & Data Store E2E Cleanup Hygiene:**
   - All synthetic evaluation records MUST carry `is_test_data = true` (never modify or delete records with `is_test_data = false`).
   - When cleaning up E2E test runs in Google Sheets (`Contracts`) and Private Google Drive (`ID_Cards_Private`), execute `purgeTestDataAdmin` (`forceAllTestData: true` at end of evaluation, or scheduled 30-day retention trigger) and verify proof is logged in `TestPurgeLog` and `AuditLogs` with `0` formula/KPI errors.
   - Never change Private Drive sharing permissions away from `DriveApp.Access.PRIVATE` + `Permission.NONE`.
   - Always mask Thai National IDs (`1-XXXX-XXXXX-12-3`) in list payloads, dashboards, and public status endpoints.
5. **Botnoi v6.46.0 Architecture & Omnichannel Policy:**
   - Use Unified `AI_*` agents (`AI_Dorm_Info`, `AI_Contract`, `AI_Contract_Status`, `AI_Handoff_Admin`) with `Collect Historical Messages To Parameter` stored in Global Parameter **`contract_hist`** (`Type: JSON · Can Overwrite`, initial value `{"init":true}`) and reset-before-entry (`<!<<contract_hist>>|null!>`, `<!<<last_image_url>>|null!>`, `<!<<handoff_reason>>|null!>`) — never `DL_*` slot capture for `API_*` writes.
   - Route `mp_image` directly to `AI_Contract` (no history reset, no `last_image_url` overwrite macro); inside `AI_Contract`, read mid-flow `<<p_image_url>>` with the jump-to-step-13 rule and output a **plain-text summary (no Markdown `**` bold)** so both structured and prose slots extract cleanly.
   - Append `&fmt=json` on all `API_*` endpoints (`API_List_Rooms`, `API_Check_Status`, `API_Create_Contract`) so responses stay pure UTF-8 JSON (never `line_payload` or `response_type: "object"`).
   - Keep the API POST body key **`"contract_history": "<<contract_hist>>"`** as the **last key** in flat UTF-8 `POST` JSON payloads and keep `parseLooseJsonBody_()` + `cleanBotnoiParam_()` + turn-boundary slicing + prose/standalone fallback extraction active in GAS.
   - Keep `Auto-match user language (TH/EN)` and anti-greeting mid-flow rules active across all `AI_*` agents; keep all button labels `<= 20` characters.
   - Keep approved dormitory room pricing and rules authoritative in Google Sheets (`Rooms` / `DormSettings`) and synced with Botnoi Global Parameter `Dorm_info` (`Fixed · JSON`); never ingest confidential tenant records or secrets into public JSON parameters or RAG.
