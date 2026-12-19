# Changelog

## v0.13.1

### Quality, Automation Reliability & UI Polish — 4-Style Quota Visualization + Full-Chain 2FA Auto-Selection + Payment Close Popup Fix + Offscreen Window Guard
- **4 Switchable Quota Visualization Styles + Gemini Gradient Label** (`desktop/settings.cjs`, `src/renderer/usage.js`, `src/renderer/styles.css`, `src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/i18n.js`):
  - Upgraded the quota column from 2 combined tracks to **4 switchable styles** (cycle pill right on the table header + 4-way selector in `视图`), defaulting to **A (`grid_2x2` 四格条)**: independent Claude & Gemini `5h` and `周` bars side-by-side (`bars_4` 4独立条 / `rings` 4环仪 / `blocks` 5格块 also one click away, persisted in `settings.json`).
  - Styled the `Gemini` label with the official Gemini multi-stop blue→indigo→violet→teal gradient across both light and dark themes while keeping low/stale semantic colors clearly distinguishable.
- **Family Carpool Workbench Default Tab & Data Integrity Fixes** (`desktop/family-carpool.cjs`, `desktop/profile-probe.cjs`, `desktop/store.cjs`, `desktop/main.cjs`, `src/renderer/index.html`, `src/renderer/renderer.js`):
  - Changed the Family Carpool Workbench default mother filter from `被封 Ultra` to **`可用 Ultra`** (`available_ultra`), excluding inherited `familyRole === "member"` Ultra seats and sorting healthy open mothers first.
  - Fixed `parseFamilyDetailsPage` + `probeMotherStatus` missing `isManager` detection (which previously mis-tagged verified Ultra managers as `"member"` when probing family status).
  - Fixed `handleSaveAccount` + `store.cjs` clamping unknown `familyRemainingSlots` (`null` → `-1` → `0` "已满员") whenever an account was edited.
  - Fixed `closeSingleChildPaymentGuarded` checking `!res.signedIn` instead of `res.status === "not_signed_in"` (eliminating redundant double runs) and added pre-probe auto-login when `autoLogin` is enabled on brand-new profiles without a local Profile directory yet.
  - Fixed `parseTermsPage` English effective date shifting back 1 day in UTC+8 due to `.toISOString()`.
- **Full-Chain 2FA Auto-Selection & Expired-Session Auto-Login Fixes** (`desktop/auto-oauth.cjs`, `desktop/autofill.cjs`, `desktop/autofill-helper.ps1`, `desktop/profile-probe.cjs`):
  - Unified option DOM collection (`collectOptions()`) between `SNAPSHOT_EXPR` and `clickOptionInPage` so off-viewport slid-out Google SPA steps and `aria-hidden` wrappers can no longer shift click indices.
  - Captured and prioritized Google's language-independent `data-challengetype="6"` (TOTP Authenticator) and `"12"` (Recovery Email), skipped `aria-disabled` / `data-challengeunavailable` options, broadened zh/en/ja/tw Authenticator regexes, and added hydration click retry + hidden `更多验证方法` expansion.
  - Enabled automatic `试试其他方式 / Try another way` switching on switchable 2SV pages (`dp`, `pk`, `webauthn`, `az`, `sk`, `skotp`, `wa`, `ipp`, `ootp`) when TOTP/recovery credentials are saved, while strictly preserving immediate `manual_required` guards for CAPTCHA, `iap/qrcode`, `uplevelingstep`, and `idvreenable`.
  - Added `/v3/signin/confirmidentifier` auto-click (`下一步 / Next`) across background OAuth/login, foreground UIA auto-fill, and payment reauth; excluded `securityKeyOtpInputId` (`g.co/sc`) from TOTP inputs; upgraded `autofill-helper.ps1` to capture UIA `Hyperlink` / `ListItem` options and support `msedge.exe` / `brave.exe`.
