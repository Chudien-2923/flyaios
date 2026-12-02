// agy-bridge daemon — giữ hook OMP của mỗi conversation agy sống trong một tiến trình, như OMP giữ extension
// suốt phiên (check-gate, learning-loop nhớ trạng thái giữa các sự kiện). `hook.ts` tự khởi động daemon khi cần.
// Giao thức: một dòng JSON `{ version, input }` qua unix socket → một dòng JSON output. Tự thoát khi rảnh.
import { appendFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { Bridge, bridgeEnv, safeOutput } from "./dispatch";
import { syncEnv, syncGlobal, syncRepo } from "./sync";

const VERSION = process.argv[2] ?? "";
const env = bridgeEnv();
const IDLE_MS = Number(process.env.AGY_BRIDGE_IDLE_MS) || 30 * 60_000;
const CONVERSATION_IDLE_MS = 6 * 3_600_000;
mkdirSync(env.stateDir, { recursive: true });
const socketPath = join(env.stateDir, "daemon.sock");
const log = (text: string) => appendFileSync(join(env.stateDir, "daemon.log"), `${new Date().toISOString()} ${text}\n`);

// Cấu hình agy theo OMP: toàn cục khi daemon khởi động, từng repo khi mở conversation mới (có hiệu lực từ conversation sau).
// Sync cùng repo chạy lần lượt: hai conversation mở cùng lúc không ghi đè thư mục bản sao Skill của nhau.
const sync = syncEnv();
const syncing = new Map<string, Promise<void>>();
env.beforeLoad = cwd => {
	const run = (syncing.get(cwd) ?? Promise.resolve()).then(() =>
		syncRepo(cwd, sync).then(
			() => undefined,
			error => log(`sync ${cwd}: ${error instanceof Error ? error.message : String(error)}`),
		),
	);
	syncing.set(cwd, run);
	return run;
};

// Khóa khởi động độc quyền: nhiều `hook.ts` cùng cold-start chỉ có 1 daemon giành được `daemon.lock` và mở `daemon.sock`.
const lockDir = join(env.stateDir, "daemon.lock");
try {
	mkdirSync(lockDir);
} catch {
	try {
		if (Date.now() - statSync(lockDir).mtimeMs < 10_000) process.exit(0);
		rmSync(lockDir, { recursive: true, force: true });
		mkdirSync(lockDir);
	} catch {
		process.exit(0);
	}
}

const bridge = new Bridge(env);
let lastRequest = Date.now();
if (existsSync(socketPath)) {
	const alive = await Bun.connect({
		unix: socketPath,
		socket: {
			open(socket) {
				socket.end();
			},
			data() {},
			error() {},
		},
	}).then(
		() => true,
		() => false,
	);
	if (alive) {
		rmSync(lockDir, { recursive: true, force: true });
		process.exit(0);
	}
	rmSync(socketPath, { force: true });
}

/** `out`: phần trả lời chưa ghi xong; trả lời lớn (đoạn chèn memory/catalog) bị Bun ghi từng phần, phần còn lại ghi ở `drain`. */
const server = Bun.listen<{ buffer: string; decoder: TextDecoder; out?: Buffer }>({
	unix: socketPath,
	socket: {
		open(socket) {
			socket.data = { buffer: "", decoder: new TextDecoder() };
		},
		drain(socket) {
			flush(socket);
		},
		close(socket) {
			socket.data.out = undefined;
		},
		error(socket) {
			socket.data.out = undefined;
		},
		async data(socket, chunk) {
			socket.data.buffer += socket.data.decoder.decode(chunk, { stream: true });
			const end = socket.data.buffer.indexOf("\n");
			if (end < 0) return;
			lastRequest = Date.now();
			let event = "";
			let reply: unknown;
			try {
				const request = JSON.parse(socket.data.buffer.slice(0, end));
				event = request.input?.hookEventName ?? "";
				if (request.version !== VERSION) {
					reply = { restart: true };
					setTimeout(shutdown, 10);
				} else reply = await bridge.handle(request.input);
			} catch (error) {
				log(`${event}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
				reply = safeOutput(event);
			}
			socket.data.out = Buffer.from(`${JSON.stringify(reply)}\n`);
			flush(socket);
		},
	},
});
rmSync(lockDir, { recursive: true, force: true });
syncGlobal(sync).catch(error => log(`sync global: ${error instanceof Error ? error.message : String(error)}`));

function flush(socket: { data: { out?: Buffer }; write(data: Buffer): number; end(): void }): void {
	const out = socket.data.out;
	if (!out) return;
	try {
		const written = socket.write(out);
		if (written < out.length) {
			socket.data.out = out.subarray(Math.max(written, 0));
			return;
		}
		socket.data.out = undefined;
		socket.end();
	} catch {
		socket.data.out = undefined;
	}
}

function shutdown(): void {
	server.stop(true);
	if (existsSync(socketPath)) rmSync(socketPath);
	process.exit(0);
}

setInterval(() => {
	if (Date.now() - lastRequest > IDLE_MS) shutdown();
	bridge.evict(CONVERSATION_IDLE_MS);
}, Math.min(60_000, IDLE_MS));
process.on("SIGTERM", shutdown);
log(`daemon started version=${VERSION}`);
