# Goal Status Report
<!-- Last reviewed: 2026-06-14 -->
<!-- Branch: claycurry/--virtualize -->
<!-- RFC: Goal - Static Virtual Dom -->

## Delta (since last review)
- New: 19 findings
- Resolved: 17 findings (S1, S2, S3, S4, S5, S6, S7, S8, S9, S10, S11, S12, S13, S14, S15, S16, S17)
- Unchanged: 2 findings (S18, S19)

---

## Stale / Contradictory Information

### RFC vs. Code Divergence

**S1. Data model mismatch — ElementLayout vs. LayoutNode/StaticRect** — ✅ RESOLVED
- RFC updated: `VirtualNode`, `StaticRect`, `LayoutNode`, `LayoutProfile` replaced with single `ElementLayout` interface matching the code. Code updated: `ElementLayout` now includes `index`, `parent`, and `children` fields. Tree built during browser evaluation.

**S2. Output format mismatch — JS global vs. JSON files** — ✅ RESOLVED
- RFC Phase 2 already updated to use `virtual/<name>.js` async scripts setting `window.__SPEC_LAYOUT__` (flat array of `ElementLayout`). No JSON file or fragment references remain. Resolved alongside S13.

**S3. DOM transform not implemented** — ✅ RESOLVED (subsumed by S7)
- Not a contradiction; the container replacement is intended Phase 2 behavior, pending implementation alongside the runtime engine (Phases 3–4). Tracked under S7. Updated description: RFC Phase 2 now uses `data-layout` (not `data-layout-index`/`data-fragment-index`), consistent with S6 (fragments removed) and S13 (JS script format).

**S4. XPath not captured** — ✅ RESOLVED
- `ElementLayout` now includes `xpath` field. `evaluateLayout` computes XPath for every element via recursive `getXPath`. RFC "Element Layout" section documents the field. Tests verify xpath is present and well-formed. Resolved alongside S1.

**S5. No parent-child tree structure** — ✅ RESOLVED
- `ElementLayout` now includes `index`, `parent` (integer index or null), and `children` (integer index array). Tree built in `evaluateLayout`. Tests verify bidirectional consistency.

**S6. No fragment model** — ✅ RESOLVED
- Fragment concept removed from RFC. Design is flat per-element: every element in the layout index is independently mountable. No pre-chunked fragments, no fragment index, no fragment files.

**S7. Phases 2–4 not implemented** — ✅ RESOLVED
- Phase 1: layout extraction with `ElementLayout` tree.
- Phase 2: `transformForVirtualization` empties `#spec-container`, adds `data-layout`, embeds outerHTML in layout JS as `{ html, elements }`, injects runtime script inline.
- Phase 3: `js/virtualize-runtime.js` builds anchor index (O(1)), sorted-by-Y index, and `queryRange` (O(log n + k)). rAF-throttled scroll/resize listeners.
- Phase 4: Mount/unmount with position-aware insertion (`insertBefore`), height-preserving spacers, ancestor chain mounting, `hashchange` anchor navigation with pre-mount.

**S8. No runtime script exists** — ✅ RESOLVED
- `js/virtualize-runtime.js` is the runtime engine. Injected inline by `transformForVirtualization`. Exposes `window.__VIRTUALIZE_ENGINE__` with `queryRange`, `anchorIndex`, `navigateToAnchor`, `updateVisibleSet`.

**S9. No spatial index** — ✅ RESOLVED
- Anchor lookup: `Map<string, number>` built in one pass, O(1).
- Vertical range query: sorted array + binary search, O(log n + k).
- Node lookup: direct array index, O(1).

**S10. No anchor navigation handling** — ✅ RESOLVED
- `hashchange` listener resolves target from `anchorIndex`, mounts ±1 viewport around target via `queryRange`, calls `scrollIntoView`. Initial `location.hash` handled on activation.

**S11. CLI description is misleading** — ✅ RESOLVED
- Updated to: "Virtualize the spec-container subtree: extract layout geometry, embed content in an async script, and mount elements on demand at runtime".

**S12. Watch mode has structural bug** — ✅ RESOLVED
- Duplicate `virtualize()` call removed from watch block by user.

### Intra-RFC Contradictions

**S13. Layout index format contradiction** — ✅ RESOLVED
- Phase 2 updated to use `virtual/<name>.js` async scripts, matching Phase 1 and the implementation. JSON references removed.

**S14. Redundant introduction** — ✅ RESOLVED
- Collapsed to a 3-line abstract. All mechanism details now live in Core Design, Goals, and Phase sections.

### Stale Stubs

**S15. "stub — not yet implemented" log** — ✅ RESOLVED
- Stale log already removed from `src/virtualize.ts`.

### Open Questions Decay

**S16. Q1 partially answered** — ✅ RESOLVED
- Q1 marked resolved in RFC. Fragment Model section removed. All fragment references updated to per-element language throughout the RFC.