- **Payment Profile Closing Modal & Independent Popup Flow Hardening** (`desktop/profile-probe.cjs`):
  - Added automatic detection and clicking of Google's pre-popup `验证是您本人（系统会打开一个新窗口供您登录）` modal (`findCloseReauthModalButton`) before waiting for the independent `accounts.google.com` reauth popup.
  - Added `--disable-popup-blocking`, `Page.bringToFront`, and `Emulation.setFocusEmulationEnabled` on both the settings page and independent reauth popup; stopped blocking on `readyState === "interactive"` before `embedded_settings` expands; expanded `parseWipeoutDialogState` to match Google's live Chinese/English active-subscription block text; prevented `parsePaymentProfileDetails` from swallowing `"账号类型"` when country is still hydrating.
- **Root-Fixed Offscreen Browser Window Placement (`-2400,-2400`)** (`desktop/browser.cjs`, `desktop/auto-oauth.cjs`, `desktop/profile-probe.cjs`, `desktop/default-chrome.cjs`, `desktop/main.cjs`):
  - Automatically cleans offscreen `window_placement` / `window_placement_popup` coordinates (`left: -2400, top: -2400`) written by offscreen probe/login sessions immediately upon exit, before every foreground launch (with explicit primary-screen `--window-position` fallback), and during default-browser hot-swap (`copyLoginStateTree`), while preserving legitimate multi-monitor positions.
- **Additional Stability Fixes** (`desktop/profile-probe.cjs`, `desktop/antigravity-switch.cjs`, `desktop/credits-probe.cjs`):
  - Forwarded `edgePath` / `bravePath` across all 6 offscreen probe functions and made `sess.close()` idempotent; switched `antigravity-switch` to a live `getDefaultChromeManager` getter so changing default browser target takes effect without restarting; wrapped `credits-probe` WebSocket handshake inside `try / finally` so connection errors never leak background browser processes.

## v0.13.0

### Major Release — Family Carpool Workbench + Flow & Colab Credits Probe + Wave B Multi-Browser / Tiling / Proxy Failover
- **Full-Screen Family Carpool & Payment-Clean Workbench (`家庭组工作台`)** (`desktop/family-carpool.cjs`, `desktop/profile-probe.cjs`, `desktop/store.cjs`, `desktop/main.cjs`, `src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/styles.css`):
  - Added a dedicated top-level `家庭组工作台` navigation entry in the left sidebar switching the main pane into a full-screen 4-KPI Bento + 2-pane (`44% : 56%`) Mother/Child carpool workspace synced to all 8 pure light/dark themes.
  - **Strict Domain Separation**: Strictly separated `region` (`policies.google.com/terms`, Antigravity eligibility only) from `paymentProfileStatus` + `paymentCountry` (`payments.google.com/gp/w/home/settings` + `one.google.com` `GI6Jdd`, exclusive basis for Google Family eligibility). Accounts with `no_profile` (**无支付资料**) are prioritized first as universal child white-cards that can join any country's Ultra manager directly.
  - **Built-In Payment Closing & 4-Stage Automated Loop**: Supports single-row and batch child payment-profile closing right inside the workbench, with **"子号已有支付资料自动先关闭" enabled by default (`☑`)** and a hard backend safety guardrail (`isPaymentCloseProtected`) that strictly blocks closing the selected mother or any active Ultra/Pro non-member subscription. Automates Stage 1 (child payment close) → Stage 2 (mother family setup, AI Ultra sharing toggle & single-session 1–5 batch invite) → Stage 3 (concurrent child auto-login + direct invitation accept) → Stage 4 (`Free → Google AI Ultra` tier refresh & optional group move) with live step logs and cancellation.
- **Google Flow & Google Colab Credits / CCU Probe** (`desktop/credits-probe.cjs`, `desktop/store.cjs`, `desktop/main.cjs`, `src/renderer/index.html`, `src/renderer/renderer.js`):
  - Single offscreen browser session probing live 2026 endpoints: Google Flow (`flow.google.com/_/AiSandboxAngularFrontend/data/batchexecute?rpcids=nzlxg` + Shadow DOM fallback) and Google Colab (`colab.research.google.com/tun/m/ccu-info?authuser=0` same-origin cookie fetch).
  - Added single-account `测积分` action and Flow/Colab rows in the macOS Quick-Look Inspector, a `批量测 Flow / Colab 积分` concurrent modal, toggleable table micro-badges, plus `Flow / Colab` filter and sort options.
