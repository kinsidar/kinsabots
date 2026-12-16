# Kinsabots

[**Try the interactive demo**](https://kinsidar.github.io/kinsabots/) · [MIT license](LICENSE)

Kinsabots is a personal workspace for conversations, tasks, projects and reviewed memory. Start in Main, open a task beside the conversation, and bring a note or project back into your draft. The layout adapts to a laptop or phone.

![The demo workspace with a fictional print project, task links and an attention list](preview.png)

## Coordinate agents

[Try the Agents view](https://kinsidar.github.io/kinsabots/#agents) or [connect a local MCP client](AGENTS-MCP.md). Assign work, follow progress and usage reports, decide questions and approve handoffs. Each client gets a revocable connection to its assigned tasks in one project or the unfiled group. Search of approved project memory is opt-in.

![Two decisions and progress updates in the fictional Agents workspace](agents-preview.png)

The hosted demo uses five simulated agents. In your own workspace, agents check in through the stdio connector on the same computer. Assignment queues a task. Your client controls when the agent runs. A reported result awaits owner review. OpenClaw can coordinate Main independently of the connected clients.

## Explore with sample data

The [demo](https://kinsidar.github.io/kinsabots/) runs entirely in the browser with fictional people and scripted replies. No sign-in or API key is required. Use sample details only.

1. Ask **Check my inbox** in Main or type **Add a task to request a print proof**.
2. In Tasks, check the sample inbox and turn a message into a task.
3. Open Knowledge, search for **Fieldnotes** and review a proposed memory.
4. Choose **Demo → Reset demo** to start over. Changes are specific to the browser tab.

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
npm install --no-save --package-lock=false playwright-core@1.56.1
CHROME_PATH="/path/to/chromium" node tests/demo.cjs http://127.0.0.1:8612/
```

Please use synthetic data in examples, screenshots and issue reports.
