# Shared catalog publishing

Settings exposes this protected area only after Kayfa's publishing backend confirms the source account's current `catalogPublisher` role. Source publishers can manage shared flashcards and media; they cannot administer Watch or access learner records.

Choose an owned deck or shared preset explicitly, review the content-only projection, then Save draft → Preview → Publish. Personal notes, schedules, grades, captures and account fields never enter the shared draft. Existing decks/presets are not modified or automatically published. Drafts retain stable deck/card IDs, and publish uses version checks and idempotent operation IDs.

Set `VITE_CONTENT_PUBLISHING_URL` only after the Kayfa backend's separate publishing identity, exact CORS origins and source rules are reviewed and configured. Unconfigured access fails closed. This repository does not contain the live Firestore rules; no rule deployment or production grant is included.

The UI is a local implementation of Kayfa's publishing contract, not an iframe or a dynamically synchronized screen package. Keep the contract and intentional parity changes aligned with Kayfa's `docs/cf07-content-publishing.md`.

Preparation uses fresh, complete server reads. Owned-deck reads preserve historical storage precedence without normalization writes; central presets load in pages of 50, with bundled presets labelled separately. Missing, cached, pending or malformed records are errors, never confirmed empty decks. Retry retains the selection. Account changes and superseding requests invalidate obsolete results.

The current catalog cannot preserve newer grammar tables, lesson/section tags, Balagha, manual/scripture categories, immersion definitions or other unsupported learning fields. Any such content blocks the whole selection with card-specific guidance. Empty optional tags/tables do not block supported grammar. Choose compatible content or prepare a supported draft manually; there is no automatic downgrade or partial publication.

Refreshed against source `7b5bfec` and Kayfa `bf451dd`. New source grammar/import/review/navigation behavior remains intact. Run `node --experimental-test-module-mocks --test *.test.js publishing/*.test.js tests/*.test.js` and `npm run build`. Set `KAYFA_CHECKOUT` to the companion checkout to include the cross-app catalog contract comparison (otherwise that test explicitly skips).

Verification includes complete-source reads, account/request isolation, current contract limits, both real apps' publish/copy/update flow, media, role/revocation boundaries, lost acknowledgements and 100–200% text with web rotation and Android keyboard/Back. Detailed screenshots and logs remain separate. Production IAM, exact CORS/configuration and live source-rule review remain release requirements; other experience editors remain follow-up work.
