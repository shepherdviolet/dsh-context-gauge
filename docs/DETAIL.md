# Context reminder

A slim, full-width context-usage bar that sits above the DSH composer and stays
hidden until the reading is worth your attention.

![Context reminder preview](preview.png)

## Behavior

| Context usage | Result |
| --- | --- |
| Below the warning threshold | Nothing is rendered |
| Warning threshold or above | Amber bar, a 2 px usage track, and a `Compact` button |
| Danger threshold or above | Red bar with a quiet breathing outline; a static red ring under reduced motion |

Only the percentage is shown. There are no token counts, no advice sentence in
the bar, and no secondary actions. The `Compact` button runs the existing
`/compact` command; it never types into the draft or sends a message.

The button does not fire while the current turn is running. If it is clicked
then, the bar shows a short reminder to compact after the turn finishes. If
`/compact` is not mounted, the bar says so instead of sending `/compact` as an
ordinary message.

## Reopen reminder

When a session with activity before this page opened is opened with context at
or above the warning threshold, a small notice appears in the center of the
window. It says the session has a lot of context, shows the percentage, and
offers the same `Compact` button.

- It is raised when opening the session, not when sending a message.
- It appears at most once per session in the current browser session, so a page
  refresh does not repeat it. A fresh DSH window can raise it again.
- It is skipped while a turn is running.
- Newly created sessions never trigger it.
- It can be switched off in settings; the bar above the composer is unaffected.
- It is a plugin-owned card because the current DSH client exposes no public
  toast service.

## Settings

The plugin page exposes three values:

- Warning threshold, default `30%`
- Danger threshold, default `50%`
- Reopen reminder, default on

Values are stored in the current browser profile and apply when saved. Warning
must be lower than danger. Turning the reopen reminder off does not hide or
disable the bar above the composer.

## Data and boundaries

- Reads the public `contextPressure` projection, preferring `projectedTokens`.
- Hidden until a provider-backed context reading exists.
- Uses the additive `conversation.input.dock` list slot with the unique id
  `dsh-context-gauge-warning`, so it does not replace the Todo row, the queue
  row, or built-in composer controls.
- Calls the public session command face. It does not enable compaction or
  change compaction configuration.
- No build step, no install scripts, and no runtime dependency on another
  plugin. The reopen notice also needs the public `react-dom` module from the
  browser module table; DSH ships it.

## Limits

- The percentage is a token-meter estimate, not a bill.
- Automatic compaction may run before the danger threshold on small windows.
- The bar appears above the composer; the composer shifts by the bar's height
  when the bar appears or disappears.
- The reopen notice is browser-local and depends on the Session list reporting
  the last activity timestamp.
- Settings are local to the current browser profile.