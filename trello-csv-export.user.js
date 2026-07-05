// ==UserScript==
// @name         Trello CSV Export (free)
// @namespace    https://github.com/liamdun/trello-csv-export
// @version      2.0.0
// @description  Export the current Trello board to CSV, matching Trello's premium export (no paid plan needed)
// @author       liamdun
// @match        https://trello.com/b/*
// @run-at       document-idle
// @grant        none
// @license      MIT
// @homepageURL  https://github.com/liamdun/trello-csv-export
// @supportURL   https://github.com/liamdun/trello-csv-export/issues
// @updateURL    https://raw.githubusercontent.com/liamdun/trello-csv-export/main/trello-csv-export.user.js
// @downloadURL  https://raw.githubusercontent.com/liamdun/trello-csv-export/main/trello-csv-export.user.js
// ==/UserScript==

(function () {
  'use strict';

  const BTN_ID = 'tcsv-export-btn';

  // ---- CSV helpers ---------------------------------------------------------

  // Trello-style quoting: only wrap a field in quotes when it actually needs it
  // (contains a comma, quote, or newline). Empty/plain values are written bare.
  function toCsvValue(value) {
    if (value === null || value === undefined) return '';
    let s = String(value);
    if (s === '') return '';
    // Spreadsheet formula-injection guard, matching Trello: prefix values that
    // begin with = + - @ with an apostrophe (e.g. -1 -> '-1). Plain numbers
    // like 1440 are left untouched.
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function rowsToCsv(rows) {
    // LF line endings + a trailing newline, matching Trello's export
    // byte-for-byte (its CSV is Unix-style, with no carriage returns).
    return rows.map((r) => r.map(toCsvValue).join(',')).join('\n') + '\n';
  }

  // ---- URL / fetch ---------------------------------------------------------

  function boardShortLinkFromUrl() {
    // Board URLs look like /b/<shortLink>/<slug>
    const parts = location.pathname.split('/').filter(Boolean);
    const bIndex = parts.indexOf('b');
    if (bIndex === -1 || !parts[bIndex + 1]) return null;
    return parts[bIndex + 1];
  }

  async function fetchBoard() {
    const shortLink = boardShortLinkFromUrl();
    if (!shortLink) throw new Error('Could not find a board in the current URL.');

    const jsonUrl = `https://trello.com/b/${shortLink}.json`;
    const res = await fetch(jsonUrl, { credentials: 'include' });
    if (!res.ok) {
      throw new Error(
        `Trello returned ${res.status} when fetching board data. ` +
          `Make sure you're logged in and have access to this board.`
      );
    }
    return res.json();
  }

  // ---- Value formatting ----------------------------------------------------

  // Trello renders labels as "Name (color)"; unnamed labels fall back to color.
  function formatLabel(lbl) {
    if (!lbl) return '';
    const name = lbl.name || '';
    const color = lbl.color || '';
    if (name && color) return `${name} (${color})`;
    return name || color;
  }

  // Build the ordered custom-field definitions (Effort, Priority, etc.), each
  // with a map from option id -> display text for dropdown ("list") fields.
  function buildCustomFieldDefs(board) {
    return (board.customFields || [])
      .slice()
      .sort((a, b) => (a.pos || 0) - (b.pos || 0))
      .map((def) => {
        const optById = new Map();
        (def.options || []).forEach((o) =>
          optById.set(o.id, (o.value && o.value.text) || '')
        );
        return { id: def.id, name: def.name || '', optById };
      });
  }

  function resolveCustomFieldValue(def, item) {
    if (!item) return '';
    if (item.idValue) return def.optById.get(item.idValue) || '';
    const v = item.value || {};
    if (v.text != null) return v.text;
    if (v.number != null) return v.number;
    if (v.checked != null) return v.checked; // "true" / "false"
    if (v.date != null) return v.date;
    return '';
  }

  // ---- Flatten board -> CSV rows (matches Trello's premium export) ---------

  const FIXED_HEADER = [
    'Card ID',
    'Card Name',
    'Card URL',
    'Card Description',
    'Labels',
    'Members',
    'Due Date',
    'Attachment Count',
    'Attachment Links',
    'Checklist Item Total Count',
    'Checklist Item Completed Count',
    'Vote Count',
    'Comment Count',
    'Last Activity Date',
    'List ID',
    'List Name',
    'Board ID',
    'Board Name',
    'Archived',
    'Start Date',
    'Due Complete',
    'Due Reminder',
  ];

  function buildRows(board) {
    const listById = new Map();
    (board.lists || []).forEach((l) => listById.set(l.id, l));

    const labelById = new Map();
    (board.labels || []).forEach((l) => labelById.set(l.id, l));

    const memberById = new Map();
    (board.members || []).forEach((m) =>
      memberById.set(m.id, m.username || m.fullName || '')
    );

    const cfDefs = buildCustomFieldDefs(board);
    const boardId = board.id || '';
    const boardName = board.name || '';

    const rows = [FIXED_HEADER.concat(cfDefs.map((d) => d.name))];

    (board.cards || []).forEach((card) => {
      if (card.closed) return; // open cards only

      const list = listById.get(card.idList);
      if (list && list.closed) return; // skip cards in archived lists

      const badges = card.badges || {};

      const members = (card.idMembers || [])
        .map((id) => memberById.get(id))
        .filter(Boolean)
        .join(', ');

      const labels = (card.idLabels || [])
        .map((id) => formatLabel(labelById.get(id)))
        .filter(Boolean)
        .join(', ');

      const attachmentLinks = (card.attachments || [])
        .map((a) => a.url)
        .filter(Boolean)
        .join(', ');

      // Raw value; toCsvValue applies Trello's formula-injection guard (so a
      // -1 reminder becomes '-1, but a positive 1440 stays bare).
      const reminder =
        card.dueReminder === null || card.dueReminder === undefined
          ? ''
          : card.dueReminder;

      const cfItemById = new Map();
      (card.customFieldItems || []).forEach((it) =>
        cfItemById.set(it.idCustomField, it)
      );

      const row = [
        card.id || '',
        card.name || '',
        card.url || card.shortUrl || '',
        card.desc || '',
        labels,
        members,
        card.due || '',
        badges.attachments != null ? badges.attachments : 0,
        attachmentLinks,
        badges.checkItems != null ? badges.checkItems : 0,
        badges.checkItemsChecked != null ? badges.checkItemsChecked : 0,
        badges.votes != null ? badges.votes : 0,
        badges.comments != null ? badges.comments : 0,
        card.dateLastActivity || '',
        card.idList || '',
        list ? list.name || '' : '',
        boardId,
        boardName,
        'false',
        card.start || '',
        card.dueComplete ? 'true' : 'false',
        reminder,
      ];

      cfDefs.forEach((def) =>
        row.push(resolveCustomFieldValue(def, cfItemById.get(def.id)))
      );

      rows.push(row);
    });

    return rows;
  }

  // ---- Download ------------------------------------------------------------

  function downloadCsv(csv, boardName) {
    // No BOM: Trello's own export is UTF-8 without one, so we match it exactly.
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const date = new Date().toISOString().slice(0, 10);
    const safeName = (boardName || 'trello-board')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim();

    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}-${date}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---- Button --------------------------------------------------------------

  async function onExportClick(btn) {
    if (btn.dataset.busy === '1') return;
    const original = btn.textContent;
    btn.dataset.busy = '1';
    btn.textContent = 'Generating…';
    try {
      const board = await fetchBoard();
      const rows = buildRows(board);
      if (rows.length <= 1) {
        alert('No open cards found on this board.');
        return;
      }
      downloadCsv(rowsToCsv(rows), board.name);
    } catch (err) {
      console.error('[Trello CSV Export]', err);
      alert('Export failed: ' + (err && err.message ? err.message : err));
    } finally {
      btn.dataset.busy = '0';
      btn.textContent = original;
    }
  }

  function createButton() {
    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.textContent = 'Export CSV';
    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      zIndex: '9999',
      padding: '8px 14px',
      background: '#0c66e4',
      color: '#fff',
      border: 'none',
      borderRadius: '6px',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
    });
    btn.addEventListener('click', () => onExportClick(btn));
    return btn;
  }

  function ensureButton() {
    // Only show on board pages.
    if (!boardShortLinkFromUrl()) {
      const existing = document.getElementById(BTN_ID);
      if (existing) existing.remove();
      return;
    }
    if (!document.getElementById(BTN_ID)) {
      document.body.appendChild(createButton());
    }
  }

  // Trello is a React SPA: it re-renders and navigates between boards without a
  // full reload, which can drop our button. Re-add it whenever the DOM changes.
  const observer = new MutationObserver(() => ensureButton());
  observer.observe(document.body, { childList: true, subtree: true });

  ensureButton();
})();
