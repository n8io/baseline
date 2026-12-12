# Keep the Node major equal to .node-version; test/devcontainer.test.ts fails when it drifts.
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f

RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl dnsutils git ipset iproute2 iptables jq sudo \
	&& rm -rf /var/lib/apt/lists/* \
	&& npm install --global @anthropic-ai/claude-code@2.1.346

COPY .devcontainer/init-firewall.sh /usr/local/bin/init-firewall.sh
RUN chmod 0555 /usr/local/bin/init-firewall.sh \
	&& echo "node ALL=(root) NOPASSWD: /usr/local/bin/init-firewall.sh" >/etc/sudoers.d/node-firewall
