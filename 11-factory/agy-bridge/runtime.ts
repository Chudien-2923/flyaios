// agy-bridge — giả lập phần `ExtensionAPI`/`ExtensionContext` của OMP mà hook trong hệ sinh thái dùng.
// API lạ (setStatus, registerMessageRenderer…) trả hàm rỗng: hook vẫn chạy, chỉ phần giao diện terminal không có.
import type { BranchEntry } from "./state";

export type OutMessage = { customType: string; content: string; details?: unknown };
export type Notice = { text: string; type: string };
/** Mọi thứ hook gửi ra trong một lần xử lý sự kiện. */
export type Outbox = {
	/** Chèn vào context ở lượt hiện tại/kế tiếp. */
	messages: OutMessage[];
	/** `sendMessage(..., { triggerTurn: true })`: mở tiếp một lượt (agy: Stop → continue). */
	followUps: OutMessage[];
	userMessages: string[];
	notices: Notice[];
};

type Handler = (event: unknown, ctx: unknown) => unknown;
export type Command = { description?: string; handler: (args: string, ctx: unknown) => unknown };
export type Registry = { handlers: Map<string, Handler[]>; commands: Map<string, Command> };

export function newOutbox(): Outbox {
	return { messages: [], followUps: [], userMessages: [], notices: [] };
}

const toText = (content: unknown): string =>
	typeof content === "string"
		? content
		: Array.isArray(content)
			? content.map(block => (block && typeof block === "object" && "text" in block ? String(block.text) : "")).join("\n")
			: String(content ?? "");

export function createPi(registry: Registry, outbox: () => Outbox): object {
	const api = {
		on(event: string, handler: Handler) {
			const list = registry.handlers.get(event) ?? [];
			list.push(handler);
			registry.handlers.set(event, list);
		},
		registerCommand(name: string, command: Command) {
			registry.commands.set(name, command);
		},
		getCommands() {
			return [...registry.commands].map(([name, command]) => ({ name, description: command.description }));
		},
		sendUserMessage(content: unknown) {
			outbox().userMessages.push(toText(content));
		},
		sendMessage(message: { customType?: string; content?: unknown; details?: unknown }, options?: { triggerTurn?: boolean }) {
			const out = { customType: message.customType ?? "ai-os.agy-bridge.message", content: toText(message.content), details: message.details };
			(options?.triggerTurn ? outbox().followUps : outbox().messages).push(out);
		},
		async exec(command: string, args: string[], options: { timeout?: number; signal?: AbortSignal; cwd?: string } = {}) {
			let killed = false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				const proc = Bun.spawn([command, ...args], { cwd: options.cwd, stdout: "pipe", stderr: "pipe", signal: options.signal });
				timer = options.timeout ? setTimeout(() => ((killed = true), proc.kill()), options.timeout) : undefined;
				const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
				return { stdout, stderr, code, killed };
			} catch (error) {
				return { stdout: "", stderr: String(error), code: 1, killed };
			} finally {
				clearTimeout(timer);
			}
		},
	};
	return new Proxy(api, { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined) });
}

export type CtxOptions = {
	cwd: string;
	main: boolean;
	sessionId: string;
	sessionFile: string;
	branch: BranchEntry[];
	outbox: () => Outbox;
	signal?: AbortSignal;
};

export function createCtx(options: CtxOptions): object {
	const notify = (text: string, type = "info") => options.outbox().notices.push({ text, type });
	const ui = new Proxy(
		{
			notify,
			async editor(title: string, text?: string) {
				options.outbox().messages.push({ customType: "ai-os.agy-bridge.editor", content: `${title}\n\n${text ?? ""}` });
				return undefined;
			},
			setEditorText() {},
		},
		{ get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined) },
	);
	return {
		cwd: options.cwd,
		// Một số hook so `kind === "sub"`; hook khác so `!== "main"`.
		agent: { kind: options.main ? "main" : "sub" },
		hasUI: true,
		ui,
		signal: options.signal,
		isIdle: () => true,
		hasPendingMessages: () => false,
		sessionManager: {
			getBranch: () => options.branch,
			getEntries: () => options.branch,
			getSessionId: () => options.sessionId,
			getSessionFile: () => options.sessionFile,
		},
	};
}

export const HANDLER_TIMEOUT_MS = 10_000;

/**
 * Gọi mọi handler theo thứ tự đăng ký; handler lỗi/quá giờ trả `undefined`, không chặn handler khác.
 * `deadline` (epoch ms): ngân sách cả sự kiện — hết thì handler còn lại bị bỏ qua, để trả lời agy kịp timeout của nó.
 */
export async function emit(registry: Registry, event: string, payload: unknown, ctx: object, timeoutMs = HANDLER_TIMEOUT_MS, deadline = Infinity): Promise<unknown[]> {
	const results: unknown[] = [];
	for (const handler of registry.handlers.get(event) ?? []) {
		const budget = Math.min(timeoutMs, deadline - Date.now());
		if (budget <= 0) {
			results.push(undefined);
			continue;
		}
		const { promise: timeout, resolve } = Promise.withResolvers<undefined>();
		const timer = setTimeout(() => resolve(undefined), budget);
		try {
			const task = Promise.resolve().then(() => handler(payload, ctx));
			task.catch(() => undefined);
			results.push(await Promise.race([task, timeout]));
		} catch {
			results.push(undefined);
		} finally {
			clearTimeout(timer);
		}
	}
	return results;
}
