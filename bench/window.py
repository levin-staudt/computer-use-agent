"""Isolated GTK control for the Linux foreground integration test."""
import sys
import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk

name = sys.argv[1]
GLib.set_prgname(name)
GLib.set_application_name(name)
window = Gtk.Window(title=name)
window.set_default_size(360, 150)
window.set_position(Gtk.WindowPosition.CENTER)
layout = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
layout.set_border_width(20)
label = Gtk.Label(label="Glide testet dieses Fenster.")
button = Gtk.Button(label="Test bestätigen")


def confirm(_):
    label.set_text("Bestätigt")
    print("confirmed", flush=True)


button.connect("clicked", confirm)
layout.add(label)
layout.add(button)
window.add(layout)
window.connect("destroy", Gtk.main_quit)
window.show_all()
window.present()
GLib.timeout_add(650, lambda: print("ready", flush=True))
GLib.timeout_add_seconds(25, Gtk.main_quit)
Gtk.main()
