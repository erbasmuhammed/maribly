# UX polish and invitation lockdown

## Changes by page
- All workspace pages: grouped desktop icon rail with hover labels/pinning, mobile bottom navigation/drawer, contextual header, global search, theme controls and replayable five-step tour/shortcut help. Cached fetching, consistent labels, colour legends, focus rings and reduced-motion support.
- Dashboard: lightweight SVG ship replaces live 3D hero; clicking opens Architecture. Existing statistics and pipeline calculations are unchanged.
- Feed: collapsible remembered tree and tablet drawer, component breadcrumbs, single-line primary toolbar, secondary actions menu, filter popover/chips, progressive cards, relative dates, evidence expansion, deep-linked resizable reader, Back navigation, j/k selection and next-detail prefetch. Read/star/save operations have optimistic presentation, rollback and Undo.
- Model gaps: review cards replace the wide findings table; unreviewed-only default, progress, collapsed evidence, Accept/Reject/Unsure, bulk selection and Undo; j/k/a/r/u/e/o shortcuts. Direct-only methodology and context tab remain intact.
- Report detail: shared fast-review tab, plain comparison labels and consistent legend; potentially affected paths remain context. Full report navigation still works.
- Architecture: real interactive 3D scene stays browser-only on this page; existing scene functionality remains intact.
- Knowledge base, reports list/new report, Sources and Export: shared navigation/theme/spacing improvements only; business behavior and exported underlying novelty values remain unchanged.
- Sign-in: no setup/signup form; password, magic-link and forgot-password only. Unknown-email magic links use shouldCreateUser:false and neutral copy.
- Users: owner invitations show seven-day expiry and revoke action. Server auth-user trigger requires an unused active invitation; confirmation guard checks expiry/revocation. Password recovery/invitation links lead to a password-setting page.

## Checks
- Automatic build/typecheck: passed after resolving navigation syntax and review tuple typing.
- Vitest: all three suites, nine tests passed.
- Browser: Dashboard, Feed, Model gaps, Architecture, KB, Reports, New report, Sources, Users, Export and Auth checked at 1280, 1440 and 768 pixels; no document overflow or runtime errors observed. Mobile Feed checked at 390 pixels with no overflow.
- Verified split reader/deep link, keyboard selection, Back, Filters, component feed drawer, shortcut dialog and Architecture canvas.
- Anonymous direct API signup with a unique unknown email was rejected (500/database trigger); no user returned.
- Unknown-email magic-link form displayed the neutral message; database count remained one user and zero test users afterward. No account was created.
- Real invitation delivery, invitation acceptance, destructive review writes and email recovery were not exercised end-to-end against real accounts; lifecycle enforcement was inspected. Full automated AA contrast certification was not performed.