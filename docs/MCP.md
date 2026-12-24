# Let an AI assistant plan and update your data (MCP)

The MCP server lets Claude, or another MCP client on the same computer, read and edit your planner.

It works on your Cloud Sync data in Firestore, signed in as you, so `firestore.rules` still apply.

1. Run `bun install`, then `npm run dev`, and open http://localhost:3000. Under **Profile**, sign in, turn on Cloud Sync and choose **Connect AI assistant**.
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

AI edits appear on every device with Cloud Sync on, usually within a second or two. NomadHQ does not need to stay open.

| Tools | Purpose |
| --- | --- |
| `get_overview`, `search_destinations`, `get_destination`, `get_country`, `get_trip`, `list_saved_places` | Read your planner |
| `create_trip`, `add_stay`, `update_stay`, `remove_stay`, `add_expense` | Plan trips |
| `list_research`, `save_research` | Read, add and sort research inbox items |
| `add_destination` | Add a city or area to any country |
| `save_place` | Add or update a place |
| `update_destination_info` | Correct visa, cost, season or safety facts; needs a source link and date |
| `undo_last_change` | Undo recent AI edits, up to 20 |

Notes:

- Keep your AI client's approval prompt on for the tools that change data, so you confirm each edit.
- The AI provider you connect can read the planner data these tools return.
- **Connect AI assistant** only appears when the app runs on the same computer. It saves a sign-in key and the undo history in `~/.nomadhq`, readable only by your user account. The key gives access to your planner, so never share or commit it.
- **Disconnect AI assistant** deletes both. Signing out of the app does not.
- If another device changes a record at the same moment, the AI edit is retried on the new version rather than overwriting it.
- Preferences, notes on countries and cities, collections, lifestyle plans and visa logs are read-only for the AI.
- Set `NOMADHQ_DATA_DIR` to use another folder, for both the app and the MCP server.

## Testing

`npm test` skips the MCP integration test unless the Firebase Auth and Firestore emulators are running. Start them with the named database from `firebase-applet-config.json` using `firestore.rules`, then run it with `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`. Restart the emulators after changing the rules: they do not reload for a named database.