- **Wave B — Multi-Browser Engines, Edge/Brave Hot-Swap, Grid Window Tiling & Proxy Auto-Failover** (`desktop/browser.cjs`, `desktop/default-chrome.cjs`, `desktop/window-tiler.cjs`, `desktop/wave-a.cjs`, `desktop/settings.cjs`):
  - Extended isolated browser engine support to **Microsoft Edge** (`--edge`) and **Brave** (`--brave`) alongside Chrome and ShardX 158, and extended lossless atomic `.__chromedeck_origin__` default-browser hot-swap to Edge & Brave with a banner/settings target switcher.
  - Added Win32 **Grid Window Tiling** (`⊞ 平铺` / `置前` / `最小化`) scoped strictly to workspace isolated browser windows inside `Screen.WorkingArea`.
  - Added **One-Click Proxy Failover** (`代理一键故障转移`) with live connectivity scanning, dry-run preview table, and automatic same-country / AGY-clean / lowest-load replacement planning.

## v0.12.5

### UI Polish & Bugfix — Bento Icon Dropdown Popovers + Verify Queue Overflow Fix + Unified Tinted Dialogs
- **Root-Fixed Verify Queue & Dialog Horizontal Clipping** (`src/renderer/styles.css`):
  - Scoped main-table `min-width: 960px` strictly to `.table-scroll > table`, allowed `.dialog-header .view-count` subtitles to wrap naturally, and constrained `.vq-enqueue-group select` / `.vq-concurrency-select` widths so `#verify-queue-dialog` and all secondary `<dialog>` modals never clip horizontally.
- **Grouped Bento Icon Popover Menus** (`src/renderer/index.html`, `src/renderer/styles.css`):
  - Rebuilt the `批量工具 ▾` dropdown into a 2-column categorized Bento command popover (`授权与登录` / `检测与分类` / `维护与清理`) with color-coded `28×28` SVG icon tiles, tinted popover header bar, and crisp single-line subtitles.
  - Upgraded `导入 / 数据 ▾`, `筛选 ▾`, `视图 ▾`, and bottom Dock dropups with matching tinted headers, color-coded icon badges, compact 2-column CSV template shortcuts, and smooth popover entry motion.
- **Unified Theme-Linked Secondary `<dialog>` Styling** (`src/renderer/styles.css`):
  - Aligned all secondary dialogs (Verify Queue, Proxy Pool, Settings, Batch OAuth/RT/Probe, Import/Export, Antigravity Switch, Trash) with `v0.12.4`'s theme-synced pastel/jewel headers, elevated surface cards, clean backdrop blur, and macOS-style arrow-free thin scrollbars.

## v0.12.4

### Visual Craft Upgrade — Pure Light & Pure Dark Color-Blocked Bento (`四色 Bento` + `翡翠暖卡` + `曜石四彩` / `松林翡翠`)
- **Strict Light / Dark Separation (Zero Black-on-White Mixing)** (`src/renderer/styles.css`, `src/renderer/floating.css`, `desktop/main.cjs`):
  - Light themes stay purely light throughout with distinct two-tone cool/warm tinted sidebars (`#E1E8F5` Cool Mist for default `四色 Bento`, `#DDECE7` Sage Jade for `翡翠暖卡`) paired with solid saturated active navigation capsules (`#2563EB` / `#0F766E`).
  - Dark themes (`曜石四彩`, `星幕紫晶`, `松林翡翠`) stay purely dark throughout with deep jewel-toned Bento cards, glowing active navigation pills, and matching dark-tinted modal headers.
