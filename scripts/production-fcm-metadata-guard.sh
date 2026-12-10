#!/bin/sh
set -eu

iptables=/usr/sbin/iptables

check_worker_rule() {
  "$iptables" -w -C DOCKER-USER ! -i aisw-fcm0 -d 169.254.169.254/32 -p tcp -m multiport \
    --dports 80,443 -j REJECT --reject-with tcp-reset
}

if [ "${1:-}" = "--check" ]; then
  "$iptables" -w -C FORWARD -j DOCKER-USER
  check_worker_rule
  exit
fi

# Docker adds the FORWARD hook at startup. Install the credential filter first.
if ! "$iptables" -w -S DOCKER-USER >/dev/null 2>&1; then
  "$iptables" -w -N DOCKER-USER
fi
if ! check_worker_rule >/dev/null 2>&1; then
  "$iptables" -w -I DOCKER-USER 1 ! -i aisw-fcm0 -d 169.254.169.254/32 -p tcp -m multiport \
    --dports 80,443 -j REJECT --reject-with tcp-reset
fi
