# Partner logins and the shared workspace

Each company on a shipment signs in as itself and works in one shared workspace. The
exporter gets the full platform; every partner gets a simple **My tasks** screen.

## Try it

```bash
npm run dev
```

1. Open http://localhost:5173 and choose **Exporter**.
2. In the sidebar, open **Partner tasks**, then click **Transporter** to open its login in
   a new tab. Put the two windows side by side.
3. As the transporter: **Accept**, **Upload document** (any file), **Mark done**.
4. The exporter's window updates on its own: a toast, Gate-in on the timeline and globe,
   and the next step handed to the customs broker.

Links that open a company directly: `/?as=transporter`, `/?as=broker`, `/?as=forwarder`,
`/?as=warehouse`, `/?as=exporter`. Each browser tab remembers its own company.
Autopilot demo links (`?autopilot=demo`) sign in as the exporter automatically.

## Who can do what

The server enforces the rules, not the buttons (`src/collab/model.ts`, `applyAction`):

| Action | Who |
|---|---|
| Accept or decline a task (decline needs a reason) | The company it was assigned to |
| Start, mark done | That company, once accepted |
| Mark done | Blocked until the task it waits on is done, and until its required document is uploaded |
| Upload a document | That company. The browser sends the file's name, size and SHA-256 of its bytes, not the file |
| Ask a question | That company |
| Answer a question, hand out a new task | The exporter only |
| See a task | The exporter sees all; a partner sees only its own tasks and their activity |

## How it works

- `server/collab.ts`: the workspace in memory, on the Vite dev and preview servers.
  `GET /api/collab/state`, `GET /api/collab/stream` (server-sent events, filtered per
  company), `POST /api/collab/action`, `POST /api/collab/reset`.
- `src/collab/store.ts`: the signed-in company (per tab), the live connection, `act()`.
- `src/collab/bridge.ts`: in the exporter's window, partner changes become toasts, and a
  finished task moves its milestone (gate-in, LEO, VGM, e-BL).
- UI: `src/components/collab/` (login screen, My tasks, the exporter's drawer).

## Limits (say these if asked)

- **Demo login.** The company is named in the request; there are no passwords. In
  production, people sign in with a one-time code by phone and the server reads the
  company from the signed session.
- **In memory.** Restarting the server resets the tasks. Production would use a database
  with an event log.
- **Files are fingerprinted, not stored.** The hash proves which file was shared; storage
  with a virus scan comes next.
- **Milestones follow live events.** An exporter window opened after a partner finished
  a task shows it in Partner tasks, but not on the timeline.
