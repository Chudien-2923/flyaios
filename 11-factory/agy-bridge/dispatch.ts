// agy-bridge — đổi sự kiện hook của agy thành sự kiện OMP cho hook OMP đã nạp, gom kết quả thành output agy.
// Mỗi conversation agy giữ một bộ hook sống trong tiến trình (daemon), như OMP giữ extension suốt phiên.
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { BRIDGE_TYPE, installRule, recordSession, sessionNotice, syntaxTable } from "./extras";
import { discoverModules, loadRegistry } from "./loader";
import { createCtx, emit, newOutbox, type Notice, type Outbox, type OutMessage, type Registry } from "./runtime";
import { appendBranch, type BranchEntry, loadBranch, loadMeta, type Meta, saveMeta } from "./state";
import { isAgyInstall, isBrowserCall, toAgyOverwrite, toOmpToolEvent } from "./tools";
import { checkpointCount, isMainConversation, readSteps, userTurnCount } from "./transcript";

export type AgyInput = {
	hookEventName: string;
	conversationId: string;
	cwd?: string;
	workspacePaths?: string[];
	transcriptPath: string;
	artifactDirectoryPath: string;
	lastUserInput?: string;
	invocationNum?: number;
	toolCall?: { name: string; args?: Record<string, unknown>; id?: string };
	fullyIdle?: boolean;
};
export type AgyOutput = Record<string, unknown>;
type InjectStep = { systemMessage?: { systemMessage: string; metadata?: Record<string, unknown> }; userMessage?: string; errorMessage?: { userMessage: string } };

export type BridgeEnv = {
	home: string;
	/** `~/.gemini/antigravity-cli/omp-bridge`: sổ session, state sync. */
	stateDir: string;
	now: () => Date;
	/** Thời gian tối đa một handler; `agent_end` dùng mức riêng vì check-gate chạy `scripts/check` tới 10 phút. */
	handlerTimeoutMs: number;
	endTimeoutMs: number;
	/** Ngân sách cả một sự kiện PreInvocation/PreToolUse; dưới thời gian client chờ daemon (50 s). Mặc định 40 s. */
	eventBudgetMs?: number;
	/** Chạy trước khi nạp hook của conversation mới (Task 5: `syncRepo`). */
	beforeLoad?: (cwd: string) => Promise<void>;
};

/** `AGY_BRIDGE_HOME`/`AGY_BRIDGE_STATE_DIR` chỉ để test cô lập; mặc định là home thật. */
export function bridgeEnv(): BridgeEnv {
	const home = process.env.AGY_BRIDGE_HOME ?? homedir();
	const stateDir = process.env.AGY_BRIDGE_STATE_DIR ?? join(homedir(), ".gemini", "antigravity-cli", "omp-bridge");
	return { home, stateDir, now: () => new Date(), handlerTimeoutMs: 10_000, endTimeoutMs: 610_000, eventBudgetMs: 40_000 };
}

/** Output an toàn khi bridge lỗi: agy chạy tiếp như không có hook. */
export function safeOutput(event: string): AgyOutput {
	if (event === "PreToolUse") return { decision: "allow" };
	if (event === "Stop") return { decision: "" };
	return {};
}

const COMMAND = /^\/([A-Za-z][\w:-]*)(?:\s+([\s\S]*))?$/;

type Conversation = {
	id: string;
	cwd: string;
	artifactDir: string;
	transcriptPath: string;
	registry: Registry;
	outbox: Outbox;
	branch: BranchEntry[];
	meta: Meta;
	main: boolean;
	/** `sendMessage` không mở lượt (check-gate `nextTurn`, hoặc `session_start`): chèn ở lượt người dùng kế tiếp. */
	pending: OutMessage[];
	/** Cảnh báo phát trong `session_start` lúc nạp conversation: xả ở lượt đầu. */
	pendingNotices: Notice[];
	/** Vừa trả `continue` ở Stop: lượt tiếp theo do hook mở → chỉ `agent_start`, không `before_agent_start`. */
	continuing: boolean;
	lastActive: number;
	/** Hết ngân sách của sự kiện đang xử lý (epoch ms). */
	deadline: number;
};

