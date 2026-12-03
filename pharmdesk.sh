#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  start)
    systemctl --user start pharmdesk.service
    printf 'PharmDesk and MySQL started.\n'
    ;;
  stop)
    systemctl --user stop pharmdesk.service pharmdesk-mysql.service
    printf 'PharmDesk and MySQL stopped.\n'
    ;;
  status)
    systemctl --user --no-pager status pharmdesk.service pharmdesk-mysql.service
    ;;
  *)
    printf 'Usage: %s {start|stop|status}\n' "${0##*/}" >&2
    exit 2
    ;;
esac
