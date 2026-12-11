## Running in Microsoft Copilot Cowork

This copy of the skill was built for Copilot Cowork. Where the rest of this file assumes Claude Code or a
local terminal, these notes win.

- **Files.** Cowork works in its session workspace and the user's OneDrive and SharePoint, not on their
  computer. Ask for inputs (agent description, workbook, results CSV) as attachments or OneDrive files. Save
  every deliverable with the file names this skill gives, and link each one in the chat.
- **Skill files.** Paths such as `dashboard/serve.py` or `references/playbook.md` are relative to this skill's
  own folder, the one that holds this SKILL.md. Ignore install-path lookups (`~/.claude/...`, the plugin
  cache, `ls ... | head -1`) and use the file in this folder instead.
- **No update check.** Skip version checks, `bin/` scripts and `claude plugin` commands. Updates arrive
  when whoever shared the plugin or skill publishes a new version.
- **Office files.** Where this skill says to use the `/docx` or `/xlsx` skill, use Cowork's Word or Excel
  skill, or `python-docx` / `openpyxl` in the sandbox. Keep the same structure and file names.
- **Sandbox.** Scripts run in Cowork's sandbox: Python with its preinstalled libraries, no network, and no
  `pip` or `npm` installs.
- **Review checkpoints.** Cowork can't run a localhost server or open a browser, so never use `--serve`.
  Write the page and exit instead:
  `python <this skill's folder>/dashboard/serve.py --stage <name> --data <file>.json --handoff --out <stage>-review-<agent>-<date>.html`.
  Link the HTML file so the user can open it in Cowork's preview pane. Tell them: review and edit, select
  **Approve & Continue** or **Incorporate Changes & Regenerate**, then copy the feedback block the page
  shows and paste it into the chat. Read the JSON between `===EVAL_GUIDE_FEEDBACK_BEGIN===` and
  `===EVAL_GUIDE_FEEDBACK_END===` exactly as you would read it from the server's output. If the page
  doesn't render, or the user would rather stay in the chat, show the same content as a table per eval set
  and take approval and edits in the chat. Either way, no final CSV or `.docx` before the user approves.
- **Orient.** Link `dashboard/orient-dashboard.html` for the preview pane instead of opening it with
  `open` or `xdg-open`, and keep going without waiting.
- **Copilot Studio access.** `/clone-agent` and `/chat-with-agent` are Claude Code commands. In Cowork,
  use a Copilot Studio plugin or connector if the user has one turned on. Otherwise ask for the agent's
  instructions, topics and knowledge sources as a file or pasted text. Read only: never change or publish
  the agent.
- **Stage 3 (Run).** Use Copilot Studio's Evaluate tab with the import CSVs. `eval-runner.js` can't run in
  Cowork (it needs network access, an API key and `npm install`); mention it only as something the user can
  run on their own machine or in CI.