- **4-Color Tinted Bento KPI Strip** (`src/renderer/index.html`, `src/renderer/styles.css`):
  - Upgraded the 4 metric tiles into color-blocked Bento cards with saturated 3.5px left accent strips, solid SVG icon badges, gentle pastel/jewel fills (Sky Blue / Mint Green / Lavender Violet / Warm Apricot on default; Jade / Gold / Cobalt / Coral on `翡翠暖卡` & `松林翡翠`), and high-contrast colored numerals.
- **Higher-Contrast Table Scanning & Dual-Tone Quota Tracks** (`src/renderer/renderer.js`, `src/renderer/usage.js`, `src/renderer/styles.css`):
  - Upgraded status indicators to refined semantic soft capsules (`实测可用` emerald, `待核对` amber, `待二验` violet, `已封号` rose), added matching deterministic colored group dots across both sidebar folders and table group tags, highlighted `2FA` chips & `打开` buttons with theme-matched tints, and split quota bars into warm orange (`Claude`) vs sapphire-violet (`Gemini`).
- **Color-Accented macOS Quick-Look Popup** (`src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/styles.css`):
  - Added theme-matched pastel/jewel macOS titlebars with an inline semantic status pill, color-coded quick-action buttons (`验证反重力`, `测 RT 额度`, `切号 AG`), and semantic status/tier capsules inside the System Settings inset card.

## v0.12.3

### UI Craft Upgrade — Apple Sequoia / Bento Card Workspace + macOS Quick-Look Modal + Frameless Window
- **Frameless Integrated Titlebar** (`desktop/main.cjs`, `src/renderer/styles.css`):
  - Replaced the legacy Windows title bar with Electron `titleBarStyle: "hidden"` + transparent native `titleBarOverlay`, extending the sidebar cleanly to the top window edge and dynamically syncing native min/max/close icon colors across all light & dark themes.
- **Apple Sequoia / Bento Warm Card Aesthetic (`温润白卡` + `精密暗夜`)** (`src/renderer/styles.css`, `src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/floating.css`):
  - Eliminated the cold blue-purple wash in favor of a calm pearl-gray canvas (`#F2F3F6`) with crisp elevated pure-white cards (`#FFFFFF`), tactile micro-shadows, and a refined Royal Blue (`#1D4ED8`) focal CTA; synced `obsidian` (`精密暗夜`) to Linear/macOS dark obsidian (`#0B0D12`) with crisp high-contrast white CTAs.
  - Added 4 ultra-slim clickable **Bento Metric Tiles** (62px height, crisp 20px tabular numerals) for instant overview of Total Assets, RT Health, Active Windows, and Review/Banned counts.
- **Zero-Noise Optically Aligned Two-Line Table** (`src/renderer/usage.js`, `src/renderer/renderer.js`, `src/renderer/styles.css`):
  - Removed competing rainbow avatar dots, blue `2FA` / `打开` boxes, and noisy blue `已导AGY` pills; folded inline notes onto the email row and enforced strict single-line non-wrapping metadata so dates never orphan onto a 3rd line.
  - Rebuilt the quota column into ultra-clean **2-line horizontal tracks** (`Claude` / `Gemini`, `4px` bars with `5h` & `周` tabular percentages and hover-revealed `用量` + `⟳` refresh micro-tools), locking all 4 data columns to identical 2-line rhythm.
- **macOS Quick-Look Account Popup Modal** (`src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/styles.css`):
  - Replaced the right-side slide-over drawer with a centered **macOS-style Quick-Look Popup** featuring authentic functional traffic-light controls (Close / Pop-out Floating Helper / Full Edit), grouped inset System Settings cards for quick actions, credentials, metadata, and notes, and click-outside / `Esc` dismissal.

## v0.12.2

