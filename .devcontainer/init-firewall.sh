#!/usr/bin/env bash
# Default-deny outbound firewall for the unattended-agent devcontainer. The only hosts it opens are
# sandbox.network.allowedDomains from .claude/settings.json, so the sandbox and the container share
# one list. Adapted from Anthropic's reference devcontainer. Run as root, with no arguments: the list
# is the root-owned copy of .claude/settings.json baked into the image, so the agent cannot swap it.
set -euo pipefail

settings=/etc/baseline-sandbox.json

iptables -F
iptables -X
ip6tables -F
ip6tables -X
ip6tables -P INPUT DROP
ip6tables -P FORWARD DROP
ip6tables -P OUTPUT DROP
ip6tables -A INPUT -i lo -j ACCEPT
ip6tables -A OUTPUT -o lo -j ACCEPT
ipset destroy allowed 2>/dev/null || true
ipset create allowed hash:net

# DNS (to the configured resolvers only), loopback and the gateway stay open.
for resolver in $(awk '/^nameserver/ && $2 ~ /^[0-9.]+$/ {print $2}' /etc/resolv.conf); do
	iptables -A OUTPUT -p udp -d "$resolver" --dport 53 -j ACCEPT
	iptables -A INPUT -p udp -s "$resolver" --sport 53 -j ACCEPT
done
iptables -A INPUT -i lo -j ACCEPT
iptables -A OUTPUT -o lo -j ACCEPT
gateway="$(ip route | awk '/default/ {print $3; exit}')"
if [ -n "$gateway" ]; then
	iptables -A INPUT -s "$gateway" -j ACCEPT
	iptables -A OUTPUT -d "$gateway" -j ACCEPT
fi

while read -r domain; do
	host="${domain%%:*}"
	case "$host" in
	\**)
		echo "init-firewall: skipping wildcard $domain; list exact hosts" >&2
		continue
		;;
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
