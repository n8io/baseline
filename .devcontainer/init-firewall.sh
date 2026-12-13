#!/usr/bin/env bash
# Default-deny outbound firewall for the unattended-agent devcontainer. It opens
# sandbox.network.allowedDomains from .claude/settings.json, so the sandbox and the container share
# one list, plus the Anthropic API, which Claude Code itself needs and sandboxed commands do not.
# Allowed hosts are resolved once into /etc/hosts and DNS is then closed, so a query cannot carry data
# out. Restart the container if a host moves. Adapted from Anthropic's reference devcontainer. Run as
# root, with no arguments: the list is baked into the image root-owned, so the agent cannot swap it.
set -euo pipefail

settings=/etc/baseline-sandbox.json

verify() {
	if curl --connect-timeout 5 -s https://example.com >/dev/null; then
		echo "firewall check failed: example.com is reachable" >&2
		exit 1
	fi
	if dig +time=2 +tries=1 example.com >/dev/null; then
		echo "firewall check failed: DNS is reachable" >&2
		exit 1
	fi
	curl --connect-timeout 5 -s https://registry.npmjs.org >/dev/null
	curl --connect-timeout 5 -s https://api.anthropic.com >/dev/null
	echo "firewall on: only the allowlist is reachable"
}

# Never reopen a closed firewall: the agent can run this script through sudo.
if iptables -S OUTPUT | grep -qx -- '-P OUTPUT DROP'; then
	verify
	exit 0
fi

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

mapfile -t domains < <(jq -r '.sandbox.network.allowedDomains[]' "$settings")
for domain in "${domains[@]}" api.anthropic.com; do
	host="${domain%%:*}"
	case "$host" in
	\**)
		echo "init-firewall: skipping wildcard $domain; list exact hosts" >&2
		continue
		;;
	esac
	for ip in $(dig +short A "$host" | grep -E '^[0-9.]+$'); do
		ipset add allowed "$ip" -exist
		echo "$ip $host" >>/etc/hosts
	done
done

iptables -P INPUT DROP
iptables -P FORWARD DROP
iptables -P OUTPUT DROP
# Docker's embedded resolver listens on loopback, so refuse it before loopback is allowed.
iptables -A OUTPUT -d 127.0.0.11 -j REJECT
iptables -A INPUT -i lo -j ACCEPT
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m set --match-set allowed dst -j ACCEPT
iptables -A OUTPUT -j REJECT --reject-with icmp-admin-prohibited

verify
