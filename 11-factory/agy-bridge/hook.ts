// agy-bridge — lệnh hook toàn cục của Antigravity CLI (khai báo trong `~/.gemini/config/hooks.json` bởi `sync.ts --install`).
// Đọc payload agy từ stdin, chuyển cho daemon (tự khởi động nếu chưa chạy), in output JSON. Mọi lỗi → output an toàn,
// agy chạy tiếp như không có hook. Daemon không dùng được → xử lý ngay trong tiến trình này (hook nhớ trạng thái kém hơn).
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { type AgyInput, type AgyOutput, Bridge, bridgeEnv, safeOutput } from "./dispatch";

const DIR = import.meta.dir;

/** Phiên bản code bridge: đổi file nào thì daemon cũ tự thoát và khởi động lại bằng code mới. */
function version(): string {
	const files = [DIR, join(DIR, "shim")].flatMap(dir =>
		readdirSync(dir)
			.filter(name => name.endsWith(".ts") && !name.endsWith(".test.ts"))
			.map(name => join(dir, name)),
	);
	return files
		.sort()
		.map(file => statSync(file).mtimeMs)
		.join(":");
}

async function request(socketPath: string, payload: string, timeoutMs: number): Promise<unknown> {
	const { promise, resolve, reject } = Promise.withResolvers<unknown>();
	const decoder = new TextDecoder();
	let buffer = "";
	// Payload lớn (prompt handoff hoặc nội dung edit > 8 KB buffer unix socket macOS) phải ghi tiếp ở `drain`, nếu không sẽ mất `\n` cuối dòng.
	let pending: Buffer | undefined = Buffer.from(payload);
	const flush = (socket: { write(data: Buffer): number }) => {
		if (!pending) return;
		const written = socket.write(pending);
		if (written < pending.length) {
			pending = pending.subarray(Math.max(written, 0));
			return;
		}
		pending = undefined;
	};
	let connectedSocket: { end(): void } | undefined;
	const timer = setTimeout(() => {
		try {
			connectedSocket?.end();
		} catch {}
		reject(new Error("daemon timeout"));
	}, timeoutMs);
	// Trả lời là một dòng JSON: đủ dòng là xong, không chờ socket đóng.
	const finish = () => {
		const end = buffer.indexOf("\n");
		if (end < 0) return false;
		try {
			resolve(JSON.parse(buffer.slice(0, end)));
		} catch (error) {
			reject(error);
		}
		return true;
	};
	try {
		await Bun.connect({
			unix: socketPath,
			socket: {
				open(socket) {
					connectedSocket = socket;
					flush(socket);
				},
				drain(socket) {
					flush(socket);
				},
				data(socket, chunk) {
					buffer += decoder.decode(chunk, { stream: true });
					if (finish()) socket.end();
				},
				close() {
					if (!finish()) reject(new Error("daemon closed without reply"));
				},
				error(_socket, error) {
					reject(error);
				},
			},
		});
		return await promise;
	} finally {
		clearTimeout(timer);
	}
}

class DaemonTimeout extends Error {}

/** Thời gian chờ daemon, dưới timeout hook agy đặt ở `sync.ts --install` (60 s; Stop 620 s). */
function clientTimeoutMs(event: string, endTimeoutMs: number): number {
	const override = Number(process.env.AGY_BRIDGE_CLIENT_TIMEOUT_MS);
	if (override > 0) return override;
	return event === "Stop" ? endTimeoutMs + 5_000 : 50_000;
}

/**
 * Daemon không trả lời kịp → `DaemonTimeout` (trả output an toàn, không khởi động daemon mới, không chạy lại trong tiến trình:
 * cả hai đều làm vượt timeout của agy). Chỉ khi không kết nối được mới khởi động daemon.
 */
async function viaDaemon(input: AgyInput): Promise<AgyOutput> {
	const env = bridgeEnv();
	const socketPath = join(env.stateDir, "daemon.sock");
	const v = version();
	const payload = `${JSON.stringify({ version: v, input })}\n`;
	const deadline = Date.now() + clientTimeoutMs(input.hookEventName, env.endTimeoutMs);
	const ask = async (): Promise<unknown> => {
		const remaining = deadline - Date.now();
		if (remaining <= 0) throw new DaemonTimeout();
		try {
			return await request(socketPath, payload, remaining);
		} catch (error) {
			if (error instanceof Error && error.message === "daemon timeout") throw new DaemonTimeout();
			throw error;
		}
	};
	for (let attempt = 0; attempt < 2; attempt++) {
		let reply: unknown;
		try {
			reply = await ask();
		} catch (error) {
			if (error instanceof DaemonTimeout) throw error;
			Bun.spawn(["bun", join(DIR, "daemon.ts"), v], { stdio: ["ignore", "ignore", "ignore"], env: process.env }).unref();
			for (let wait = 0; wait < 30 && reply === undefined; wait++) {
				await Bun.sleep(100);
				try {
					reply = await ask();
				} catch (retryError) {
					if (retryError instanceof DaemonTimeout) throw retryError;
				}
			}
		}
		if (reply && typeof reply === "object" && "restart" in reply) {
			await Bun.sleep(200);
			continue;
		}
		if (reply && typeof reply === "object") return reply as AgyOutput;
	}
	throw new Error("daemon unavailable");
}

const raw = await Bun.stdin.text();
let event = "";
let output: AgyOutput;
try {
	const input: AgyInput = JSON.parse(raw);
	event = input.hookEventName;
	try {
		output = await viaDaemon(input);
	} catch (error) {
		if (error instanceof DaemonTimeout) throw error;
		output = await new Bridge(bridgeEnv()).handle(input);
	}
} catch {
	output = safeOutput(event);
}
await Bun.write(Bun.stdout, JSON.stringify(output));
// Socket/daemon con có thể giữ event loop; agy chờ hook thoát.
process.exit(0);
