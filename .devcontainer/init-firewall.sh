#!/usr/bin/env bash
# Default-deny outbound firewall for the unattended-agent devcontainer. The only hosts it opens are
# sandbox.network.allowedDomains from .claude/settings.json, so the sandbox and the container share
# one list. Adapted from Anthropic's reference devcontainer. Run as root: init-firewall.sh <settings.json>
set -euo pipefail

settings="${1:?usage: init-firewall.sh <path to .claude/settings.json>}"

iptables -F
iptables -X
ipset destroy allowed 2>/dev/null || true
ipset create allowed hash:net

# DNS, loopback and the Docker host network stay open.
iptables -A OUTPUT -p udp --dport 53 -j ACCEPT
iptables -A INPUT -p udp --sport 53 -j ACCEPT
iptables -A INPUT -i lo -j ACCEPT
iptables -A OUTPUT -o lo -j ACCEPT
host_network="$(ip route | awk '/default/ {print $3}' | sed 's/\.[0-9]*$/.0\/24/')"
iptables -A INPUT -s "$host_network" -j ACCEPT
iptables -A OUTPUT -d "$host_network" -j ACCEPT

while read -r domain; do
	host="${domain%%:*}"
	case "$host" in
	\**) continue ;; # a wildcard cannot be resolved; list the exact hosts instead
	esac
	for ip in $(dig +short A "$host" | grep -E '^[0-9.]+$'); do
		ipset add allowed "$ip" -exist
	done
done < <(jq -r '.sandbox.network.allowedDomains[]' "$settings")

iptables -P INPUT DROP
iptables -P FORWARD DROP
iptables -P OUTPUT DROP
iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m set --match-set allowed dst -j ACCEPT
iptables -A OUTPUT -j REJECT --reject-with icmp-admin-prohibited

if curl --connect-timeout 5 -s https://example.com >/dev/null; then
	echo "firewall check failed: example.com is reachable" >&2
	exit 1
fi
curl --connect-timeout 5 -s https://registry.npmjs.org >/dev/null
echo "firewall on: only the sandbox allowlist is reachable"