function messageOf(result: unknown): OutMessage | undefined {
	if (!result || typeof result !== "object" || !("message" in result)) return undefined;
	const message = result.message;
	if (!message || typeof message !== "object" || !("content" in message)) return undefined;
	const customType = "customType" in message && typeof message.customType === "string" ? message.customType : BRIDGE_TYPE;
	const details = "details" in message ? message.details : undefined;
	return { customType, content: String(message.content), details };
}

function systemPromptOf(result: unknown): string | undefined {
	if (!result || typeof result !== "object" || !("systemPrompt" in result)) return undefined;
	const raw = result.systemPrompt;
	if (typeof raw === "string") return raw.trim() ? raw : undefined;
	if (Array.isArray(raw)) {
		const joined = raw.filter((part): part is string => typeof part === "string" && !!part.trim()).join("\n\n");
		return joined || undefined;
	}
	return undefined;
}

const blocks = (result: unknown, key: "handled" | "block"): boolean =>
	!!result && typeof result === "object" && key in result && Reflect.get(result, key) === true;

export class Bridge {
	readonly conversations = new Map<string, Conversation>();
	/** Conversation đang nạp: sự kiện đến cùng lúc (tool call song song) chờ chung một lần nạp hook. */
	readonly #loading = new Map<string, Promise<Conversation>>();
	/** Hàng đợi theo conversation: tránh hai sự kiện song song trên cùng phiên đè `conv.outbox`/`conv.deadline`/`conv.meta`. */
	readonly #queues = new Map<string, Promise<unknown>>();
	constructor(readonly env: BridgeEnv) {}

	async handle(input: AgyInput): Promise<AgyOutput> {
		const prev = this.#queues.get(input.conversationId) ?? Promise.resolve();
		const next = prev.catch(() => undefined).then(() => this.#handleSerial(input));
		this.#queues.set(input.conversationId, next);
		return next;
	}

	async #handleSerial(input: AgyInput): Promise<AgyOutput> {
		const conv = await this.#conversation(input);
		conv.lastActive = Date.now();
		conv.deadline = Date.now() + (this.env.eventBudgetMs ?? 40_000);
		conv.outbox = newOutbox();
		switch (input.hookEventName) {
			case "PreInvocation":
				return this.#preInvocation(conv, input);
			case "PreToolUse":
				return this.#preToolUse(conv, input);
			case "Stop":
				return this.#stop(conv, input);
			default:
				return safeOutput(input.hookEventName);
		}
	}

	/** Bỏ conversation không hoạt động quá `idleMs` (daemon gọi định kỳ). */
	evict(idleMs: number): void {
		const cutoff = Date.now() - idleMs;
		for (const [id, conv] of this.conversations)
			if (conv.lastActive < cutoff) {
				this.conversations.delete(id);
				this.#queues.delete(id);
			}
	}

