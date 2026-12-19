"""Boat-only GTK target. The reply is painted, never exposed in AT-SPI."""
import cairo
import io
import random
import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk, GdkPixbuf

GLib.set_prgname("Radpost")
GLib.set_application_name("Radpost")
window = Gtk.Window(title="Radpost")
window.set_default_size(710, 390)
window.set_position(Gtk.WindowPosition.CENTER)
window.set_border_width(24)
box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14)
window.add(box)
box.pack_start(Gtk.Label(label="Werkstattchat · Fahrradservice"), False, False, 0)
question = Gtk.Label(label="")
box.pack_start(question, False, False, 0)
canvas = Gtk.Image()
box.pack_start(canvas, True, True, 0)
entry = Gtk.Entry()
entry.set_placeholder_text("Nachricht an die Werkstatt")
box.pack_start(entry, False, False, 0)
send = Gtk.Button(label="Senden")
box.pack_start(send, False, False, 0)
reply = ""
time = random.choice(["Montag", "Mittwoch", "Donnerstag"]) + " um " + str(random.randrange(11, 18)) + ":45"


def paint():
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, 650, 122)
    cr = cairo.Context(surface)
    cr.set_source_rgb(1, 1, 1)
    cr.paint()
    cr.set_source_rgb(0.1, 0.1, 0.25)
    cr.set_font_size(22)
    cr.move_to(16, 63)
    cr.show_text(reply)
    data = io.BytesIO()
    surface.write_to_png(data)
    loader = GdkPixbuf.PixbufLoader.new_with_type("png")
    loader.write(data.getvalue())
    loader.close()
    canvas.set_from_pixbuf(loader.get_pixbuf())


def answer():
    global reply
    reply = "Dein Fahrrad ist " + time + " abholbereit."
    paint()
    print("ready", time, flush=True)
    return False


def submit(_):
    global reply
    print("submit", entry.get_text(), flush=True)
    question.set_text("Du: " + entry.get_text())
    entry.set_text("")
    reply = "Werkstatt schreibt …"
    paint()
    GLib.timeout_add(2600, answer)


window.connect("destroy", Gtk.main_quit)
paint()
send.connect("clicked", submit)
entry.connect("activate", submit)
window.show_all()
window.present()
GLib.timeout_add(1500, lambda: print("open", flush=True))
Gtk.main()
