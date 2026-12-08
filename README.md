# dsh-context-gauge (Context reminder)

A slim context reminder for DeepSeek Harness. A bar above the composer appears
only when context usage reaches the configured thresholds; opening an older,
already-heavy session also raises one small notice with a Compact button.

![Context reminder preview](docs/preview.png)

[中文说明](README.zh.md)

## What it does

- Below the warning threshold, nothing is rendered.
- At the warning threshold, an amber bar shows the context percentage, a thin
  usage track, and a `Compact` button.
- At the danger threshold, the bar turns red with a restrained breathing
  outline. With `prefers-reduced-motion`, that becomes a static red ring.
- The bar is intentionally quiet: no token counts, no advice paragraph, no
  extra actions.
- `Compact` runs the existing `/compact` command through the public session
  command face. It does not type into the draft, send a message, or change
  compaction configuration.
- While a turn is running, `Compact` does not fire. Clicking it then shows a
  short reminder to compact after the turn finishes.
- If `/compact` is not mounted, the bar reports that instead of sending
  `/compact` as an ordinary message.

## Reopen reminder

When a session whose last activity predates the current page is opened with
context at or above the warning threshold, a small notice appears in the center
of the window:

> This session has a lot of context. At 52%, compact before continuing.

It includes the percentage, a `Compact` button, and a close control. It is
raised on opening the session, not on sending a message, and it is skipped
while a turn is running.

The notice is one-shot per session in the current browser session, so a page
refresh does not repeat it. A fresh DSH window can raise it again. Newly
created sessions never trigger it.

The reopen notice can be switched off in settings without affecting the bar
above the composer. The current DSH client has no public toast service, so this
notice is a small plugin-owned card rendered in a React portal.

## Install

This repository is a DSH bundle. It has **no build step and no install
scripts**. The browser module is plain JavaScript loaded directly by DSH.

### From GitHub

1. In DSH, open **Plugins → Add plugin**.
2. Paste the repository URL, for example
   `https://github.com/shepherdviolet/dsh-context-gauge`.
3. Install

### From a local checkout

1. Download this project: https://github.com/shepherdviolet/dsh-context-gauge
1. In DSH, open **Plugins → Add plugin**, paste the project path
3. Install

## Settings

Open **Plugins → Installed → dsh-context-gauge → Configure**.

| Setting | Default | Meaning |
| --- | ---: | --- |
| Warning threshold | 30% | Bar appears in amber at or above this context usage. |
| Danger threshold | 50% | Bar turns red and gains the breathing outline. |
| Reopen reminder | On | Show the centered notice once when an older, heavy session is opened. |

The values are validated so warning is lower than danger. The reopen switch is
part of the same form and applies when you save. Settings are stored in the
current browser profile (`localStorage`), so they survive reloads and DSH
restarts. Clearing site data resets them to 30% / 50% and reminder on.

## Compaction requirement

The button calls the existing `/compact` command. Some Web/Desktop profiles
disable the root compaction rows. In that case the bar reports that the command
is unavailable and leaves the conversation untouched.

Enable `@deepseek-ai/dsh-command-compact` together with a compaction backend
(such as `@deepseek-ai/dsh-compaction-basic`) in the Plugins page. For manual
compaction only, set the backend's `auto` to `false`. This plugin does not
enable or change compaction on its own.

## How it reads context

The bar uses the public `contextPressure` projection, the same source as DSH's
built-in context meter. It prefers `projectedTokens` (what the next request is
expected to cost) and falls back to `pressureTokens`. No model call is made.

If the projection has no usable value yet — for example, before the first
provider response in a new session — the bar stays hidden.

## Compatibility

- Uses the public `conversation.input.dock` list slot, registered with the
  unique id `dsh-context-gauge-warning` and `order: 30`.
- Renders additive content: it does not replace the Todo row, the queue row, or
  any built-in composer control.
- Uses theme tokens (`--dsw-alias-*`); it follows light/dark mode and the
  user's font-size settings.
- No runtime dependency on another plugin. If `contextPressure`, the session
  command face, or the plugin-page settings slot is unavailable, the bar still
  renders and the compact action reports the missing capability.
- The reopen notice uses the public `react-dom` module from the browser module
  table; DSH ships it.

## Interactions to know

- The bar lives **above** the composer, not below it. That is the stable
  full-width seat. It sits below the Todo and queue rows when they are present.
- It appears and disappears at the thresholds, so the composer moves by the
  height of the bar at that moment. There is a 160 ms fade/slide; the layout
  change itself is not animated.
- Automatic compaction may run before the danger threshold on small context
  windows. When it does, the bar drops back to normal; the automatic behavior
  already handled the pressure.
- The percentage is an estimate from the token meter, not a billing record.
- The reopen notice is browser-local and depends on the Session list reporting
  the last activity timestamp.

## Development

There is nothing to compile.

```text
client.js          browser module: slots, bar, reopen notice, settings page
index.js           empty host half; the bundle row needs it
cordis.patch.yml   inserts the bundle row
locale/*.json      plugin title, description, and detail document paths
docs/              detail pages and preview artwork
test/smoke.mjs     dependency-free smoke test
```

To try a change, edit `client.js` and refresh the local bundle and page. A DSH
restart is only needed if the Host half changes.

```bash
node test/smoke.mjs
```

## License

MIT. See [LICENSE](LICENSE).