### Visual Polish — Atmospheric Aurora Glass (`Gemini 流光雾面玻璃`)
- **Fixed Ambient Aurora Canvas + Frosted Glass Framing** (`src/renderer/styles.css`, `src/renderer/floating.css`):
  - Added a GPU-static multi-stop ambient aurora mesh (`body::before`) with gentle periwinkle-blue, lavender-violet, and whisper-rose corner glow around a luminous cool-porcelain center (`Gemini 流光`), paired with a matching deep nebula glass dark mode (`Gemini 极夜`) and bespoke aurora palettes across all 8 preset themes (`青岚极光`, `落日拿铁`, `星云鸢尾`, `朝霞樱雾`, `北极星幕`, `松林微光`).
  - Lifted the account workspace (`.sheet`), sidebar (`.sidebar`), inline metrics capsule, popovers, right-side Account Inspector Drawer, and bottom Floating Batch Dock onto frosted translucent glass layers (`backdrop-filter: blur(18–22px)`) with crisp specular top highlights and soft cool atmospheric shadows — while keeping zero per-row `backdrop-filter` so 1,000+ account scrolling stays 60 FPS smooth.
- **Focal Gemini Micro-Gradients & Refined Table Lustre** (`src/renderer/styles.css`, `src/renderer/renderer.js`, `src/renderer/index.html`, `src/renderer/i18n.js`):
  - Upgraded primary focal CTAs (`+ 新增账号`, `导出 / AGY`, Inspector primary CTA, floating window fill buttons) and active sidebar navigation items to subtle Gemini blue→indigo→violet gradients, with custom accent override synchronization.
  - Added gentle hover row gradient wash, ice-tinted `打开` & `2FA` micro-pills, gradient `Ultra` / `Pro` tier badges, and dual-stop gradient quota progress bars while preserving `v0.12.1`'s clean 2-layer header, 6-column 2-line layout, and full WCAG AA contrast.

## v0.12.1

### Complete UI Redesign — Obsidian Prism × Gemini Aesthetic
- **90/10 Neutral Restraint & Prism × Gemini Color System** (`src/renderer/styles.css`, `src/renderer/floating.css`):
  - Re-tuned all 8 preset themes around Obsidian Prism's tonal elevation and Google Gemini's signature light (`#FFFFFF` / `#F0F4F9` / `#0B57D0` / `#D3E3FD`) and dark (`#131314` / `#1E1F20` / `#A8C7FA` / `#E3E3E3`) color ladders, eliminating glare and oversaturated visual clutter.
  - Replaced scattered Emoji UI chrome with consistent 1.8px stroke monochrome SVG icons across sidebar, toolbar, and floating window.
- **2-Layer Flush Workspace Header (Reclaims 250px+ Viewport)** (`src/renderer/index.html`, `src/renderer/renderer.js`):
  - Replaced the 4 bulky KPI cards with a calm single-line clickable inline metric strip inside the 52px header bar, pared top actions down to 4 clean triggers, and unified all 9 filter dimensions into a structured **Filter Popover (`筛选`)** with dismissible active filter chips.
  - Consolidated automation & display toggles (auto-quota 8m, floating window, auto-fill, compact density, column visibility, trash) into a single **View Popover (`视图`)**.
