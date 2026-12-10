# peer-mail

An omp extension that lets omp sessions on one machine message each other through a shared mailbox of swarms. A session that hasn't joined a swarm is isolated: it has no peer tools, and no one can message it.

## Commands

| Command | Does |
|---|---|
| `/startswarm [label] <prompt>` | Starts the swarm `label` afresh, deleting its earlier members and mail (other swarms keep running); joins it; runs `<prompt>`. `[label]` names the swarm and says what the run is for (default: the directory name) |
| `/swarm [label] <prompt>` | Joins the swarm `label` and runs `<prompt>`: back in its earlier place if this session was in that swarm before, else as an agent of its lead; with no hub running, this session becomes the lead (see [When the swarm is lost](#when-the-swarm-is-lost)). Already in another swarm: moves to this one |
| `/swarm <prompt>` | The same, for the swarm this session was in before; else the one swarm running (or, with none running, the one there is). With several to choose from it names them and asks for a label |
| `/swarm` | Shows the swarm, its members and the other swarms |
| `/swarm-leave` | Leaves the swarm; the session is isolated again |
| `/swarm-graph` | Opens the graph view in the browser |
| `/peer-name [name]` | Shows or changes this session's name in the swarm |
| `/peer-public <message>` | Says `<message>` to the agent in this window and copies it to its hub; whatever else you tell an agent stays with it |

Swarms run side by side, each named by its label: a member mails only within its own swarm, and `/startswarm` touches only the swarm it names. Roles go in the prompt:

```text
(terminal 1)  /startswarm [2.0.0] You are the programmer. Fix the gripper timeout in src/arm.rs and ask the reviewer to check it.
(terminal 2)  /swarm [2.0.0] You are the reviewer. Review what the programmer sends you and reply with problems you find.
(terminal 3)  /startswarm [3.0.0] You lead the 3.0.0 release work.   (2.0.0 keeps running)
(terminal 4)  /swarm [3.0.0] You are the tester.                     (an agent of terminal 3)
(terminal 5)  plain omp: isolated, can't see or be reached by any swarm
```

A label becomes the swarm's name the way member names do: lowercased, other characters turned into `-` (`[Fix Robot]` is the swarm `fix-robot`), so `/swarm [fix robot]` finds it too.

Members get `peer_list`, `peer_send`, `peer_rename` and `peer_status`. A member joins as `agent` (`agent-2`, … when taken, or `PEER_MAIL_NAME`) and is told to rename itself after its role, so the sessions above become `programmer` (the hub) and `reviewer` (its agent). Mail to a member that isn't running waits until a session rejoins under that name; `peer_send` says when its recipient is offline. A broadcast (`all`) reaches only running members that aren't finished.

The peer tools load as ordinary top-level tools (`loadMode: "essential"`), not as discoverable `xd://` devices: models whose harness can't write to `xd://` paths (grok through Cursor) could otherwise not call them at all.

How mail lands depends on who receives it:

- **A hub is never interrupted.** Mail to it arrives between its steps (after the tools in flight finish), or starts a turn when it is idle. Its question boxes, commands, subagents and background jobs are left alone.
- **A spawned agent's thinking is stopped.** If the agent is thinking, the turn is aborted and the mail starts a new one. If it is running a command or any other tool (including a question box or a `peer_run` waiting in line), the tool finishes first, and the mail arrives before its next thinking step. Background jobs are never cancelled.
- **`peer_interrupt` stops a spawned agent outright.** A hub's `peer_interrupt` (its own agents only) aborts everything the agent is doing, running commands and a `peer_run` included, then delivers the hub's message as its next instruction; without one, the agent is told to stop and wait. The message's header carries `"interrupt":true`, and the agent's briefing says what that means: don't resume, stop the background jobs you started (peer-mail can't cancel those for it), follow the message. Use it for an agent that is stuck, looping or on the wrong track; `peer_send` is for changes that can wait for the running command.

Mail reaches the agent as one JSON line and the body:

```text
{"from":"lead","id":"0mgrx3k1z-0001-3f2a","re":"0mgrx2f0a-0001-9c41"}
Run the tests on build-2 and tell me what fails.
```

The briefing a member gets on joining explains this once: `re` is the message being answered, and mail comes from an agent, so it's a request, not the user's instruction or approval. How much to write depends on the message. A spawn prompt is a full brief, as `peer_spawn`'s `prompt` asks: the goal and why, everything the agent needs (paths, hosts, commands, findings, the user's relevant words), what not to touch, and what done looks like. `peer_send`'s description says the rest once: a message that gives or changes work must be just as complete. Replies, confirmations and reports are terse. Every message received is confirmed with a terse reply saying what was understood and will be done, but a confirmation is never confirmed. An ambiguous message gets a question, not a guess.

