// What an MCP client's model pays to read this server, in bytes (a stand-in for tokens that needs
// no tokenizer and never changes with one). `mcpToolsBudgetCheck` and a test on the Project's own
// tools/list fail when a tool outgrows them; raise one only with a reason. The whole list has no
// limit here, because it grows with the API: a Project that wants one passes `toolsBytes`.

/** The byte limits for what the server sends a client. */
export const mcpBudget = {
	/** The longest description of a tool or of one of its schema properties, in characters. */
	descriptionChars: 120,
	/** The most bytes one tool takes in `tools/list`. */
	toolBytes: 800,
	/** The most bytes of one tool result's text; a longer one is cut with a marker. */
	resultBytes: 12_000,
	/** The page size a list tool uses when the client names none (the API's own default is larger). */
	listLimit: 20,
} as const;
