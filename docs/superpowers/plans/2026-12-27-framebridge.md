# FrameBridge implementation plan
Goal — deliver the seven phases of the supplied hackathon brief and its twelve-step acceptance workflow. Keep the native boundary small and the analysis identical offline.
- [x] Foundation. Wire src/main.tsx, src-tauri/src/main.rs, Tauri CSP, six views and npm commands. Check a clean launch and skip.
- [x] Analysis. Test analyze(csv,target,spike,perFrame) in tests/engine.test.ts against malformed and known MangoHud inputs. Keep missing timings absent.
- [x] GPUBridge. Test hardware.rs detect and sample on missing sensors, nonzero card indices and WSL. Poll only on the hardware view.
- [x] Advice. Test diagnose in tests/diagnostics.test.ts for unsupported goals and high load without causal evidence.
- [x] Comparison. Test compare in tests/core.test.ts with zero baselines, missing metrics, mismatches and independent runs. Exercise SQLite transaction persistence and rollback.
- [x] UI. Exercise onboarding, drag and drop, demo isolation after reload, keyboard, charts and history at desktop and narrow widths via tests/browser.mjs.
- [x] Distribution. Check hostile report text, standalone HTML and CSV, build packages, launch on WSL and record remaining hardware limits.
Review focus includes overlong records, mismatched capture modes, duplicate runs, private notes and missing sensors. Use PROGRESS.md as the verification record.
