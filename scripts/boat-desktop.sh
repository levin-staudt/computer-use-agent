#!/bin/sh
# Boat's non-interactive shell doesn't always inherit its desktop bus.
set -eu
export DISPLAY="${DISPLAY:-:0}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
export AT_SPI_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/at-spi/bus_${DISPLAY#:}"
export XDG_CURRENT_DESKTOP=GNOME
exec "$@"