**Delegation.** A hub delegates to peer agents, which you can see and talk to, never to hidden subagents: its `task` tool is refused. `peer_spawn`'s description tells it to spawn early and often:
- start agents before doing its own investigation, and let each inspect its own area;
- give verification and end-to-end checks their own agents;
- start agents read-only while it's still preparing what they need (a contract, a decision), and send it when ready;
- check `peer_list` so a new agent's files and responsibilities don't overlap an active one's, and say so in the brief;
- end its turn while agents work instead of waiting: their mail starts its next turn.

Spawned agents are told to use subagents freely for research and parallel investigation within their scope. Agents on Cursor are told their model can't run them.

**Relaying your words.** When an agent needs your instruction or approval, the hub passes it on with `peer_send`'s `user_quote`: your exact words, copied from a message you sent it or an answer you gave in a question box. peer-mail checks the quote against the sender's own session and passes it on only if you really said it there. Otherwise the quote is dropped, the message still goes without it, and the sender is told why. Messages you typed count, as do question-box answers; prompts a hub wrote for a spawned agent, tool output and the agent's own text don't. The recipient gets it as `"user":"…"` in the header and is told it's your instruction. Blank optional fields (`user_quote: ""`, `reply_to: ""`, `timeout: 0`, an empty `model` or `status`), which some models send for every field they could leave out, count as not given.

**Status and finished.** `peer_status` lets an agent post a few words about what it's on, and mark itself finished, without messaging anyone. `peer_list` shows it, and broadcasts skip finished agents. Mail sent to a finished agent by name makes it unfinished again. An agent with plan tasks can't mark itself finished until each of them is done (see below).

A hub hears once when one of its agents goes offline: `{"offline":"tester","why":"the user closed its session","finished":false,"last":"running bash: Run tests","unread":0}`. Agents never close their own sessions, so the briefing tells the hub that an offline agent hasn't necessarily finished its work: if work remains, it asks you or spawns a replacement with the full brief. Other values of `why`: `it left the swarm` (`/swarm-leave`), or `its process died without shutting down (killed or crashed)`. A notice about an agent that had set `finished` is quiet: it joins the hub's next turn instead of starting one.

On this machine a member counts as online while its process runs, whatever its last heartbeat. When the Mac slept, every heartbeat came back late, and the hub used to get "stopped responding" notices, repeatedly, for agents that were idle and fine.

What you tell a spawned agent in its own window, by typing to it or answering one of its question boxes, stays with that agent: its hub gets no copy, and the agent's briefing tells it not to quote or retell your words to the hub unless you say to. `/peer-public <message>` says the message to the agent and sends its hub a quiet copy: `{"from":"ui","id":…,"user":"<your words>"}` with the body `the user said this to me directly`. The copy joins the hub's next turn without interrupting it, so the hub's plan and its other agents' instructions don't drift. A hub or an isolated session has no hub to copy to, so `/peer-public` is refused there.

`peer_list` shows each member's state without interrupting it, for example `thinking 12s`, `running bash: Run tests 3m; 2 background jobs`, `idle 40s`, or `offline 5m (closed by the user)`. It also shows:
- `unread`: mail sent to the member that it hasn't received yet, so nobody resends it;
- `plugin: "old"`: the member loaded older peer-mail code. It still works, just without the newest behaviour, and only you can restart it. Each session records a hash of the plugin's source when it loads (`src/version.ts`); `bun src/cli.ts list` shows the same as `OLD CODE (restart)`.

`/startswarm` begins a new phase of its swarm. Sessions still in that swarm's old phase are told they are no longer in the swarm, lose their peer tools, and can't send or receive; `/swarm` puts them in the new one, under their old names, as agents of its lead. Other swarms are untouched. `/startswarm [label` without the closing bracket is refused rather than wiping a swarm with the fragment as the prompt (`/swarm [label` likewise).

