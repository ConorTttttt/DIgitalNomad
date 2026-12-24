# Let an AI assistant plan and update your data (MCP)

The MCP server lets Claude, or another MCP client on the same computer, read and edit your planner.

1. Run `bun install`, then `npm run dev` and open http://localhost:3000 once. The header shows **AI Sync On**, and your data is copied to `data/nomadhq.json`, which git ignores.
2. Connect your client:
   - **Claude Code:** run `claude` in this folder and approve the `nomadhq` server from `.mcp.json`.
   - **Claude Desktop:** add this to `claude_desktop_config.json`, with your real path, then restart it:

     ```json
     {
       "mcpServers": {
         "nomadhq": {
           "command": "node",
           "args": ["/path/to/DIgitalNomad/node_modules/tsx/dist/cli.mjs", "/path/to/DIgitalNomad/mcp/server.ts"]
         }
       }
     }
     ```

AI edits appear in an open app within a few seconds. If the app is closed, they appear next time you open it with the server running.

| Tools | Purpose |
| --- | --- |
| `get_overview`, `search_destinations`, `get_destination`, `get_trip`, `list_saved_places` | Read your planner |
| `create_trip`, `add_stay`, `update_stay`, `remove_stay`, `add_expense` | Plan trips |
| `save_place` | Add or update a place |
| `update_destination_info` | Correct visa, cost, season or safety facts; needs a source link and date |
| `undo_last_change` | Undo recent AI edits, up to 20 |

Notes:

- Keep your AI client's approval prompt on for the tools that change data, so you confirm each edit.
- The AI provider you connect can read the planner data these tools return.
- Sync has no login, so it only works in a browser on the computer running NomadHQ. Phones and hosted copies keep using their own browser storage.
- If two sides change the same field at once, the browser's version wins. Other changes from both sides are kept.
- Set `NOMADHQ_DATA_DIR` to store the data elsewhere, for both the app and the MCP server.
