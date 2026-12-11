# roadmap

- [x] Map cleanup (labels, depth pill)
- [x] Remove guided tour
- [x] Editorial redesign: hero, fonts, plates
- [x] Float log under the map
- [x] Real-number strip above the map, remove sound button
- [x] Ask questions about a selected float (AI explains its readings)
- [x] Drift replay: scrub a float's real satellite fixes
- [x] Community questions: every asked question + answer saved publicly, shown in a section
- [x] Remove the public question log section (questions are still saved, not shown)
- [x] Put the Calypso portrait in the intro (machineplaying.org feel)
- [x] Fix portrait caption wrapping
- [x] Remove ship photo section (user preferred it gone)
- [x] "How do we know?" note on every number from the data
- [x] Floats bob on the map (speed = how recently they reported), splash when picked
- [x] Simpler, plain-language copy with sentence-case headings
- [x] Fig. 1: animated ten-day cycle, transparent background, day counter, play/pause
- [x] Drift replay: plain track, logbook-style numbers, steady time-true playback (square play button)
- [x] "Ask this float": Reset button to start the conversation over
- [x] Float log charts: same style as the drift replay (framed, sea tint, dashed grid, logbook titles); temperature line in the float's map colour; lines draw in once
- [x] Float ages measured from the data snapshot date, so the site stays true without updates
- [x] Remove dead code and unused files (sound, dive badge, old tour styles, unused images, old report)
- [x] "Ask this float" gets the true warmest/coldest/saltiest/freshest from every reading, plain text only
- [x] Data sources: simple "All sources" toggle instead of the floating (i)
- [x] README rewritten as a run-it-yourself guide (with optional AI and models used)
- [x] Student walkthrough fixes: bigger tap area on map dots, readable Fig. 1 on phones (swipe), short phone menu, one number format everywhere, dbar/psu explained, shorter status line, compact depth slider
- [x] Map: picked float wobbles on the water (no ring), reset-view button, float log close button; map tip message removed
- [x] Final polish: clearer section labels, bigger text, smooth section colours, waves at the bottom, footer names, white-plot charts, upright headings; full smoke test (44/44) and security check passed

## Next

- [ ] Final checks before GitHub push (desktop, phone, listen, full screen)
- [x] In Lovable: remove the public read policy on community_questions
- [ ] Tag a GitHub release and archive it on Zenodo (free DOI to cite in the paper)
- [ ] Grounding evaluation: ~100 questions over the 18 floats, with vs without float data, score numbers against the dataset
- [ ] Updated report (authors, Lovable hosting + Lovable AI, weekly data refresh, removed tour/sound, new figures)
- [x] Research paper (final IEEE PDF in public/)
- [x] Data fingerprint shown as a short 8-character check code (plain words, full SHA-256 on hover)
- [x] Everything on Lovable: field notes moved to Lovable AI, AWS Lambda and Anthropic leftovers removed
- [x] Float data refreshes itself weekly (GitHub Action, server picker on "Run workflow")
- [x] "Ask this float" uses each float's latest readings, fetched live from ERDDAP (cached an hour, snapshot fallback)
- [x] AI instructions know the project and authors, stay short and grounded, output capped to save credits
- [x] Nicer read-aloud voice
- [x] Live status line under the map (Argo server connected or not, snapshot date)
- [x] Visit tag + optional name saved with each question (needs two columns added in Lovable)
- [x] Trimmed: no mic button, no AI float notes (rules only), no scroll fade-in, removed an unused session remark
- [x] Code link on the site (GitHub)
- [x] Paper link on the site (public/calypso-paper.pdf)
