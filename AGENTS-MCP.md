# Connect an agent to Kinsabots

Use the local edition with a client that can run an MCP stdio server on the same machine. The hosted demo simulates this workflow. It has no live connector.

## Set up a first assignment

1. Run `python3 server.py` and open [Kinsabots](http://127.0.0.1:8610/). Keep the server running. OpenClaw is optional.
2. In **Agents**, connect a new agent. Choose the project containing the task or the unfiled group. Leave memory off for the first test. Save the token in the client's secret store when it appears. Give each agent its own token.
3. In **Tasks**, open a harmless test task in the selected project and assign it to that agent. Check the title, outcome and next step first. The recipient can read these fields.
4. Configure the local MCP client using the server path and port shown in Agents. Launch the bridge using Python 3.11 or newer. The example below uses a common configuration format. Substitute the actual absolute path to the script. Configure **KINSABOTS_AGENT_TOKEN** separately through the client's secret injection or its child process environment. Never put the token in prompts, program arguments or a checked-in file.

```json
{
  "mcpServers": {
    "kinsabots": {
      "command": "python3",
      "args": ["-I", "/absolute/path/to/kinsabots/agent_mcp.py"],
      "env": {
        "KINSABOTS_PORT": "8610"
      }
    }
  }
}
```

5. Start a fresh agent session. Ask it to call `kinsabots_list` and identify the test assignment. Then ask it to report 25% progress with a brief note. Check the update in **Agents** and **Tasks**. Assigning a task alone doesn't start an agent. An active client must poll for work.
6. Revoke the test connection in **Agents** when finished. The next request should fail. If the token is lost, revoke the grant and create another one. Revocation cannot erase data already read by a client.

## Tools

| Tool | Inputs | Effect |
| --- | --- | --- |
| `kinsabots_list` | Optional `model` | Check in and get current assignments, peer IDs and owner decisions. |
| `kinsabots_report` | `id`, `rev`, `note`, `status` and optional `progress`, `model`, `tokens`, `cost_usd` | Report work as `doing`, `waiting` or `review`. Use `review` with evidence when ready for the owner. |
| `kinsabots_approval` | `id`, `rev`, `note` | Put the task on hold and ask the owner for guidance. Approval here executes nothing and grants no other permissions. |
| `kinsabots_handoff` | `id`, `rev`, `note`, `target` | Request an owner-reviewed transfer to an eligible peer ID. |
| `kinsabots_memory` | `query` | Search approved app memory within the selected project, only with explicit access. |

Always read the current assignment before a write. Use the exact task ID and revision returned by the list tool. Re-read after a conflict, timeout or failed request. A write may have succeeded even when the reply was lost. Include only new token counts and USD costs since the last accepted report, when known. Usage comes from the reporting agent.

## Trust and scope

The bridge posts to the local Kinsabots service on IPv4 loopback. It uses no provider keys. Tool discovery works offline, so use the list call to verify a connection. If it fails, check that the server is running, the port matches and the client passes the token to the bridge process. A client that runs only on a remote server cannot start this local connector directly.

A grant scopes these API calls. It does not isolate an agent that already has access to this computer, its files or other tools. Use trusted clients and limit their independent permissions. Prefer a per-agent configuration over a shared one that passes the same credential to every session. Keep task notes and results free of secrets. A model provider may receive the assigned task text, agent notes, decisions or memory excerpts when the client uses them.
