#!/usr/bin/env sh
cd -- "$(dirname -- "$0")" || exit 1
exec python3 help_server.py --open