**S17. Q5 implicitly answered** — ✅ RESOLVED
- The layout index is regenerated every build. Id-less elements are never anchor targets, so positional identity within a single build is sufficient. Q5 marked resolved in RFC.

**S18. Q6 answered by implementation** — "Should layout profiles be embedded into the HTML or streamed as separate assets?" — ✅ RESOLVED: **Separate async JS file.**

The implementation in `src/virtualize.ts` delivers layout data as an external JavaScript asset rather than embedding it in the HTML. The pipeline works as follows:

1. **Extraction** (`extractLayoutFromAll`, line 161): Puppeteer launches headless Chromium, renders each HTML file with full CSS, and captures per-element `getBoundingClientRect()` geometry into `ElementLayout[]` arrays.

2. **Script generation** (`generateLayoutScript`, line 150): Each file's layout array is serialized into a standalone JS file that assigns to `window.__SPEC_LAYOUT__`:
   ```js
   'use strict';
   window.__SPEC_LAYOUT__ = [{"id":"sec-abstract","top":120,"left":0,"width":960,"height":480}, …];
   ```

3. **File placement** (`layoutScriptPath`, line 143): The script is written to `<outDir>/virtual/<name>.js`, mirroring the HTML directory structure under a `virtual/` namespace.

4. **Injection** (`injectLayoutScriptTag`, line 154): An `<script async src="virtual/<name>.js">` tag is inserted before `</body>` in the HTML file. The `async` attribute ensures the layout data loads without blocking initial render.

5. **Integration** (`injectLayoutsIntoFiles`, line 199): Both the new JS file and the modified HTML are written back to `spec.generatedFiles`, so the build output contains the separate asset alongside the HTML.

**Why this is the right choice:**
- **Cacheability** — The layout JS is a separate HTTP resource, cacheable independently of the HTML. Since layout geometry changes less often than spec prose, this avoids re-downloading layout data on every spec edit.
- **Non-blocking** — The `async` attribute means the browser can paint the initial (non-virtualized) spec immediately; layout data arrives in parallel and the virtualization engine activates once `window.__SPEC_LAYOUT__` is populated.
- **Multipage compatibility** — Each HTML page gets its own layout script at a deterministic path, which works naturally with ecmarkup's `--multipage` output where multiple HTML files share an `assets/` directory.
- **Build-tool transparency** — The layout file is a plain `.js` file in the output tree, requiring no special handling from hosting infrastructure or CDNs.

RFC should mark Q6 as resolved with this approach and note the `window.__SPEC_LAYOUT__` global as the data handoff contract between build-time extraction and runtime virtualization.

**S19. Q2, Q3, Q4, Q7, Q8 remain genuinely open.**

---

## Action Items

| # | Priority | Type | Description | RFC Section |
|---|----------|------|-------------|-------------|
| ~~1~~ | ~~P0~~ | ~~RFC update~~ | ~~Resolve the layout index format contradiction (JS script vs JSON).~~ DONE — Phase 2 now uses async scripts. | Phase 1, Phase 2 |
| ~~2~~ | ~~P0~~ | ~~RFC update~~ | ~~Remove or consolidate the redundant introduction.~~ DONE — collapsed to 3-line abstract. | Introduction |
| ~~3~~ | ~~P0~~ | ~~Design decision~~ | ~~Decide the data model.~~ DONE — kept `ElementLayout`, added `index`/`parent`/`children`. RFC and code aligned. | Element Layout |
| ~~4~~ | ~~P0~~ | ~~Code change~~ | ~~Remove stale "stub — not yet implemented" log.~~ DONE — already removed. | — |
| 5 | P0 | Code change | Fix the watch-mode `virtualize()` call placement in `cli.ts:302-304` — it's at the wrong scope level. | — |
| 6 | P1 | Design decision | Decide whether XPath is needed. If per-element id is sufficient for all ecmarkup content, simplify the RFC. If id-less elements must be addressable, implement XPath capture. | Stable Node Identity |
| ~~7~~ | ~~P1~~ | ~~Code change~~ | ~~Add parent/child tree relationships.~~ DONE — `parent` and `children` fields added to `ElementLayout`. | Materialization Rule |
| 8 | P1 | Design decision | Decide fragment chunking strategy: per-element (current implicit direction), per-clause, or per-vertical-page. | Fragment Model |
| 9 | P1 | Code change | Implement Phase 2: replace `#spec-container` with mount point, emit fragments. | Phase 2 |
| 10 | P1 | Code change | Implement Phase 3: runtime visibility engine with vertical range query. | Phase 3 |
| 11 | P1 | Code change | Implement Phase 4: rendering engine with materialization rule and spacers. | Phase 4 |
| 12 | P1 | RFC update | Update CLI description in `args.ts` to accurately describe current behavior. | — |
| 13 | P2 | Design decision | Choose a text search strategy for unmounted content. | Edge Cases > Text Search |
| 14 | P2 | Design decision | Choose a font scale detection strategy. | Event System > Font Scale |
| 15 | P2 | RFC update | Mark Open Questions Q1, Q5, Q6 as resolved with rationale. | Open Questions |

