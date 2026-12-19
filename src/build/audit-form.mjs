// The one audit entry form, rendered identically on `/` and `/audit`. The
// host wraps it: the homepage puts it in `.board-controls` beside the board,
// `/audit` in `.audit-hero` under the page's heading and lede. The form owns
// no heading of its own.
//
// Without JavaScript the form is a GET to /audit?lane=&target= that only
// prefills the audit page; nothing transacts. With it, /js/audit-entry.js
// takes the submit click: it validates the target for the lane, flips the
// segment when the target's shape belongs to the other lane, acquires the
// Turnstile token on that click, and navigates to the progress page.
//
// The segment radios carry the page-scope ids (`s-cli`, `s-web`), so the one
// control that picks the lane also swaps every `[data-s]` pane on the page
// and restores the visitor's saved surface.
//
// The website pane holds two choices. Following declared hosts is on by
// default; unticking it makes the run transient, so the client disables the
// listing box and points its description at the note saying why. The note
// starts hidden and undescribed because a description referenced while
// hidden is still announced.

import { auditPath } from '../shared/audit-routes.ts';
import { escHtml } from '../shared/esc-html.ts';

const CLI_EXAMPLES = [
  'ripgrep',
  'cargo binstall ouch',
  'npm install -g cowsay',
  'pip install black',
  'uv tool install rclone',
  'https://github.com/cli/cli',
];

const WEB_EXAMPLES = ['anc.dev', 'modelcontextprotocol.io'];

function chip(example) {
  const label = example.replace(/^https:\/\//, '');
  return `<button type="button" class="live-score__chip" data-audit-example="${escHtml(example)}" aria-label="Try example: ${escHtml(label)}"><code>${escHtml(label)}</code></button>`;
}

function examples(list) {
  return `or try ${list.map(chip).join(', ')}.`;
}

/**
 * The form markup.
 *
 * @param {object} args
 * @param {string} args.idPrefix - scopes the input and help ids to their page
 * @param {'web'|'cli'=} args.lane - the lane whose radio is checked in the served markup
 * @returns {string}
 */
export function renderAuditForm({ idPrefix, lane = 'web' }) {
  const inputId = `${idPrefix}-target`;
  const helpId = `${idPrefix}-help`;
  const followHelpId = `${idPrefix}-follow-help`;
  const listingNoteId = `${idPrefix}-listing-note`;
  return `<form class="audit-form" method="get" action="${auditPath()}" novalidate data-audit-form>
  <div class="seg" role="radiogroup" aria-label="What to audit">
    <input type="radio" name="lane" value="web" id="s-web"${lane === 'web' ? ' checked' : ''} /><label for="s-web">Website</label>
    <input type="radio" name="lane" value="cli" id="s-cli"${lane === 'cli' ? ' checked' : ''} /><label for="s-cli">CLI</label>
  </div>
  <div class="board-try audit-form__row">
    <input id="${inputId}" name="target" type="text" autocomplete="off" spellcheck="false" placeholder="anc.dev" data-placeholder-web="anc.dev" required aria-label="A CLI tool, an install command, a GitHub URL, or a website" aria-describedby="${helpId}" data-audit-target />
    <button type="submit" class="btn btn--primary" data-audit-submit>Audit</button>
  </div>
  <div class="audit-form__web" data-s="web">
    <label class="audit-hero__optin">
      <input type="checkbox" name="follow_declarations" value="true" checked aria-describedby="${followHelpId}" data-audit-follow />
      Include hosts this site declares (MCP server, API)
    </label>
    <p id="${followHelpId}" class="audit-form__note">anc sends a few requests to each host the site points to. Unchecked, the result is not saved or listed.</p>
    <label class="audit-hero__optin">
      <input type="checkbox" name="public_listing" value="true" data-audit-listing />
      List this site on the public web leaderboard
    </label>
    <p id="${listingNoteId}" class="audit-form__note" data-audit-listing-note hidden>Results without declared hosts are not saved or listed.</p>
  </div>
  <p id="${helpId}" class="live-score__help">
    <span data-s="cli">${examples(CLI_EXAMPLES)}</span>
    <span data-s="web">${examples(WEB_EXAMPLES)}</span>
  </p>
  <p class="live-score__status" data-audit-status role="status" aria-live="polite" hidden></p>
</form>`;
}
