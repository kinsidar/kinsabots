# Kinsabots

[**Try the interactive demo**](https://kinsidar.github.io/kinsabots/) · [MIT license](LICENSE)

Kinsabots is a self-hosted workspace for planning your day and coordinating AI assistants. See what needs your attention, decide what to do, and follow the work back to its original goal. You can run it locally with Python, add OpenClaw for chat and connect other agents through MCP.

![Today on desktop with a fictional print launch, an upcoming meeting and two items for review](preview.png)

## Try a day in the demo

The [browser demo](https://kinsidar.github.io/kinsabots/) uses fictional projects, scripted replies and simulated agents. It requires no sign-in, model keys or notification permissions. Use sample details only.

1. On **Today**, open **Brief**. Expand the bookshop decision and choose **Review in Main**. Edit the draft or send it for a scripted comparison of two print allocations.
2. Open **Get Fieldnotes ready for print**. Review the steps and decide how many copies to reserve for bookshops. Return to Today to see what changed.
3. Open **Calendar** to compare appointments and deadlines across seven days, 30 days or a month. Open the bell for a sample alert.
4. Ask **Check my inbox** in **Main** or turn a sample email into a task in **Tasks**.
5. Open **Projects** to see the next seven days. Change the type in a brief to group longer projects separately from ongoing areas. A recurring check-in lives in **Skills & routines**.
6. Open **Knowledge**, search for **Fieldnotes** and review a proposed memory.

On a phone, **More** holds the workspace and agent tools. **Demo → Reset demo** restores the sample workspace in this tab.

<p>
  <img src="phone-preview.png" width="290" alt="Priorities and next steps on a phone">
  <img src="brief-preview.png" width="290" alt="A bookshop decision with an editable question to review in Main">
  <img src="calendar-preview.png" width="290" alt="Month view with a selected day and related deadlines">
</p>

## What runs where

| Capability | Hosted demo | Self-hosted community edition |
| --- | --- | --- |
| Workspace | Fictional data in your tab | Your own local SQLite store |
| Main | Scripted replies | Local notebook or optional OpenClaw |
| Calendar | Sample events and task deadlines | Your task deadlines |
| Project grouping | Saved in this tab | Saved in this browser |
| Alerts | Preview in the app | In-app list and optional browser alerts while the page is open |
| Agent work | Five simulated agents | Project-scoped local MCP clients |
| Knowledge | Fictional notes and sources | Local memory and optional read-only Markdown vault |

```mermaid
flowchart TD
    UI["Today, Main, Tasks, Calendar and More"]
    UI -->|Hosted demo| Sample["Fictional data in the browser tab"]
    UI -->|Local edition| Hub["Loopback Python server"]
    Hub <--> DB[(SQLite)]
    Hub -->|Optional read| Vault["Markdown vault"]
    Hub <-->|Optional chat| OC["OpenClaw"]
    Agent["MCP client"] <-->|Local stdio| Bridge["Scoped task connector"]
    Bridge <--> Hub
```

## Plan the week

Project type describes the work. Due dates tell you when to act. An ongoing area can have a task due tomorrow and still stay open after you finish it. Changing the type leaves tasks, permissions and shared briefs untouched.

**Brief** suggests up to three drafts from the current plan. You can inspect a source or take a draft into Main. Suggestions run in the browser without a model call. The notebook keeps messages local. With OpenClaw enabled, check the project shown in Main before sending. Commands such as `/task` still run locally.

## Coordinate agents

[Try the Agents view](https://kinsidar.github.io/kinsabots/#agents) or [connect a local MCP client](AGENTS-MCP.md). Assign work, follow progress and usage reports, decide questions and approve handoffs. Each client gets a revocable connection to its assigned tasks in one project or the unfiled group. Search of approved project memory is opt-in.

![Two decisions and progress updates in the fictional Agents workspace](agents-preview.png)

The hosted demo uses five simulated agents. In your own workspace, agents check in through the stdio connector on the same computer. Assignment queues a task. Your client controls when the agent runs. A reported result awaits owner review. OpenClaw can coordinate Main independently of the connected clients.

## Run your own workspace

Use Python 3.11 or newer on a Mac or Linux computer. The local server uses the standard library.

```sh
git clone https://github.com/kinsidar/kinsabots.git
cd kinsabots
python3 server.py
```

Open [127.0.0.1:8610](http://127.0.0.1:8610/). This starts an empty workspace. Try `/task Order a proof` and then `/tasks`. Ordinary messages are saved as local notebook entries. You can edit project briefs, track outcomes, search records and review memory changes without a model. Stop the server with Ctrl+C.

### Optional OpenClaw chat

If you already have an OpenClaw agent configured, check that `openclaw agent --help` lists `--session-key`, `--message-file` and `--json`. Run this in place of the default command.

```sh
python3 server.py --openclaw
```

This sends ordinary Main messages and selected context to your own OpenClaw agent in the `agent:main:kinsabots-community` session. Your agent's configured tools, provider, permissions and usage costs apply. Local commands still run on your computer. The community server gives the agent no direct database access. For a clean test, use a separate agent environment with only the tools you need.

### Storage and privacy

- The server binds to IPv4 loopback for a single trusted user. Keep it local. There is no multi-user login. Other programs on the computer may be able to access it.
- SQLite records live in `~/.kinsabots-community/data`. Set `KINSABOTS_HOME` to use a different dedicated directory outside this repository. Keep your data and backups out of Git. Drafts also use browser storage.
- Time-based views default to UTC. For local dates set `KINSABOTS_TZ` to an IANA time zone.
- To include an optional read-only Markdown vault, set `KINSABOTS_VAULT` to a directory containing folders such as `Projects`, `References`, `Areas`, `People`, `Ideas` or `Meetings`. Start with a copy of the notes you intend to include. Search and review stay local unless you send information to your agent.
- The sample inbox, devices and document collection are simulations. This community edition excludes live mail access, remote device control, background jobs and private deployment settings. It supports text chat. The local server and hosted demo share the same interface with separate data sources.

## Develop

```sh
python3 -B -m unittest discover -s core
python3 -B -m unittest discover -s tests
```

The portable SQLite modules live in `core/`. The launcher serves an allowlist of interface files with local adapters in `client.js` and `local.js`. GitHub Pages serves only `docs/`, which includes the browser-only sample adapters in `docs/demo/`.

To preview the static site locally, run `python3 -m http.server 8612 --bind 127.0.0.1 --directory docs`. The optional browser checks need Node, a recent Playwright Core and Chromium.

```sh
npm install --no-save --package-lock=false playwright-core@1.64.1
export CHROME_PATH="/path/to/chromium"
node tests/local-daybook.cjs
node tests/planning.cjs
node tests/demo.cjs http://127.0.0.1:8612/
```

Please use synthetic data in examples, screenshots and issue reports. Newsreader is bundled under the [SIL Open Font License](docs/Newsreader-OFL.txt).
