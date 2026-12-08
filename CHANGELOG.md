# Changelog

## 0.1.2 — 2026-12-08

- Moved the reopen notice to the exact center of the window.
- Added a settings switch to turn the reopen notice off without disabling the
  context bar.
- Included the reopen state in the plugin-page settings summary.
- Reduced the notice width and gave it a stronger centered shadow.

## 0.1.1 — 2026-12-08

- Renamed the Chinese plugin title to `上下文提醒`.
- Removed the icon from the compact button; it now reads only `压缩`.
- Stopped the usage track before the compact button.
- Rounded the bar frame a little more and made the danger breathing outline
  more visible.
- Blocked compact clicks while the turn is running, with a short inline
  reminder.
- Added a one-shot reopen notice for older sessions with high context usage.
- Split public README guidance from owner-specific maintenance notes.

## 0.1.0 — 2026-12-08

- Initial release.
- Adds the hidden-until-threshold context bar above the composer.
- Amber warning and red danger states, with a breathing outline at danger.
- One-click `/compact` action through the public session command face.
- Plugin-page settings for the warning and danger percentages, stored in the
  browser profile.
- No build step, no install scripts, and no runtime plugin dependencies.