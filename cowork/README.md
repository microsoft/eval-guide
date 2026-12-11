# eval-guide in Microsoft Copilot Cowork

The six eval-guide skills run in [Microsoft Copilot Cowork](https://learn.microsoft.com/copilot/cowork/use-cowork)
as well as in Claude Code and GitHub Copilot. Cowork uses the same `SKILL.md` format, so the skills are the
same; a small build step packages them within Cowork's limits and adds notes on how to work without a local
terminal.

## Install

Download the Cowork files from the [latest release](https://github.com/microsoft/eval-guide/releases/latest),
or build them yourself (see [Build from source](#build-from-source)). You need a Microsoft 365 Copilot license.
Custom skills and plugins don't run in Cowork on mobile.

| You want | Use | How |
|---|---|---|
| All six skills, for yourself | `eval-guide-cowork-<version>.zip` | In Cowork, open **Plugins**, select **Add** > **Upload**, and choose the file. |
| One skill only | `skills/<name>.zip` (for example `eval-guide.zip`) | Same as above. Each archive has its `SKILL.md` at the root, so the skill works on its own. |
| The skills as files in OneDrive | the `skills/<name>/` folders from a build | Copy each folder to `OneDrive/Documents/Cowork/skills/`. Cowork finds them when the next session starts. |
| Share with named colleagues | the plugin zip | Open the plugin's page in Cowork, select **Share**, add people, then **Publish**. Or run `wiqd plugin share --scope users`. |
| Everyone in your organization | the plugin zip | An admin uploads it in the Microsoft 365 admin center (**Agents** > **Tools** > **Registry** > **Upload**, or **Manage apps** > **Upload custom app**). It then appears under **Discover** on the Plugins page. |

Cowork validates a package when you upload it and names any rule it breaks. The build checks the same
rules first (see [Limits the build checks](#limits-the-build-checks)).

Then start a new Cowork conversation and ask, for example, *"Help me plan evals for an HR benefits agent"*
or *"Interpret these eval results"* with a results CSV attached. Cowork picks the skill from its
description.

## What works differently in Cowork

Cowork runs in the cloud: it reads and writes files in the session and in your OneDrive and SharePoint, and
it runs scripts in a sandbox with Python, no network access and no package installs. The Cowork build adds
these notes to every skill (the full text is in [host-notes.md](host-notes.md)):

| In Claude Code or GitHub Copilot | In Cowork |
|---|---|
| Review dashboards run on a localhost server and send your feedback straight back. | The skill writes the dashboard as an HTML file (`serve.py --handoff`) and links it. Open it in Cowork's preview, edit, select **Approve** or **Regenerate**, then copy the feedback block the page shows into the chat. You can also review in the chat instead. |
| The orient snapshot opens in your browser. | The skill links the file for Cowork's preview. |
| `.docx` and `.xlsx` come from the `/docx` and `/xlsx` skills. | They come from Cowork's Word and Excel skills, with the same structure and file names, saved to your OneDrive. |
| `/clone-agent` and `/chat-with-agent` read a live Copilot Studio agent. | Turn on a Copilot Studio plugin or connector in Cowork if you have one, or attach the agent's instructions, topics and knowledge list. |
| Stage 3 can run `eval-runner.js` from a terminal. | Run evals in Copilot Studio's Evaluate tab with the import CSVs. The runner isn't in the Cowork build (it needs network access, an API key and `npm install`); run it on your own machine or in CI. |
| The skill checks GitHub for updates at start. | No update check. Install a new release, or ask whoever shared the plugin to publish the new version. |

Stages 0 to 2 (Discover, Plan, Generate) and Stage 4 (Interpret) need no running agent, so they work
the same way in Cowork.

## Limits the build checks

`scripts/build-cowork.py` fails if the package breaks one of Cowork's limits
([plugin development](https://learn.microsoft.com/copilot/cowork/cowork-plugin-development),
[upload](https://learn.microsoft.com/copilot/cowork/cowork-customize#upload-a-skill-or-plugin)):

- `name` is kebab-case, at most 64 characters, and matches the folder; `description` is at most 1,024 characters.
- `SKILL.md` is at most 1 MB. At most 20 companion files per skill, 5 MB each and 10 MB in all, with safe
  file names and no hidden files.
- At most 20 skills per package. An upload is at most 100 files, 10 MB zipped and 50 MB unzipped.

It also notes, without failing, when a `SKILL.md` body is past the ~3,000 words Cowork advises.

## Build from source

```bash
python scripts/build-cowork.py            # writes dist/cowork/
python scripts/build-cowork.py --check    # validates only (CI runs this)
```

Python 3.10 or later, standard library only. The build leaves the repo's skills unchanged. For each skill it:

1. removes the Claude Code update-check `preamble` and adds [host-notes.md](host-notes.md) after the title;
2. turns install-path lookups into paths inside the skill's folder, and switches dashboard launches to `--handoff`;
3. copies the eval-guide docs a standalone skill cites (such as `playbook.md`) into its `references/`
   folder, so each skill works when uploaded alone;
4. leaves out what Cowork can't use: the eval runner, example data and maintainer scripts.

The Microsoft 365 manifest fields (publisher, links, names, descriptions, accent color) are in
[manifest-settings.json](manifest-settings.json). The manifest `id` stays the same across versions, so a new
upload replaces the previous one. The icons are generated; replace them before a public store submission.
