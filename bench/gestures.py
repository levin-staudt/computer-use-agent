"""Disposable two-pane GTK target. Reports actual input, never simulated state."""
import sys
import gi
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, GLib, Gtk

name = sys.argv[1]
GLib.set_prgname(name)
GLib.set_application_name(name)
window = Gtk.Window(title=name)
window.set_position(Gtk.WindowPosition.CENTER)
window.set_default_size(600, 300)
layout = Gtk.Box()
vertical = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
window.add(vertical)
vertical.pack_start(layout, True, True, 0)
bottom = Gtk.Box()
vertical.pack_start(bottom, True, True, 0)
source = Gtk.Button(label="Card")
destination = Gtk.Button(label="Archive")
bottom.pack_start(source, True, True, 0)
bottom.pack_start(destination, True, True, 0)
targets = [Gtk.TargetEntry.new("text/plain", Gtk.TargetFlags.SAME_APP, 1)]
source.drag_source_set(Gdk.ModifierType.BUTTON1_MASK, targets, Gdk.DragAction.MOVE)
destination.drag_dest_set(Gtk.DestDefaults.ALL, targets, Gdk.DragAction.MOVE)

def provide(_, context, data, info, time):
    data.set(data.get_target(), 8, b"example-card")

def receive(_, context, x, y, data, info, time):
    if data.get_data() == b"example-card":
        destination.set_label("Archived")
        print("received", flush=True)

source.connect("drag-data-get", provide)
destination.connect("drag-data-received", receive)


def wheel(widget, event):
    print("wheel", widget.get_label(), event.direction.value_nick, flush=True)
    return True

def pressed(widget, event):
    print("down", widget.get_label(), flush=True)
    return True

def released(widget, event):
    left = window.get_window().get_origin()[1]
    print("up", "Right" if event.x_root - left >= 300 else "Left", flush=True)
    return True

for label in ("Left", "Right"):
    pane = Gtk.Button(label=label)
    pane.add_events(Gdk.EventMask.SCROLL_MASK | Gdk.EventMask.BUTTON_PRESS_MASK | Gdk.EventMask.BUTTON_RELEASE_MASK)
    pane.connect("scroll-event", wheel)
    pane.connect("button-press-event", pressed)
    pane.connect("button-release-event", released)
    layout.pack_start(pane, True, True, 0)
window.show_all()
window.present()
GLib.timeout_add(800, lambda: print("ready", flush=True))
GLib.timeout_add_seconds(45, Gtk.main_quit)
Gtk.main()
