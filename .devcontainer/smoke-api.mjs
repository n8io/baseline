// A stand-in Messages API for smoke.sh: it asks Claude Code for one Bash command and prints what came
// back, so the sandbox is exercised without a real key.
import { createServer } from "node:http";

const command =
	"echo sandbox-ran; curl -s -m5 https://example.com >/dev/null || echo blocked";

const server = createServer(async (request, response) => {
	let body = "";
	for await (const chunk of request) body += chunk;
	const messages = JSON.parse(body || "{}").messages ?? [];
	const results = messages
		.flatMap((message) => [message.content].flat())
		.filter((block) => block?.type === "tool_result");
	const block = results.length
		? { type: "text", text: "" }
		: { type: "tool_use", id: "toolu_smoke", name: "Bash", input: {} };
	const delta = results.length
		? { type: "text_delta", text: JSON.stringify(results[0].content) }
		: { type: "input_json_delta", partial_json: JSON.stringify({ command }) };
	const events = [
		{
			type: "message_start",
			message: {
				id: "msg_smoke",
				type: "message",
				role: "assistant",
				model: "smoke",
				content: [],
				stop_reason: null,
				usage: { input_tokens: 1, output_tokens: 1 },
			},
		},
		{ type: "content_block_start", index: 0, content_block: block },
		{ type: "content_block_delta", index: 0, delta },
		{ type: "content_block_stop", index: 0 },
		{
			type: "message_delta",
			delta: { stop_reason: results.length ? "end_turn" : "tool_use" },
			usage: { output_tokens: 1 },
		},
		{ type: "message_stop" },
	];
	response.writeHead(200, { "content-type": "text/event-stream" });
	for (const event of events)
		response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
	response.end();
});

server.listen(8787, "127.0.0.1");
