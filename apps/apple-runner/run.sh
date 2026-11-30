#!/bin/sh
# Keep the Apple runner up: restart it after a crash (leases it held are requeued by reapLeases).
cd "$(dirname "$0")" || exit 1
while true; do
  node dist/main.mjs "$@" && exit 0
  echo "runner exited ($?); restarting in 3 s" >&2
  sleep 3
  set --  # pair only once
done