	#conversation(input: AgyInput): Promise<Conversation> {
		const existing = this.conversations.get(input.conversationId);
		if (existing) return Promise.resolve(existing);
		let loading = this.#loading.get(input.conversationId);
		if (!loading) {
			loading = this.#load(input).finally(() => this.#loading.delete(input.conversationId));
			this.#loading.set(input.conversationId, loading);
		}
		return loading;
	}

	async #load(input: AgyInput): Promise<Conversation> {
		const cwd = input.cwd ?? input.workspacePaths?.[0] ?? process.cwd();
		const steps = readSteps(input.transcriptPath);
		const main = isMainConversation(steps);
		if (main || steps.length === 0) await this.env.beforeLoad?.(cwd).catch(() => undefined);
		const conv: Conversation = {
			id: input.conversationId,
			cwd,
			artifactDir: input.artifactDirectoryPath,
			transcriptPath: input.transcriptPath,
			registry: { handlers: new Map(), commands: new Map() },
			outbox: newOutbox(),
			branch: loadBranch(input.artifactDirectoryPath),
			meta: loadMeta(input.artifactDirectoryPath),
			main,
			pending: [],
			pendingNotices: [],
			continuing: false,
			lastActive: Date.now(),
			deadline: Date.now() + (this.env.eventBudgetMs ?? 40_000),
		};
		conv.registry = (await loadRegistry(discoverModules(cwd, this.env.home), () => conv.outbox)).registry;
		await emit(conv.registry, "session_start", {}, this.#ctx(conv), this.env.handlerTimeoutMs, conv.deadline);
		conv.pending.push(...conv.outbox.messages);
		conv.pendingNotices.push(...conv.outbox.notices);
		conv.outbox = newOutbox();
		this.conversations.set(conv.id, conv);
		return conv;
	}

	#ctx(conv: Conversation, signal?: AbortSignal): object {
		const sessionFile = conv.transcriptPath ? join(dirname(conv.transcriptPath), "transcript.jsonl") : "";
		return createCtx({ cwd: conv.cwd, main: conv.main, sessionId: conv.id, sessionFile, branch: conv.branch, outbox: () => conv.outbox, signal });
	}

	#remember(conv: Conversation, entries: BranchEntry[]): void {
		conv.branch.push(...entries);
		appendBranch(conv.artifactDir, entries);
	}

	/** Message hook trả về → `systemMessage` của agy, đồng thời ghi vào branch để hook biết đã chèn gì. */
	#inject(conv: Conversation, steps: InjectStep[], messages: OutMessage[]): void {
		const stamp = this.env.now().toISOString();
		for (const message of messages) {
			if (!message.content.trim()) continue;
			steps.push({ systemMessage: { systemMessage: message.content } });
		}
		this.#remember(
			conv,
			messages.map(message => ({ type: "custom_message", customType: message.customType, content: message.content, details: message.details, timestamp: stamp })),
		);
	}

	#warnings(conv: Conversation, steps: InjectStep[]): void {
		for (const notice of [...conv.pendingNotices, ...conv.outbox.notices])
			if ((notice.type === "warning" || notice.type === "error") && notice.text.trim())
				steps.push({ systemMessage: { systemMessage: "", metadata: { user_markdown: notice.text } } });
		conv.pendingNotices = [];
		conv.outbox.notices = [];
	}

	async #preInvocation(conv: Conversation, input: AgyInput): Promise<AgyOutput> {
		const steps = readSteps(conv.transcriptPath);
		conv.main = conv.main || isMainConversation(steps);
		const turns = userTurnCount(steps);
		const ctx = this.#ctx(conv);
		const out: InjectStep[] = [];

		if (conv.continuing && turns <= conv.meta.turns) {
			conv.continuing = false;
			await emit(conv.registry, "agent_start", {}, ctx, this.env.handlerTimeoutMs, conv.deadline);
			return {};
		}
		conv.continuing = false;
		if (!conv.main || input.invocationNum !== 0 || turns <= conv.meta.turns) return {};

		const stamp = this.env.now().toISOString();
		let prompt = input.lastUserInput ?? "";
		// Tiến `turns` trước để các PreInvocation sau tool call trong cùng lượt không chạy lại; `started` và `checkpoints`
		// chỉ ghi sau khi vượt qua bước chặn `input` để lượt bị chặn không làm mất đoạn chèn đầu phiên.
		conv.meta = { ...conv.meta, turns, lastUserInput: prompt };
		saveMeta(conv.artifactDir, conv.meta);

		// `input` chặn được tin nhắn (hook khóa lượt): agy dừng lượt trước khi gọi model.
		const inputResults = await emit(conv.registry, "input", { text: prompt, source: "user" }, ctx, this.env.handlerTimeoutMs, conv.deadline);
		if (inputResults.some(result => blocks(result, "handled"))) return this.#blocked(conv);

		const command = COMMAND.exec(prompt.trim());
		const registered = command ? conv.registry.commands.get(command[1]) : undefined;
		if (command && registered) {
			try {
				await registered.handler(command[2] ?? "", ctx);
			} catch (error) {
				conv.outbox.notices.push({ text: `agy-bridge: /${command[1]}: ${error instanceof Error ? error.message : String(error)}`, type: "warning" });
			}
			for (const text of conv.outbox.userMessages) out.push({ userMessage: text });
			if (conv.outbox.userMessages.length) prompt = conv.outbox.userMessages.join("\n\n");
			conv.outbox.userMessages = [];
			for (const notice of conv.outbox.notices)
				if (notice.type === "info" && notice.text.trim()) conv.outbox.messages.push({ customType: `${BRIDGE_TYPE}.command`, content: notice.text });
		}

		const extras: OutMessage[] = [];
		const stagedEntries: BranchEntry[] = [];
		if (!conv.meta.started) {
			extras.push({ customType: BRIDGE_TYPE, content: syntaxTable() }, { customType: BRIDGE_TYPE, content: sessionNotice({ conversationId: conv.id, transcriptPath: conv.transcriptPath, cwd: conv.cwd }) });
		}
		const checkpoints = checkpointCount(steps);
		if (checkpoints > conv.meta.checkpoints) {
			stagedEntries.push({ type: "compaction", timestamp: stamp });
			if (conv.meta.started) extras.push({ customType: BRIDGE_TYPE, content: syntaxTable() });
		}
		if (conv.meta.started) stagedEntries.push({ type: "message", message: { role: "assistant" }, timestamp: stamp });
		stagedEntries.push({ type: "message", message: { role: "user", content: prompt }, timestamp: stamp });

		conv.branch.push(...stagedEntries);
		if (checkpoints > conv.meta.checkpoints) await emit(conv.registry, "session_compact", {}, ctx, this.env.handlerTimeoutMs, conv.deadline);

		const contextMessages = this.#contextMessages(conv);
		const contextResults = await emit(conv.registry, "context", { messages: contextMessages }, ctx, this.env.handlerTimeoutMs, conv.deadline);
		const added: OutMessage[] = [];
		for (const result of contextResults) {
			if (!result || typeof result !== "object" || !("messages" in result) || !Array.isArray(result.messages)) continue;
			for (const message of result.messages) {
				if (contextMessages.includes(message)) continue;
				const content = message && typeof message === "object" && "content" in message ? message.content : "";
				const text = Array.isArray(content) ? content.map(block => (block && typeof block === "object" && "text" in block ? String(block.text) : "")).join("\n") : String(content ?? "");
				added.push({ customType: `${BRIDGE_TYPE}.context`, content: text });
			}
		}

		const startResults = await emit(conv.registry, "before_agent_start", { prompt, reason: "user" }, ctx, this.env.handlerTimeoutMs, conv.deadline);
		const systemPrompts = startResults.map(systemPromptOf).filter((text): text is string => !!text);

		appendBranch(conv.artifactDir, stagedEntries);
		if (!conv.meta.started) recordSession(this.env.stateDir, { conversationId: conv.id, transcriptPath: conv.transcriptPath, cwd: conv.cwd }, this.env.now());
		conv.meta = { ...conv.meta, started: true, checkpoints, turns, lastUserInput: prompt };
		saveMeta(conv.artifactDir, conv.meta);

		await emit(conv.registry, "agent_start", {}, ctx, this.env.handlerTimeoutMs, conv.deadline);

		const promptText = systemPrompts.join("\n\n");
		const promptMessages: OutMessage[] =
			promptText !== this.#lastSystemPrompt(conv) ? [{ customType: `${BRIDGE_TYPE}.systemPrompt`, content: promptText }] : [];
		const hookMessages = startResults.map(messageOf).filter((message): message is OutMessage => !!message);
		this.#inject(conv, out, [...extras, ...conv.pending, ...added, ...promptMessages, ...hookMessages, ...conv.outbox.messages]);
		conv.pending = [];
		conv.outbox.messages = [];
		this.#warnings(conv, out);
		return out.length ? { injectSteps: out } : {};
	}

	/** Nội dung `systemPrompt` đã chèn gần nhất kể từ lần compaction cuối (tránh lặp mỗi lượt, nhưng chèn lại khi đổi chế độ hoặc sau compaction). */
	#lastSystemPrompt(conv: Conversation): string {
		const type = `${BRIDGE_TYPE}.systemPrompt`;
		for (let i = conv.branch.length - 1; i >= 0; i--) {
			const entry = conv.branch[i];
			if (entry.type === "compaction") return "";
			if (entry.type === "custom_message" && entry.customType === type) return entry.content ?? "";
		}
		return "";
	}

	/** Lượt bị hook chặn: hiện thông báo của hook cho người dùng, không gọi model. */
	#blocked(conv: Conversation, fallback?: string): AgyOutput {
		const notices = conv.outbox.notices.length
			? conv.outbox.notices
			: conv.pendingNotices.filter(notice => notice.type === "warning" || notice.type === "error");
		const text = notices.map(notice => notice.text).join("\n\n") || fallback || "Lượt này bị hook hệ thống chặn.";
		if (!conv.outbox.notices.length) conv.pendingNotices = [];
		conv.outbox.notices = [];
		return { injectSteps: [{ errorMessage: { userMessage: text } }], terminationBehavior: "terminate" };
	}

	/** Message LLM mà hook `context` thấy: các đoạn đã chèn sau lần nén gần nhất. */
	#contextMessages(conv: Conversation): { role: "user"; content: { type: "text"; text: string }[] }[] {
		let start = 0;
		conv.branch.forEach((entry, index) => {
			if (entry.type === "compaction") start = index + 1;
		});
		return conv.branch
			.slice(start)
			.filter(entry => entry.type === "custom_message" && entry.content)
			.map(entry => ({ role: "user", content: [{ type: "text", text: entry.content ?? "" }] }));
	}

	async #preToolUse(conv: Conversation, input: AgyInput): Promise<AgyOutput> {
		const call = { name: input.toolCall?.name ?? "", args: input.toolCall?.args ?? {} };
		if (isBrowserCall(call))
			return { decision: "deny", reason: "FlyAIOS cấm gắn vào Chrome thật (/browser, Chrome DevTools MCP). Trang công khai dùng `bu-headless`; trang cần đăng nhập dùng trình duyệt Orca profile `Agent` (xem USER.md)." };
		if (isAgyInstall(call)) return { decision: "deny", reason: installRule() };
		const event = toOmpToolEvent(call);
		const before = { ...event.input };
		const controller = new AbortController();
		const results = await emit(conv.registry, "tool_call", { ...event, toolCallId: input.toolCall?.id }, this.#ctx(conv, controller.signal), this.env.handlerTimeoutMs, conv.deadline);
		const blocked = results.find(result => blocks(result, "block"));
		if (blocked) {
			const reason = blocked && typeof blocked === "object" && "reason" in blocked ? String(blocked.reason) : "Bị hook hệ thống chặn.";
			return { decision: "deny", reason };
		}
		const overwrite = toAgyOverwrite(event.toolName, before, event.input);
		return overwrite ? { decision: "allow", overwrite } : { decision: "allow" };
	}

	async #stop(conv: Conversation, input: AgyInput): Promise<AgyOutput> {
		if (!conv.main || !input.fullyIdle) return { decision: "" };
		const stopDeadline = Date.now() + this.env.endTimeoutMs;
		await emit(conv.registry, "agent_end", { willContinue: false }, this.#ctx(conv), this.env.endTimeoutMs, stopDeadline);
		conv.pending.push(...conv.outbox.messages);
		conv.outbox.messages = [];
		if (!conv.outbox.followUps.length) return { decision: "" };
		const reason = conv.outbox.followUps.map(message => message.content).join("\n\n");
		conv.outbox.followUps = [];
		conv.continuing = true;
		return { decision: "continue", reason };
	}
}
