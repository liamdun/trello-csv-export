# Trello CSV Export (free)

A [Tampermonkey](https://www.tampermonkey.net/) userscript that adds an **Export CSV**
button to any Trello board and downloads a CSV that matches Trello's premium
"Export as CSV" output — **byte-for-byte** — without a paid plan.

## How it works

Trello's paid CSV export is just a reformatting of data your browser can already
read. When you're logged in, appending `.json` to a board URL returns the board's
full data, authenticated by your existing session cookie:

```
https://trello.com/b/<shortLink>.json
```

This script fetches that JSON, flattens it to one row per card, and builds the CSV
entirely in your browser. No API key, no paid plan, no server, nothing leaves your
machine.

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click to install the script:
   **[trello-csv-export.user.js](https://raw.githubusercontent.com/liamdun/trello-csv-export/main/trello-csv-export.user.js)**
   (Tampermonkey will show its install page.)
3. Open any Trello board while logged in → click the **Export CSV** button
   (bottom-right) → a `<board-name>-YYYY-MM-DD.csv` downloads.

Auto-updates are enabled via `@updateURL` / `@downloadURL`, so Tampermonkey will
offer new versions when they're published.

## What's in the CSV

One row per open (non-archived) card, matching Trello's premium column order:

`Card ID, Card Name, Card URL, Card Description, Labels, Members, Due Date,
Attachment Count, Attachment Links, Checklist Item Total Count,
Checklist Item Completed Count, Vote Count, Comment Count, Last Activity Date,
List ID, List Name, Board ID, Board Name, Archived, Start Date, Due Complete,
Due Reminder` — followed by any **custom fields** on the board (read dynamically,
so it works on any board).

Details matched to Trello's own export:

- **Labels** as `Name (color)`; **Members** as usernames.
- Full card URLs (with the slug), not the short form.
- Attachment download links, checklist/comment/vote counts.
- Custom-field values (dropdown, text, number, checkbox, date).
- Trello's spreadsheet formula-injection guard (a `-1` reminder becomes `'-1`,
  while a plain `1440` stays bare).
- UTF-8 (no BOM), LF line endings, and Trello-style selective quoting.

## Scope & limitations

- Exports **open cards on the current board** (archived cards/lists are skipped).
- The board `.json` endpoint can truncate very large boards (~1000+ cards). Typical
  boards are unaffected.
- Not affiliated with or endorsed by Trello/Atlassian.

## Development

It's a single file: [`trello-csv-export.user.js`](trello-csv-export.user.js). Edit it,
bump `@version`, and Tampermonkey users will get the update.

## License

[MIT](LICENSE)
