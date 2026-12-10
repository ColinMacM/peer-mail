/**
 * Relaying the user's own words: a member may attach a quote to its mail only if the user really
 * said it in that member's session (a message the user sent, or an answer the user gave in a
 * question box). The recipient is told the quote is the user's, checked by peer-mail rather than
 * typed by the sending agent, so it can act on the user's instruction or approval.
 */
import type { ReadonlySessionManager } from "@oh-my-pi/pi-coding-agent";
import type { AgentMessage } from "@oh-my-pi/pi-agent-core";

/** Collapse whitespace so line wrapping doesn't decide whether a quote matches. */
function normalize(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

function textOf(content: string | readonly { type: string; text?: string }[]): string {
	if (typeof content === "string") return content;
	return content.map(part => (part.type === "text" && part.text ? part.text : "")).join("\n");
}

/**
 * What the user said in `message`, if it is the user's: a message they sent (prompts an extension
 * sends for the session, like a spawned agent's task, are attributed to the agent) or an answer
 * they gave in a question box.
 */
function userSaid(message: AgentMessage): string | undefined {
	if (message.role === "user" && message.attribution !== "agent") return textOf(message.content);
	if (message.role === "toolResult" && message.toolName === "ask" && !message.isError) return textOf(message.content);
	return undefined;
}

/** Everything the user said in this session. */
export function userWords(session: ReadonlySessionManager): string[] {
	return session.getBranch().flatMap(entry => {
		const said = entry.type === "message" ? userSaid(entry.message) : undefined;
		return said === undefined ? [] : [said];
	});
}

/**
 * `quote` as the user's words, or an error naming why it can't be relayed. It must appear verbatim
 * (whitespace aside) in something the user said in this session.
 */
export function verifiedQuote(session: ReadonlySessionManager, quote: string): string {
	const wanted = normalize(quote);
	if (wanted.length === 0) throw new Error("user_quote is empty.");
	if (!userWords(session).some(text => normalize(text).includes(wanted))) {
		throw new Error(
			"user_quote must be the user's own words, copied exactly from a message they sent you or an answer they gave in a question box. " +
				"It doesn't match anything the user said in this session.",
		);
	}
	return wanted;
}
