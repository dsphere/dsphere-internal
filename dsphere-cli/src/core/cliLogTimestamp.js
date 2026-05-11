/**
 * Shared CLI log timestamp formatting (matches console patching in cli.js).
 *
 * Always returns the short `HH:mm:ss` format for console output.
 * File-level logging (runner log files) uses its own ISO timestamps
 * via `new Date().toISOString()` in main.js.
 */

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** @returns {string} `12:34:56` */
export const formatCliLogTimestamp = () => {
    const now = new Date();
    return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

/** First argument to `console.log(prefix, ...)` — no trailing space after `]`. */
export const cliLogTimestampConsolePrefix = () => `[${formatCliLogTimestamp()}]`;

/** Prefix for raw `stdout`/`stderr` writes; trailing space after `]`. */
export const cliLogTimestampLinePrefix = () => `[${formatCliLogTimestamp()}] `;
