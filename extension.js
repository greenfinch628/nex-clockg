import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {drawClock} from './lib/clockRenderer.js';
import {nextDelay} from './lib/timing.js';
import {clockPosition} from './lib/placement.js';

export default class NexClock extends Extension {
    enable() {
        this._signals = [];
        this._timer = 0;
        try {
            this._settings = this.getSettings();
            this._actor = new St.DrawingArea({style_class: 'nex-clockg', reactive: false,
                accessible_name: 'Analog clock'});
            this._connect(this._actor, 'destroy', () => {
                this._actor = null;
                this.disable();
            });
            this._connect(this._actor, 'repaint', area => {
                const cr = area.get_context();
                try {
                    const [width, height] = area.get_surface_size();
                    drawClock(cr, width, height, this._options);
                } finally {
                    cr.$dispose();
                }
            });
            this._connect(this._settings, 'changed', () => this._configure());
            this._connect(Main.layoutManager, 'monitors-changed', () => this._position());
            this._connect(global.display, 'workareas-changed', () => this._position());
            this._connect(Main.overview, 'showing', () => this._visibility());
            this._connect(Main.overview, 'hidden', () => this._visibility());
            this._connect(Main.sessionMode, 'updated', () => this._visibility());
            this._connect(this._actor, 'notify::mapped', () => this._restart());
            // Capture only primary clicks over the face; the actor stays non-reactive.
            // A gesture sees presses consumed by Shell's own desktop gestures.
            this._click = new Clutter.ClickGesture({required_button: Clutter.BUTTON_PRIMARY});
            this._connect(this._click, 'should-handle-sequence', (_gesture, event) =>
                event.type() === Clutter.EventType.BUTTON_PRESS &&
                event.get_button() === Clutter.BUTTON_PRIMARY &&
                this._onFace(...event.get_coords()));
            this._connect(this._click, 'may-recognize', gesture => {
                const {x, y} = gesture.get_coords_abs();
                return this._onFace(x, y);
            });
            this._connect(this._click, 'recognize', () => this._cycleSeconds());
            global.stage.add_action_full('nex-clockg-click', Clutter.EventPhase.CAPTURE, this._click);
            this._configure();
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    _connect(object, signal, callback) {
        this._signals.push([object, object.connect(signal, callback)]);
    }

    _onFace(x, y) {
        if (!this._actor?.mapped || !this._actor.visible || !this._aboveInputTarget(x, y))
            return false;
        const [ax, ay] = this._actor.get_transformed_position();
        const [width, height] = this._actor.get_transformed_size();
        return Math.hypot((x - ax) / width - 0.5, (y - ay) / height - 0.5) <= 0.5;
    }

    _cycleSeconds() {
        if (!this._settings.get_boolean('show-second-hand')) {
            this._settings.set_string('movement', 'smooth');
            this._settings.set_boolean('show-second-hand', true);
        } else if (this._settings.get_string('movement') === 'smooth') {
            this._settings.set_string('movement', 'tick');
        } else {
            this._settings.set_boolean('show-second-hand', false);
        }
    }

    _aboveInputTarget(x, y) {
        // ALL also picks full-screen non-reactive Shell containers. Compare the
        // real input target's stacking order instead, without changing picking.
        const clockPath = [];
        for (let actor = this._actor; actor; actor = actor.get_parent())
            clockPath.push(actor);
        let target = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
        while (target) {
            // Desktop-icon surfaces (for example DING) are transparent desktop
            // input targets above the wallpaper, not windows covering the clock.
            if (target instanceof Meta.WindowActor &&
                target.meta_window.get_window_type() === Meta.WindowType.DESKTOP)
                return true;
            if (clockPath.includes(target))
                return true;
            const parent = target.get_parent();
            const index = clockPath.indexOf(parent);
            if (index > 0) {
                const siblings = parent.get_children();
                return siblings.indexOf(clockPath[index - 1]) > siblings.indexOf(target);
            }
            target = parent;
        }
        return false;
    }

    _configure() {
        this._options = {
            theme: this._settings.get_string('theme'),
            movement: this._settings.get_string('movement'),
            showSecondHand: this._settings.get_boolean('show-second-hand'),
            numerals: this._settings.get_string('numerals'),
            minuteMarkers: this._settings.get_boolean('minute-markers'),
        };
        const size = this._settings.get_int('diameter');
        this._actor.set_size(size, size);
        this._stack();
        this._position();
        this._visibility();
        this._restart();
    }

    _stack() {
        const onTop = this._settings.get_boolean('always-on-top');
        // Mutter restacks direct window_group children when windows move/raise.
        // Nest the desktop clock inside the stable background group instead.
        // Shell inserts replacement wallpaper actors at the bottom of this group.
        const background = global.window_group.get_children().find(a => a instanceof Meta.BackgroundGroup);
        if (!onTop && !background)
            throw new Error('nex-clockg: desktop background group is unavailable');
        const parent = onTop ? Main.layoutManager.uiGroup : background;
        if (this._actor.get_parent() === parent)
            return;
        this._actor.get_parent()?.remove_child(this._actor);
        if (onTop) {
            // Above normal windows, below Shell chrome and modal/top windows.
            parent.insert_child_above(this._actor, global.window_group);
        } else {
            parent.add_child(this._actor);
        }
    }

    _position() {
        const monitor = Main.layoutManager.primaryIndex;
        if (monitor < 0 || !this._actor)
            return;
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const size = this._settings.get_int('diameter');
        const x = this._settings.get_int('horizontal-offset');
        const y = this._settings.get_int('vertical-offset');
        this._actor.set_position(...clockPosition(area, size,
            this._settings.get_string('corner'), x, y));
    }

    _visibility() {
        if (!this._actor)
            return;
        this._actor.visible = !Main.overview.visible && !Main.sessionMode.isLocked &&
            !Main.sessionMode.isGreeter;
        this._restart();
    }

    _stop() {
        if (this._timer) {
            GLib.Source.remove(this._timer);
            this._timer = 0;
        }
    }

    _restart() {
        this._stop();
        if (!this._options || !this._actor?.mapped || !this._actor.visible)
            return;
        this._actor.queue_repaint();
        this._schedule();
    }

    _schedule() {
        const delay = nextDelay(Date.now(), this._options.movement,
            this._settings.get_int('refresh-rate'), this._options.showSecondHand);
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._timer = 0;
            if (this._actor?.mapped && this._actor.visible) {
                this._actor.queue_repaint();
                // Re-evaluate wall time after every frame, including after resume
                // and clock changes. Never advance an accumulated hand position.
                this._schedule();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (this._click) {
            global.stage.remove_action(this._click);
            this._click = null;
        }
        this._stop();
        for (const [object, id] of this._signals ?? [])
            object.disconnect(id);
        this._signals = [];
        this._actor?.destroy();
        this._actor = null;
        this._settings = null;
        this._options = null;
    }
}