---

## Open Design Questions

### Still open (from RFC)
- **Q2**: Which layout configurations should be precomputed by default? (Single viewport width is the current approach — is that enough?)
- **Q3**: How should native browser find be supported? (See brainstorm below.)
- **Q4**: Should unsupported viewport/font configurations fall back to nearest profile or disable virtualization?
- **Q7**: What is the acceptable maximum layout index size? (Current docs/virtual/index.js is 251KB for the ecmarkup docs alone — the ecmascript spec would be far larger.)
- **Q8**: How should virtualized content interact with existing ecmarkup search, navigation, and clause-linking?

### Resolved (should be documented)
- **Q1**: Fragment granularity → per-element (implicit from design)
- **Q5**: Id stability → relies on ecmarkup's existing id generation for id'd elements; open for id-less elements
- **Q6**: Embedded vs. separate → separate async JS file

### New question surfaced by review
- **Q9**: Is the 251KB layout index acceptable for the ecmarkup docs (a small spec)? Extrapolating to ecma-262's ~180K DOM nodes, the index could be 5–10MB. Should the index be compressed, chunked, or converted to a binary format?

---

## Brainstorm Notes

### Text search across unmounted content

**Problem**: Native Ctrl+F can't find text in unmounted DOM nodes. Users searching for a term in a 180K-node spec will get incomplete results.

**RFC says**: "possible approaches include" custom search index, temporary full mount, browser-find fallback, non-virtualized opt-out — no commitment.

**Analysis**: Temporary full mount defeats the purpose of virtualization. Non-virtualized opt-out is a punt. The real options are:

1. **Custom search index** (recommended): ecmarkup already has a search feature. Extend it to search all content including unmounted fragments. When a result is selected, mount that region and scroll to it. This leverages existing infrastructure and is consistent with how the spec is already used.

2. **Browser-find interception**: Listen for Ctrl+F or the `beforematch` event (where supported), temporarily mount all content, let the browser find work, then re-virtualize. Fragile, browser-dependent, and the full-mount may be slow.

**Recommendation**: Option 1. Ecmarkup's existing search UI is the primary search mechanism. Extend it to index fragment content at build time. Browser find becomes the fallback for the non-virtualized path. Document this as a known limitation of virtualization mode.

### Font scale detection

**Problem**: If the user changes font size, precomputed geometry becomes wrong. The RFC suggests "known site-level font-size controls, root class changes, persisted user preference" but doesn't commit.

**Analysis**: Ecmarkup doesn't currently have a font-size control. Browser zoom changes `window.innerWidth`/`innerHeight`, which the system already reads. The only real concern is `Ctrl++`/`Ctrl+-` text-only zoom, which changes root font size without changing viewport dimensions.

**Recommendation**: For v1, don't support text-only zoom. The system detects viewport width changes (which covers pinch zoom and browser zoom). Add a `MutationObserver` on `document.documentElement` watching for `style` attribute changes (font-size) as a stretch goal. If text-only zoom is detected, fall back to non-virtualized rendering. This is pragmatic — text-only zoom is rare and the fallback is the same experience users have today.

### Fragment granularity

**Problem**: Should fragments be individual elements, top-level clauses, or vertical page chunks?

**RFC says**: Per-element (each element independently mountable). Code implicitly agrees (flat array of per-element geometry).

**Analysis**: Per-element is the most flexible but has the highest overhead — 180K fragments means 180K fetch/mount operations. Per-clause (top-level `emu-clause` children of `spec-container`) is coarser but simpler — there are ~30 top-level clauses in ecma-262. The materialization rule already handles sub-clause visibility with spacers.

**Recommendation**: Hybrid — fragment at the top-level clause boundary (~30 fragments for ecma-262), but maintain per-element geometry within each fragment for fine-grained spacer placement. This gives O(30) fragment loads during navigation while preserving O(visible-elements) mount granularity within loaded fragments. The Fragment Model section of the RFC should be updated to describe this two-level approach.

### Layout profile selection for non-matching viewports

**Problem**: What happens when the user's viewport doesn't match any precomputed width bucket?

**RFC says**: "fall back to nearest profile or disable virtualization" — listed as an open question.

**Analysis**: The current implementation computes only one profile (800px width). If the user is at 1200px, geometry is wrong — elements will be at different vertical positions, and spacer heights will be incorrect, causing visible layout jumps.

**Recommendation**: For v1, compute 3 profiles: 800px (mobile/narrow), 1200px (laptop), 1600px (desktop). Select the nearest-width profile at runtime. The geometry error from a ±200px mismatch in a block-flow document is small (mainly affects line wrapping, which changes element heights). If the error is noticeable, add a "reflow detection" heuristic: after mounting, compare the first visible element's actual height to its precomputed height — if they differ by >10%, disable virtualization for this session. This gives a graceful degradation path.