- **Serene Collapsible Sidebar (`Ctrl+\`) & Searchable Groups**:
  - Streamlined top navigation to 5 core views + collapsible **细分视图** and **标签** sections, removed rainbow dots and the permanently pinned 8-ball theme card (moved into a compact footer Theme & Language popover), doubling visible vertical room for custom account groups and adding an instant inline group filter when >6 groups exist.
- **Zero-Clutter 6-Column Two-Line Table**:
  - Eliminated badge fatigue and duplicate status pills via a unified single status dot + clean text + borderless metadata (`地区 · 分组 · 家庭组 · 付款 · 日期`), showing pills only for paid tiers (`Ultra` / `Pro`), active runtime/system states, and actionable verification blockers.
  - Removed box-in-box borders around proxy cells, quota cells (`src/renderer/usage.js`), and credential strips; pared resting row actions to `打开/关闭`, `切号`, and `···` overflow menu, doubling visible rows per screen (~58px comfortable / ~44px compact).
- **Right-Side Slide-Over Account Inspector & Bottom Floating Batch Dock**:
  - Clicking any account row smoothly slides in a 382px right-side **Account Inspector Drawer** with 1-click actions, credential copies, full metadata, notes editor, and maintenance tools without losing table context (`Esc` to close).
  - Replaced the 16-button inline selection wall with a centered bottom **Floating Batch Dock** grouping all 16 batch operations into 3 crisp drop-up menus + direct `导出 / AGY` and `删除` actions with zero table layout shift.

## v0.12.0

### Performance Overhaul (1,000+ Accounts Smooth Operation)
- **Materialized `latest_quotas` Table & Auto-Compaction** (`desktop/store.cjs`):
  - Replaced full-table `ROW_NUMBER()` scans over `quota_snapshots` with an indexed `latest_quotas` table maintained incrementally on every write (guarded against out-of-order historical imports) and cleaned up automatically on account deletion.
  - Caps `quota_snapshots` history at the latest 30 entries per `(account_id, quota_group)` and performs an idempotent one-time prune + `VACUUM` on startup for legacy bloated databases (benchmark on 1,038 accounts: SQLite size **57.95 MB → 10.56 MB**, `usageOverview()` **2,390 ms → 4.3 ms**).
- **Environment Probe Cache & Non-Blocking Profile Scanner** (`desktop/main.cjs`, `desktop/browser.cjs`):
  - Added 60-second stale-while-revalidate caching (with instant mutation invalidation) for `defaultChrome`, `antigravityEnv`, and `shardxRuntime` probes in `workspace_data`, removing ~2.3s of synchronous `powershell.exe` / `reg.exe` / `tasklist` freezes on every refresh.
  - Added chunked async `browser.runningProfilesAsync()` via `fs.promises` (22 ms non-blocking across 1,026 profile directories).
- **Paginated Table & Renderer Optimizations** (`src/renderer/`):
  - Added table pagination (`50 / 100 / 200 / 500 / 全部显示`, default `100` rows/page, persisted via `localStorage`), cutting rendered DOM nodes by ~10× on 1,000+ account workspaces.
  - Header checkbox toggles the current page cleanly without rebuilding the DOM, paired with an inline **全选全部筛选结果 (N)** button in the batch selection bar.
  - Collapsed 20+ separate `.filter()` passes in `renderNavigation()` into a single loop, switched `findPoolEntry()` to an O(1) `Map`, added early exit for empty search queries, coalesced concurrent `loadWorkspace()` calls with 350 ms debounced background refreshes, and paused TOTP/running-state timers while hidden.

### New Features
- **One-Click Conditional Proxy Reclaim & Load Balancing** (`desktop/wave-a.cjs`, `desktop/main.cjs`, `src/renderer/`):
  - Filter & reclaim bound proxies in one click by condition (banned/restricted, sold/custom group, zero weekly quota excluding unprobed or already-reset snapshots) with dry-run preview and before/after average node load telemetry, plus direct **解绑代理** in the batch selection bar.
- **Dedup-Aware Batch Import + Drag-and-Drop + Batch Focus**:
  - Supports dragging and dropping `.txt` / `.csv` files directly into the batch import modal, detects internal duplicates and existing accounts (with Gmail dot normalization), and offers post-import one-click **选中本次全新导入** / **选中本次全部** / **仅筛选查看本次批次** actions.
- **Zero-Dependency Batch Email / List Filter (`.xlsx` / `.csv` / `.txt`)**:
  - Paste multi-line emails or drop `.xlsx` / `.csv` / `.txt` spreadsheets (parsed natively via built-in `zlib` + OOXML reader without third-party dependencies) to match against existing accounts, filter or bulk-select hits, and copy unmatched emails.
  - Pasting 2+ emails into the main search bar automatically launches the batch list filter.
- **Host-Level AGY Used-IP Anti-Reuse Guard** (`desktop/proxy-pool.cjs`, `desktop/batch-import.cjs`):
  - Tracks exported AGY proxy hosts (`usedHosts` ledger across all ports so switching HTTP/SOCKS5 ports on the same IP is caught) to prevent upstream duplicate-IP rejections.
  - Always allows same-account re-export, deduplicates within the same export batch, offers optional automatic swap to clean proxies and optional host marking on pure proxy list exports (`proxies-*.txt`), while never restricting normal browser nurturing (`养号`).
  - Proxy pool modal supports filtering by AGY usage status, releasing individual/batch host locks, and bulk importing historical used IPs.
- **Auto-OAuth / Auto-Login Polish** (`desktop/auto-oauth.cjs`):
  - Expanded alternative verification link matcher to cover `更多验证方法` / `more ways to verify`.

## v0.11.1

### Highlights & Fixes
- **Antigravity 2.0+ Native Credential Switch & Hot-Switch** (`desktop/antigravity-switch.cjs`):
  - Directly writes and readback-verifies Windows Credential Manager `gemini:antigravity` via zero-dependency Win32 `advapi32.dll` (`CredWriteW`/`CredReadW`) with 2560B size guard, synced atomically with `~/.gemini/jetski-standalone-oauth-token` (plus existing `antigravity/` & `antigravity-cli/` token files) and `%APPDATA%\Antigravity\app_storage.json` (`agy.onboarding.lastLoginUsername` to eliminate ToS prompts).
  - **Default Hot-Switch (Zero Restart)**: While Antigravity is running, writes credentials → restarts only the `language_server` subprocess → re-asserts credentials to prevent stale writeback, keeping the main window and open chats intact (~1.5–2s reload).
  - **Row `切号` Button + Switch-Only / Switch-and-Launch Modes**: Exposed `切号` directly on every account row (next to `打开`), with side-by-side **Switch Only (No Launch)** and **Hot-Switch / Switch & Launch** actions in the modal + 1-click right-click menu items.
  - **Antigravity 2.0 Isolated Multi-Instance & Reverse RT Import**: Added `AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1` + isolated `USERPROFILE` + `--user-data-dir` multi-instance support for Antigravity 2.0+, live active-account detection from `gemini:antigravity`, and reverse RT import for both 2.0 and 1.x.
  - **Antigravity 1.x `state.vscdb` Alignment**: Added `authStateWithContextSentinelKey`, `antigravityUnifiedStateSync.userStatus`, `cloudcode.userState`, `antigravityOnboarding`, `busy_timeout = 2000`, and stale `jetskiStateSync.agentManagerInitState` cleanup.
- **Default Chrome Verification & System Default Browser Detection** (`desktop/default-chrome.cjs`):
  - Detects the actual Windows `UserChoice` default browser (e.g., Edge / Chrome / Brave / ego) and warns clearly on the banner & dialog when Windows' system default browser is not Chrome (with a 1-click shortcut to Windows Default Apps settings).
  - Added **Open Chrome to Verify** directly on the Default Chrome banner to open `myaccount.google.com` in system Chrome immediately, and excludes stale `Device Bound Sessions` / `Cookies-journal` files during login-state sync.

## v0.11.0

### New Features
- **One-Click "Set as Default Chrome Data / Lossless Restore"** (`desktop/default-chrome.cjs`): Atomically backs up `%LOCALAPPDATA%\Google\Chrome\User Data` on first swap (never overwriting the original backup), migrates `Local State` + essential login state in ~1–2s (skipping cache bloat), supports optional write-back of new cookies, and displays a persistent top banner for 100% lossless restoration.
- **Integrated Antigravity Account Switcher & Multi-Instance Launcher** (`desktop/antigravity-switch.cjs`): Auto-detects Antigravity 1.x (`state.vscdb` zero-dependency Protobuf injection with 3-slot rolling backup, live token refresh, `--user-data-dir` multi-instance launch, and reverse RT import) as well as Antigravity 2.0 (seamless default-Chrome-linked sign-in).
- **Cross-PC Encrypted Workspace Backup (`.cdeck`)** (`desktop/backup-cdeck.cjs`): Password-derived `scrypt` + `AES-256-GCM` authenticated archive bundling accounts, quotas, passwords, 2FA secrets, RTs, proxy pool, and settings — re-encrypts cleanly under target machine Windows DPAPI on merge or replace restore.
- **Bilingual Live UI (`zh-CN` / `en-US`) & Minimal Generic Mode**: Instant one-click `中/EN` switcher across main workspace and floating window (`src/renderer/i18n.js`), plus a Minimal Generic Mode toggle in Settings to hide vertical modules for pure Chrome multi-profile users.
- **OAuth JSON Import & Connectivity Probe + External Extension Manager**: One-click import of Google Cloud `client_secret_*.json` (or `.env`), live endpoint verification, collapsible setup guide, and folder/ZIP external Chrome extension mounter (`data/extensions/`) with local privacy audit card.
- **Background Auto Browser Login (`login_only`)**: Silently log RT-imported accounts into their isolated Chrome/ShardX profiles offscreen without modifying stored RTs.
- **Multi-Round Verification State Machine & Stale Quota Grayout**: Separates 1st / 2nd / 3rd verification rounds (`待一验` / `待二验` / `待三验`) with Cloud Shell terminal detection, grays out historical quota snapshots (`旧记录`) when accounts require verification or are restricted, and prioritizes `ineligibleCode` above basic Gemini-only buckets.
- **Payments Profile Details & Auto-Close + Lightweight GitHub Update Checker**: Automated payments `reauthprompt` verification, full payments profile details extraction, single/batch auto-close payments profile, and optional GitHub Release update notification.
- **Default Theme & UX Polish**: New installs now default to **Cobalt (`钴蓝工坊`)**, with direct topbar **Batch Import** access and a dual-tab switcher inside the **Add Account** modal.

### Bug Fixes
- **Fixed [#1](https://github.com/QingMU-9917/ChromeDeck/issues/1)**: Closing the main window with `minimizeToTray` disabled left a zombie tray process where double-clicking `ChromeDeck.exe` or clicking tray "Show Main Window" failed to reopen the window. `window-all-closed` now respects `minimizeToTray`, and both `second-instance` and tray clicks now invoke `showOrCreateMainWindow()` to restore or recreate the window reliably.
- **Fixed Win32 Floating Window Collapse**: Temporarily toggles `setResizable(true)` + `setMinimumSize` around `setBounds()` in `desktop/floating.cjs` so Windows DWM collapses the floating panel cleanly to 46px without leaving a blank frame, and persists compact state.
- **Fixed Autofill / Auto-OAuth URL Query False Positives**: Strips query parameters before matching URL patterns, eliminating false 2FA hits on `%2Fauth` / `%2Faccounts` and false logged-in hits on `?continue=myaccount...`.

## v0.10.0

### Highlights
- **Safe Email Rename**: Unlock and fix mistyped account emails while preserving UUID-bound Chrome Profiles, encrypted secrets, RT vault records, and quota history.
- **Full Colon Delimiter & RT Co-Import**: Added `:` / `：` / `::` support across batch card import and RT import (protecting `otpauth://` URIs, passwords containing colons/commas, and `--` inside refresh tokens), CSV optional `RT` column, AGY JSON paste, and inline RT field in the account editor.
- **Automatic RT Ownership Verification & One-Click Repair**: Verify each imported/saved RT's true Google email via OAuth userinfo before binding, blocking mismatched/revoked tokens and providing one-click reassignment or email correction.
- **Desktop UX Overhaul**: Decluttered topbar menus, floating Toast stack, non-blocking background task capsule with desktop notifications, Shift range selection, 16-item row context menu, inline double-click note editing, clickable column sorting, compact density mode, hideable columns, `Ctrl+K` command palette, system tray mode, 7-day DPAPI-encrypted trash undo, and searchable floating quick-switcher.
- **Open-Source Release Hardening**: Moved OAuth Client ID/Secret to DPAPI UI settings + environment variables (`CAW_OAUTH_CLIENT_ID` / `CAW_OAUTH_CLIENT_SECRET`), removed bundled third-party extension in favor of external on-demand loading, removed legacy Tauri/Rust artifacts, and added GitHub Actions CI/Release workflows.
