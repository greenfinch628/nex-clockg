# nex-clockg

A standalone GNOME Shell desktop analog clock. The face contains no branding.
By default it draws above the wallpaper and below application windows on the primary monitor.
Enable Always on Top to keep it visible above normal application windows.
Simple Clock and other installed extensions are left untouched.

![White clock](docs/screenshots/white-200@1x.png)
![Black clock](docs/screenshots/black-200@1x.png)

These two images are deterministic Cairo renderer previews, not desktop captures.
See [verification notes](docs/VERIFICATION.md) for the runtime test scope.

## Screenshots

![White analog clock on the desktop wallpaper](docs/screenshots/desktop-clock.png)

The clock on the desktop with a white face, all twelve numerals, minute markers,
a dark gray bezel, black hour and minute hands, and a red seconds hand.

![nex-clockg preferences showing appearance, desktop position and seconds-hand settings](docs/screenshots/preferences.png)

The preferences dialog shows a 160-logical-pixel white clock with all twelve
numerals and minute markers enabled. It is positioned in the bottom-right corner
with 24 logical pixels of padding from the right and bottom edges. The seconds
hand is configured for a smooth sweep at 30 frames per second.

This preferences screenshot predates the Always on Top and Show Second Hand
switches. The current version includes Always on Top under Desktop position (default Off) and
Show Second Hand under Seconds hand (default On).

## Compatibility

The extension allows GNOME Shell 50 and 51. Fedora 44 / GNOME Shell 50.6 is
runtime-tested. Fedora 45 / GNOME Shell 51 is enabled in metadata at the user's
request, but no GNOME 51 runtime is available here to verify behavior.

Left-click cycling requires **Desktop Icons NG (DING) to be disabled**. DING
routes desktop clicks directly to its Wayland client, bypassing the clock gesture.
The user accepted version 1.4.0 with DING disabled; DING compatibility remains open.

## Install

Required runtime components: GNOME Shell 50 or 51, GJS, GTK4 and libadwaita.
Packaging requires Python 3 and `glib-compile-schemas` (Fedora `glib2`).
No root access or system-wide configuration changes are needed.

From `/home/rczys/Applications/nex-clockg`:

```sh
./scripts/install.sh
```

Log out and back in so Shell discovers the extension, then run:

```sh
gnome-extensions enable nex-clockg@greenfinch628.github.io
gnome-extensions prefs nex-clockg@greenfinch628.github.io
```

The UUID is `nex-clockg@greenfinch628.github.io`. Installation writes only its
own directory under `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions`.
The installer builds the ZIP first and backs up any previous installation of
this UUID under the user data directory's `nex-clockg/backups` folder.

Alternatively, install the packaged ZIP with:

```sh
gnome-extensions install dist/nex-clockg@greenfinch628.github.io.shell-extension.zip
```

Use the script above for recoverable updates. After updating, log out and back
in to load the new JavaScript; then enable the extension if needed. Existing
clock settings persist. To disable it:

```sh
gnome-extensions disable nex-clockg@greenfinch628.github.io
```

## Preferences

| Preference | Default | Choices |
| --- | --- | --- |
| Diameter | 200 logical px | 120–400 |
| Face | White | White / black |
| Numerals | All 12 | All 12 / 12, 3, 6, 9 |
| Show Second Hand | On | On / off |
| Seconds movement | Smooth | Smooth / tick |
| Smooth refresh rate | 30 FPS | 15–30 FPS |
| Minute markers | On | On / off |
| Always on Top | Off | Off / on |
| Location | Top Right | Top Left / Top Right / Bottom Left / Bottom Right |
| Padding | 24 px horizontally and vertically | 0–4000 logical px from selected corner |

Changes apply immediately and are stored in the extension's own GSettings path,
`/org/gnome/shell/extensions/nex-clockg/`. The selected corner and padding use the primary monitor's
work area and follows work-area and monitor changes. Offsets are clamped to the
available area. Left-click anywhere on the visible circular face to cycle
**Smooth → Tick → Disabled → Smooth**. The cycle reads the current settings,
applies immediately, and persists through GSettings. Re-enabling through this
cycle always selects Smooth. Right-click retains the desktop context menu, and
middle-click retains its existing behavior. The widget is not draggable, and
dragging across the face does not change the mode.
It hides in overview and on the lock screen. Application windows cover it when Always on Top is Off (the default for both new
and existing installations). Switching this preference reparents the same actor
immediately, preserving position, size, appearance and saved settings. On places
it above normal windows but below Shell chrome and modal/top windows. Both modes
hide during overview and lock. The drawing actor remains non-reactive; a primary-click
gesture handles mode cycling without taking over right- or middle-clicks. GNOME 51 is allowed but remains
unverified at runtime.

Logical pixels scale with the desktop. St.DrawingArea supplies the scale-aware
Cairo context; the renderer does not apply a second monitor scale.

To minimize performance impact, disable **Show Second Hand** in preferences.
This stops second-hand animation and reduces scheduled clock updates to once
per minute while keeping the hour and minute hands current.

With Show Second Hand enabled (the default), each frame reads the system clock
directly, including fractional seconds in smooth mode. Tick mode recomputes the
next real second boundary after every callback. Turning Show Second Hand off
hides the red hand and stops its smooth/tick updates immediately. Only one
minute-aligned timeout remains for the hour and minute hands, whose positions
advance once per minute. No second-hand angles are calculated in this mode.
Movement and Smooth refresh rate stay visible but are grayed out while the hand
is off; their saved values are restored when it is turned back on.

Every mode computes time from the current wall clock instead of accumulating
an artificial time. Switching modes removes the previous timeout before creating
its replacement. Animation stops when the actor is unmapped or explicitly hidden.
A window covering the widget does not currently suspend its updates.

60 FPS is intentionally omitted: 30 FPS is the tested initial target, and there
is no comparative performance evidence yet to justify the additional redraws.

## Development and packaging

```sh
./scripts/check.sh
./scripts/package.sh
```

The first command validates schemas and JS syntax, tests clock math, scheduling and second-hand rendering,
renders both themes at five sizes and two scales, and builds the ZIP under `dist/`.
The ZIP contains only runtime files, schema source and compiled schema, and license.

The optional GNOME 50 integration test requires a functioning headless Mutter
backend, Python PyGObject, a session D-Bus daemon, GTK4 and libadwaita:

```sh
./tools/shell-session.sh
```

It creates private XDG data/config/runtime directories under `/tmp`, starts a
separate headless Shell and tests settings, actual repaint rates, overview behavior,
cleanup, preferences, real pointer mode cycling, right-click desktop menus in both
stacking modes, and drag suppression. A transparent desktop-client test exercises
hit testing but does not reproduce DING's native client input routing. A temporary helper extension enables Shell Eval only
inside that isolated session. The helper is never included in the release ZIP.
`./tests/persistence.sh` separately verifies settings across private dconf sessions.

The integration test stops its Shell on exit and retains its temporary logs for inspection.

## Release

Version 1.4.0 was accepted on December 3, 2026, with DING disabled. Repository:
`greenfinch628/nex-clockg`. See `docs/VERIFICATION.md` for tested behavior and
remaining platform limitations. The distribution is
`dist/nex-clockg@greenfinch628.github.io.shell-extension.zip`; the existing
installation scripts and archive layout are unchanged.

License: MIT.
