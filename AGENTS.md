# Project Working Rules

Update relevant Help Center guides in src/pages/helpArticles.js whenever user-facing functionality changes. Verify labels, permissions, links and restrictions against the implementation.

## TOKEN EFFICIENCY

- Reuse established project knowledge and previous findings.
- Do not re-explore the entire repository for every task.
- Use targeted `rg` searches before reading files.
- Read only relevant line ranges of large files.
- Avoid repeatedly reading unchanged files.
- Limit command output to relevant results.
- Redirect verbose build and test logs to temporary files. Report summaries and relevant failures only.
- Avoid printing entire git diffs, generated files, dependency trees, database schemas or browser DOM snapshots.
- Reuse existing browser verification scripts.
- Capture only necessary screenshots.
- Run targeted tests during development and the complete regression suite once before milestone completion.
- Avoid repeating successful verification unless affected code has changed.
- Keep progress updates brief.
- Do not repeat implementation plans already approved.
- Keep final reports under 150 words unless a significant issue requires explanation.

## PROJECT CONTINUITY

Maintain a concise `PROJECT-STATE.md` containing:

- Current milestone and completion status.
- Important architectural decisions.
- Relevant component paths.
- Existing verification commands.
- Known limitations and protected functionality.

Keep it under 100 lines. Update it after each milestone instead of rediscovering the project.

Never sacrifice correctness, payment integrity, permissions, regression coverage or visual fidelity to save tokens.