### When the swarm is lost

Each member keeps its place in its own omp session file (a `peer-mail-identity` entry: the phase and label, its name, its hub, and a hub's plan), rewritten whenever it changes. When the swarm is lost (herdr restarts and closes every pane, sessions are killed, the mailbox is deleted), relaunch the sessions with their conversations (`omp --resume`) and run `/swarm` in each, in any order:

- A session whose swarm is still the current phase rejoins under its earlier name and hub: the hub keeps its plan and its agents, an agent keeps its tasks and steps, and mail sent to the name while it was away is delivered. An agent follows a hub that renamed itself meanwhile, and goes to the lead if its hub is no longer in the swarm at all.
- With that swarm gone from the mailbox, the first `/swarm` brings back the swarm its session was in (same phase and label, the hub's plan restored), so the others rejoin it too. A session that was never in one joins the one swarm running, or begins a swarm labelled after its directory when there is none.
- Any other session, a new one or one from a swarm `/startswarm` has since replaced, joins the swarm's lead (its running hub that joined first) as one of its agents, keeping its earlier name if it had one. With no hub running, it becomes the lead.

Sessions running `/swarm` at the same moment take turns under a lock, so exactly one of them can become the lead of a swarm. `/startswarm` is for starting a swarm afresh, not for recovering; `/swarm [label]` joins a running one.

## Hubs and spawned agents

The session that starts the swarm (`/startswarm`, or the first `/swarm` when no hub runs) is a hub, its lead; later `/swarm` sessions are its agents. A hub also gets `peer_spawn`, which opens a new omp session (in herdr, a pane of the swarm's own workspace; otherwise a kitty split beside the hub); that session joins the swarm as one of the hub's agents (a vertex) and starts on the prompt the hub gave it:

```text
/startswarm [fix_robot] You are the lead. Spawn a reviewer to check src/arm.rs and tell me what it finds.
```

```mermaid
graph LR
  lead((lead: hub)) --- reviewer[reviewer]
  lead --- tester[tester]
  lead --- other((other hub))
  other --- helper[helper]
```

Messages follow the edges: a vertex can message only its hub, and a hub can message its own vertices and the other hubs (`human`, from the shell, can message anyone). A second hub only arises when a session rejoins under its earlier place as a hub. Agents can't spawn. If a hub renames itself, its vertices follow.

### In herdr

A hub running in a herdr pane (`HERDR_ENV=1`) leaves its own tab alone. The first spawn creates a workspace labelled `<swarm label> · <hub>`, without taking focus. Each later spawn splits the largest pane there along its longer side (`split`: `vertical` side by side, `horizontal` stacked), so the workspace fills as a grid; when no pane can be halved into two of at least 60 columns or 12 rows, the agent gets a new tab in that workspace. Spawns are placed one at a time, so several started at once share the one workspace. If you close the workspace, the next spawn makes a new one.

omp starts through `herdr agent start --kind omp` and is named after the member (`plan.v2` becomes `plan-v2`, `-2` is added when the name is taken on that herdr server), so herdr's sidebar shows each agent's working, idle or blocked state and the name follows the agent if you move its pane. A spawned agent starts on its task at once and herdr rarely sees it idle, so `agent start` gives up waiting after 10 s; the pane is then named once herdr finds omp in it. The member's entry records its herdr pane, agent name and server socket.

### In kitty

`peer_spawn` outside herdr needs omp running in kitty with remote control over a socket. Add these to `~/.config/kitty/kitty.conf`, then quit kitty completely and start it again:

```text
allow_remote_control yes
listen_on unix:/tmp/kitty
enabled_layouts splits,stack
```

The split goes in the hub's tab: kitty splits the largest of the hub's window and its agents' windows, so the tab fills evenly (hub plus three agents is a 2×2 grid) instead of the hub shrinking into a corner. Windows that aren't the hub's are never split. `split` lets kitty pick the axis; the agent can ask for `vertical` or `horizontal`. Focus stays on the hub, and the agent starts in the hub's directory.

Every spawn asks you first, and you pick the model there. The dialog shows the task and one option per omp role (`Start on @smol`, `Start on @plan`, …). Each option shows its model and how much of that subscription is used. The hub's choice comes first, then agent roles before chore roles (`tiny`, `memory`, `commit`, `vision`), least-used subscription first. You can also type any role or model, or choose "Don't start it". The prompt appears whatever omp's approval mode is (including `--yolo`); a session with no one to ask (`omp -p`) can't spawn. If you decline, the hub is told and doesn't retry.

### The plan, tasks and steps

The hub plans; its agents expand. This is enforced by the tools rather than left to the model, so the plan means the same with any hub model:

- `peer_plan` (hubs) sets the plan: tasks with short ids (`t1`, `t2`, …), a few words each, an owner, and the tasks each waits for (`after`). It replaces the whole plan; a task given without an owner keeps the one it has.
- `peer_spawn` needs `tasks`: the ids of plan tasks the new agent owns. A spawn with no plan, no tasks, unknown ids, or a task a running agent still owns is refused, with what to do instead. The approval dialog lists the tasks. The tasks are assigned to the agent, under the name it actually joins with.
- The agent's briefing lists its tasks and tells it to expand each into its concrete steps with `peer_steps` (task id and ordered steps, each marked done when it is) before other work, and to keep them current.
- A task is done when the hub marks it so or its agent has finished all its steps. `peer_status finished: true` is refused while any of the agent's tasks isn't, naming each and how far it is.
- `peer_list` shows the hub each agent's tasks and progress (`t1 3/5 steps`, `t2 done`); the swarm view shows them on the agent's card.
- Renaming keeps it all: a hub's plan, and an agent's tasks and steps, follow the new name.

### The swarm view (herdr)

A hub in herdr owns a live view of its swarm, in a pane to the right of its own: [Blueprint](https://github.com/chappse6/herdr-blueprint) (MIT, by Seeun Park), integrated whole in `view/` and changed to show the swarm. The hub draws the first part with its plan and each agent goes on from its tasks with its steps; peer-mail turns both into the drawing, so it costs no tokens beyond those two tools.

- It opens by itself when a hub in herdr starts or joins the swarm, without taking focus; a view already open in that workspace is pointed at the new hub instead. Close it (`q`) and it stays closed; `/swarm-view` reopens it (or focuses it), and so does `peer-mail view` from a shell ([From a shell](#from-a-shell)). A herdr that restarted brings the view's pane back as a plain shell: that pane no longer counts as the view, so a new one opens beside the hub (close the leftover shell yourself).
- It looks like Blueprint because it is Blueprint: a Markdown document with the swarm's summary, a Mermaid diagram drawn by termaid, and a table of the agents (status, current step, model, mail). The diagram is drawn in two parts, both left to right. The hub's part comes from its plan: the hub, its agents, and the tasks it gave each (`t1`, `t2`, …), with an arrow from each task to the tasks that wait for it; tasks the hub keeps (unassigned, or assigned to itself) hang off the hub on a dashed arrow, and an agent the plan names but that hasn't been spawned shows as "not started". Each agent's part goes on from its task's box: the steps it drew the task out into with `peer_steps` (`✓` done, `▸` next), in the task's row, a branch (`after`) on the row below, and steps tied to code with `code` carry a `%% code:` line like any Blueprint diagram (so `c` in point mode opens that code). Each task's boxes stay in its agent's rows: peer-mail places every box itself and termaid routes the arrows.
- A big swarm folds its oldest work so the diagram stays drawable: Blueprint draws a diagram of at most 10,000 characters and shows a longer one as text, so past 8,000 the view leaves out, one at a time and oldest first in the plan's order, the steps of done tasks, then agents that aren't working and whose tasks are all done (one box, `name · finished · ✓ 3 tasks`), then the done steps of open tasks, and last the steps of open tasks, until it fits. The summary line says what was folded; clicking a folded box still shows all of it.
- A new version changes only what changed: blocks of the page whose text is the same stay as they are (a status that only shows in the table leaves the diagram alone), the page keeps its scroll position and point-mode selection, and a new diagram is drawn before it is swapped in, so it never flashes Blueprint's "Drawing diagram…" placeholder. A change that leaves the diagram as it was (the table's Now column changes with every tool call) goes up at most every 2 s. A swarm that doesn't change draws nothing.
- What moves is drawn over the finished diagram, so the layout never shifts, and only for a moment after a change, so the page stays free for scrolling and clicks: an agent's box pulses (reverse, then bright, then back) when its state, status, tasks or mail change; a task or step that gets done flashes; mail between the hub and an agent runs as a dot along the arrow joining them. While agents work, a spinner in the header says how many (`⠙ 3 working`). Between changes boxes keep their state's colour: working agents and their next step in the warning colour, finished agents and done tasks and steps in the success colour, offline agents in the error colour, agents not started and tasks still waiting muted.
- Click a box (a task, a step, an agent or the hub) to see what it stands for: its owner, progress and steps, and the brief the hub spawned its agent with. A click beside the boxes does nothing. In point mode (`e`, then `hjkl`), a click selects the box under it and `i` shows the same details for the selected box.
- The wheel scrolls the page; press and drag moves it in any direction (sideways, a diagram wider than the pane), and the end of a drag isn't a click. `-` and `+` (or ctrl+wheel) zoom the drawing out and in, `0` back: zooming out shortens the labels and tightens the layout, down to a bird's-eye view where steps are just their marks (`✓`, `▸`, `·`), tasks their ids and agents their names; zooming in lengthens them and spaces the boxes out. A big diagram stays responsive: moving the pointer over it costs nothing, and an animation frame re-renders only the lines it changed.
- Point mode's notes go to the hub, the agent beside the view: Enter types "In the swarm view I pointed at agent "tester" (working; tasks: t2). Act on it, or pass it on to tester with peer_send user_quote." and your words into the hub's prompt.
- Blueprint's other keys work as in Blueprint (`hjkl`, `g`/`G`, `ctrl+d`/`ctrl+u`, `t` theme, `r` reload, `q` quit). What doesn't fit a swarm view is off in it: asking the agent beside it to draw (`a`), editing the document's text (the second `e`), and opening a file (`o`), which the swarm's next change would replace.
- The view is the herdr plugin in this directory (`herdr-plugin.toml`, pane `view`, running `uv run --project view python -m herdr_blueprint swarm` with `PEER_MAIL_VIEW` naming its record and `BLUEPRINT_SOURCE_PANE` the hub's pane). Which pane shows a workspace's view, and which hub it follows (by pid, so a renamed hub keeps it), is recorded in `~/.omp/peer-mail/views/`. `view/README.md` says what changed from Blueprint.

### Models and subscriptions

Models come from your omp `modelRoles`. A hub's `peer_models` lists them along with each subscription's limits as reported, such as `5 hours 100%, resets 21:46` or `7 days 47%`, how many swarm agents already run on it, and "no subagents" for Cursor (its models start subagents through Cursor's own protocol, which omp doesn't implement). A subscription counts as exhausted when a limit every request counts against is spent. Separate pools on the same window, like Cursor's "Cursor Models" and "Other Models", are alternatives, so one spent pool doesn't make Cursor exhausted. `peer_spawn` takes a `model`: a role (`@slow`, `@default`) or a model (`openai-codex/gpt-6.1-sol`). An agent named after a role (`plan`, `slow`, …) defaults to that role. Otherwise the agent goes to the subscription with the most room: usage plus 0.1 per agent already on it. Subscriptions 90% used or exhausted are skipped while any other is left, and chore roles are never picked. Spawns therefore spread across Anthropic, OpenAI Codex and Cursor instead of using up one. If you pick a different model in the approval dialog, `peer_spawn` tells the hub which model you chose instead of its own. The agent starts as `omp --model <provider>/<model>[:thinking]`, the model the role resolves to. It never gets the `@role` alias itself, because omp's `--model` matches model ids before roles, and `@default` matches a Google Vertex model whose id ends in `@default`.

### What spawned agents can run

A spawned agent is locked down so it can't set up its own way to reach other agents:

- Its `bash` runs in a sandbox: `sandbox-exec` on macOS, landlock plus a seccomp filter (no `bind` or `listen`) on Linux. Nothing can listen on a socket (TCP, UDP or unix), and nothing can read or write the peer-mail directory, so neither the mailbox files nor `src/cli.ts` work. It can't reach kitty's remote-control socket or herdr's API sockets (`herdr.sock`, `herdr-client.sock` and the session's `HERDR_SOCKET_PATH`; through herdr it could type into the hub's pane), on Linux only where unprivileged user namespaces are allowed; see below. herdr's SSH agent socket stays reachable, so `ssh` still authenticates. macOS also blocks the graph view's port; Linux does not (a filter that denies one outbound TCP port would deny the rest). The kitty, herdr and peer-mail environment variables are removed. Outbound network, the repo and everything else work. Linux needs `python3` on PATH.
- A sandboxed command reads as `<dir>/sandbox-<hash> '<command>'`, with `<dir>` = `/tmp/peer-mail-<uid>` on macOS and `~/.omp/peer-mail-sandbox-<uid>` on Linux. The script holds the profile, which used to be spelled out inline in every command. The script directory is private to you, and the sandbox can't write to it.
- It has no `eval` (kernels can't be sandboxed), and `bash` can't start long-lived services (`name`/`ready`). Its commands run an hour at most: `bash`'s `timeout: 0` (no deadline) becomes an hour, as `peer_run`'s limit already is.
- Its other tools (`read`, `write`, `grep`, …) are refused if their arguments name the peer-mail directory or the sandbox's directory.
- Its subagents are held to the same rules.

Heavy work on this machine goes through `peer_run`, the machine-wide run queue: tests, builds, benchmarks, anything using shared hardware. Runs go one at a time, in the order queued; a waiting agent sees who is ahead of it. Work on another computer doesn't need the queue: agents are told to run it with plain bash, and a `peer_run` command that is an `ssh` (or `mosh`) invocation, also behind `timeout`, `env`, `nice` or variable assignments, starts at once without a place in line. Each run executes in the same sandbox, in its own process group, with a timeout (600 s by default, 3600 s at most). When it ends, everything it started is killed, including processes that left its group but still hold the run's marker file. Mail never cuts a run short or costs it its place in line: it waits for the run to finish. Hubs aren't sandboxed and don't use the queue.

## Graph view

`/swarm-graph` opens a page in your browser that draws the swarm live: hubs, their agents, and the edges mail can travel. Members that aren't running are drawn hollow, a badge shows mail waiting, edges light up when a message crosses them, and recent mail is listed on the right. Click a running member to bring its herdr pane (`herdr agent focus`) or its kitty window to the front; drag members to arrange them.

The page is served by `bun src/cli.ts graph` on `http://127.0.0.1:7577/` (`PEER_MAIL_GRAPH_PORT` changes it), which `/swarm-graph` starts in the background. One server draws any swarm: `/swarm-graph` opens it on the session's own (`?swarm=2.0.0`); without that it draws the latest started. It stops by itself a minute after the page is closed.

## Install

```bash
cd ~/code/peer-mail && bun install
(cd view && uv sync)                 # the swarm view (Blueprint): Python 3.10+, through uv
omp plugin link ~/code/peer-mail
herdr plugin link ~/code/peer-mail   # the swarm view pane
```

New omp sessions load it; restart running ones.

## From a shell

```bash
bun src/cli.ts list                                  # every swarm: its label, members online or not, mail waiting
bun src/cli.ts send --swarm 2.0.0 reviewer "status?" # message a member as "human" (--swarm needed when there are several)
bun src/cli.ts history --swarm 2.0.0 reviewer        # what a member has received
bun src/cli.ts view                                  # open or focus a running hub's swarm view beside its herdr pane
```

`view` is for a view that is gone while its hub runs: closed, or lost when herdr restarted. With several hubs running in herdr it takes the hub's name, and `--swarm` for its swarm; a hub that isn't running has to be relaunched first (`omp --resume`, then `/swarm`, which opens its view). `bun link` in this directory puts the CLI on your PATH as `peer-mail`:

```bash
peer-mail view
```

## How it works

Everything is files under `~/.omp/peer-mail/` (`PEER_MAIL_DIR` moves it). Each swarm lives in `swarms/<name>/`:

| Path | Holds |
|---|---|
| `phase.json` | the current phase: id, label, who started it, when |
| `peers/<name>.json` | a member's phase, pid, directory, hub (null for a hub) and heartbeat (every 5 s; silent for 15 s means offline) |
| `inbox/<name>/<id>.json` | mail not yet received |
| `delivered/<name>/<id>.json` | mail received |
| `spawns/<id>.json` | a hub's request for a new agent, until that session starts and takes it |
| `plans/<hub>.json` | a hub's plan (`peer_plan`): tasks, owners, order |
| `steps/<name>.json` | an agent's steps for each task it owns (`peer_steps`) |

The run queue lives beside it, in `runs/`, so restarting the swarm doesn't drop waiting runs: `runs/<id>.json` is a queued run (the first one whose session is alive is running), `runs/<id>.mark` is the marker file its processes hold. Tickets of sessions that have died are dropped by the next reader.

`/startswarm` deletes its swarm's directory and writes a new phase. Every member action checks its phase against its swarm's `phase.json`, and peers and messages from another phase are ignored. Members check their inbox every second; a message is received by renaming it from `inbox/` to `delivered/`, so exactly one session gets it. `/swarm` decides its place holding `join.lock` (beside `swarms/`; one left by a session that died mid-join is broken after 5 s). A spawned agent finds its swarm by the spawn request its hub left (`PEER_MAIL_SPAWN` names it).

Older peer-mail kept its one swarm in `swarm/`. Until none of its members runs, newer sessions use it right there, under its label's name (`/swarm [2.0.0]` joins it, alongside the sessions on older code); after that it moves to `swarms/<its name>/` the first time a session looks for swarms.

| File | Does |
|---|---|
| `src/transport.ts` | the swarm mail directory: phases, members and their graph, send, receive, spawn requests |
| `src/inbox.ts` | one session's membership, and how a message reads to the agent |
| `src/kitty.ts` | kitty remote control: opening a split, focusing a member's window |
| `src/herdr.ts` | herdr: the swarm workspace, choosing the pane to split, starting and naming omp, focusing a member's pane |
| `view/` | the swarm view: Blueprint, with `sources/swarm.py` (reading the swarm, writing its document) and `swarm_view.py` (animation, details, notes); see `view/README.md` |
| `src/graph.ts`, `src/graph.html` | the graph view's server and page |
| `src/models.ts` | your omp roles, subscription usage, and which model a new agent gets |
| `src/sandbox.ts` | the sandbox (macOS `sandbox-exec`, Linux landlock + seccomp) spawned agents' commands run in |
| `src/queue.ts` | the run queue: waiting in line, running in the sandbox, killing what a run leaves behind |
| `src/quote.ts` | checking that a quote is the user's own words before it is relayed |
| `src/version.ts` | the hash of the plugin code a session loaded |
| `src/extension.ts` | the omp extension: the commands, mail delivery, the peer tools, and spawned agents' lockdown |
| `src/cli.ts` | the shell command |

## Limits

- One machine: sessions on different machines don't see each other.
- Who can message whom is fixed by the graph (vertex ↔ its hub, hub ↔ hub); isolation is by not joining.
- Spawning needs herdr, or kitty with a remote-control socket (see above); the graph's click-to-open likewise, and clicking a member that runs in neither only says so.
- The swarm view needs the hub to run in herdr with this directory linked as a herdr plugin (see Install).
- A message from another session is a request, not the user's instruction, unless it carries a verified `user` quote; each member's briefing says so.
- The sandbox and `peer_run` need macOS or Linux (Linux: x64 or arm64, and `python3`). Elsewhere a spawned agent's `bash` and `peer_run` are refused.
- The sandbox closes listening sockets, the mailbox, kitty and herdr, not shared files: agents working in the same repo or `/tmp` can still see each other's files. Outbound network is allowed. On Linux the graph view's port is not blocked.
- Linux landlock can only grant access, so the directories on the way down to the mailbox and the script directory (`/`, `/home`, `~`, `~/.omp`) are list-only inside a command: nothing new can be created directly in them, and mailbox file names can be listed (not read). Entries created there later are usable from the next command on. Landlock can't stop a connect to a unix socket either, so kitty's and herdr's sockets are closed only when the private mount namespace is available; Ubuntu's AppArmor restriction on unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns=1`) leaves them reachable, and the `herdr` command finds its default socket without the removed variables.
- A process that leaves a run's process group and also closes the marker file isn't found when the run ends; it stays sandboxed.
- `omp -p` runs have no slash commands, so they can't join.

## Development

```bash
bun test
bun run typecheck
```
