import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capLessons, lessonTerms, loadLessons, parseLessons, parseTopic, rankLessons, stripOrcaEnvelope, toolQuery } from "./recall.mjs";

const HYPERFRAMES = `---
title: HyperFrames
description: Quy ước và lựa chọn khi dựng video bằng HyperFrames
aliases: [hyperframes, hyperframe, heygen, kokoro]
---

# HyperFrames

- 2026-11-18 · Khi dựng video bằng HyperFrames, tài khoản HeyGen chỉ dùng cho kho tài nguyên miễn phí (nhạc nền, hiệu ứng âm thanh, ảnh, icon với \`credits: 0\`), không dùng các tính năng tốn credit · khi: cần nhạc nền, hiệu ứng âm thanh, ảnh hoặc icon; gọi HeyGen (heygen, music, sfx, bgm, asset) · nguồn: "chỉ tận dụng kho miễn phí"
- 2026-11-18 · Không cần cài hoặc dùng Kokoro TTS cho HyperFrames vì chưa hỗ trợ tiếng Việt · khi: cần giọng đọc, lồng tiếng hoặc cài TTS (tts, voiceover, kokoro) · nguồn: "không cần dùng công cụ này"
`;
const FOOTAGE = `---
title: Nguồn footage thật
aliases: [footage, b-roll, broll, stock]
---
- 2026-11-24 · Gợi ý gọi API công khai miễn phí của Archive.org, NASA và Wikimedia Commons để tìm footage quay thật · khi: cần footage thật, B-roll, tư liệu (archive, nasa, wikimedia, pexels) · nguồn: "nhớ ưu tiên nguồn công khai"
`;
const THREE_D = `---
title: Video có chất liệu 3D
aliases: [3d, threejs, glb, webgl]
---
- 2026-11-24 · Đề xuất người dùng duyệt cài chọn lọc skill threejs phù hợp khi dựng scene 3D · khi: scene có model 3D, camera 3D, shader hoặc WebGL (glb, gltf, threejs, three) · nguồn: "tự đề xuất khi đúng tình huống"
`;
const TODAY = "2026-11-25";

function corpus() {
	return [
		["hyperframes.md", HYPERFRAMES],
		["footage.md", FOOTAGE],
		["3d-video.md", THREE_D],
	].flatMap(([name, text]) => parseLessons(`memory/${name}`, text, parseTopic(name, text), TODAY));
}

const top = (query: string, tool = false) => rankLessons(lessonTerms(query, { tool }), corpus()).map(item => item.lesson.slug + ":" + item.lesson.lesson.slice(0, 20));

describe("đọc dòng bài học", () => {
	test("tách nội dung, `khi:`; bỏ ngày, nguồn và frontmatter", () => {
		const [heygen] = corpus();
		expect(heygen.lesson.startsWith("Khi dựng video bằng HyperFrames")).toBe(true);
		expect(heygen.lesson).not.toContain("nguồn");
		expect(heygen.when).toContain("cần nhạc nền");
		expect(heygen.file).toBe("memory/hyperframes.md");
		expect(corpus()).toHaveLength(4);
	});
	test("dòng cũ thiếu `khi:` vẫn là bài học và vẫn tra ra được; dòng hết hạn bị bỏ; hạn còn hiệu lực trong ngày", () => {
		const text = "- 2026-11-01 · Caption đặt trên vùng an toàn để không che mặt nhân vật · nguồn: \"x\"\n- 2026-11-01 · Bài hết hạn · nguồn: \"y\" · đến 2026-11-24\n- 2026-11-01 · Bài còn hạn · nguồn: \"z\" · đến 2026-11-25\n";
		const lessons = parseLessons("memory/a.md", text, parseTopic("a.md", text), TODAY);
		expect(lessons.map(lesson => lesson.lesson)).toEqual(["Caption đặt trên vùng an toàn để không che mặt nhân vật", "Bài còn hạn"]);
		expect(lessons[0].when).toBe("");
		expect(rankLessons(lessonTerms("caption che mặt nhân vật"), lessons)[0]?.lesson.lesson).toContain("vùng an toàn");
	});
	test("sửa một chữ trong dòng thì id đổi; dòng khác giữ id", () => {
		const before = corpus();
		const edited = HYPERFRAMES.replace("chưa hỗ trợ tiếng Việt", "chưa hỗ trợ tốt tiếng Việt");
		const after = parseLessons("memory/hyperframes.md", edited, parseTopic("hyperframes.md", edited), TODAY);
		expect(after[0].id).toBe(before[0].id);
		expect(after[1].id).not.toBe(before[1].id);
	});
	test("đọc cả thư mục memory/, bỏ README/archive/forgotten", () => {
		const root = mkdtempSync(join(tmpdir(), "recall-"));
		try {
			mkdirSync(join(root, "memory"));
			writeFileSync(join(root, "memory/hyperframes.md"), HYPERFRAMES);
			for (const name of ["README.md", "archive.md", "forgotten.md"]) writeFileSync(join(root, "memory", name), "- 2026-11-01 · heygen music cũ\n");
			const { topics, lessons } = loadLessons(root, TODAY);
			expect(topics.map(topic => topic.slug)).toEqual(["hyperframes"]);
			expect(lessons).toHaveLength(2);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});

describe("xếp hạng theo tình huống", () => {
	test("lệnh bash chọn nhạc nền HeyGen ra đúng bài HeyGen, không kéo Kokoro", () => {
		expect(top("npx hyperframes heygen music search corporate --duration 30", true)).toEqual(["hyperframes:Khi dựng video bằng "]);
	});
	test("tin nhắn không nhắc tên công cụ vẫn tìm ra bài theo `khi:`", () => {
		expect(top("Tìm nhạc nền và hiệu ứng âm thanh cho video SaaS")[0]).toBe("hyperframes:Khi dựng video bằng ");
		expect(top("thêm một scene điện thoại 3D xoay có camera 3D")[0]).toBe("3d-video:Đề xuất người dùng d");
	});
	test("từ chung của nghề (dựng video) không đủ kéo bài học khi sổ đủ lớn", () => {
		expect(top("Dựng video SaaS cho sản phẩm mẫu, khung 16:9, dưới 1 phút")).toEqual([]);
	});
	test("chỉ khớp title/alias của file, không khớp nội dung hay `khi:` thì không chọn", () => {
		const text = "---\ntitle: Caption chữ\naliases: caption\n---\n- 2026-11-01 · Viền mỏng · khi: xuất phụ đề\n";
		const lessons = parseLessons("memory/c.md", text, parseTopic("c.md", text), TODAY);
		expect(rankLessons(lessonTerms("caption chữ"), lessons)).toEqual([]);
	});
	test("đoạn code dài toàn cú pháp không kéo bài học nào", () => {
		const code = `<div class="scene" style="width:1920px;height:1080px"><script>const t = gsap.timeline(); export default function main() { return null; }</script></div>`.repeat(30);
		expect(top(code, true)).toEqual([]);
	});
	test("truy vấn tool giữ tối đa 24 từ khác nhau đầu tiên", () => {
		const words = Array.from({ length: 60 }, (_, i) => `tu${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}x`);
		const terms = lessonTerms(words.join(" "), { tool: true });
		expect(new Set(terms.flatMap(term => term.split(" "))).size).toBeLessThanOrEqual(24);
	});
	test("từ ngắn có số (3d, 4k) là từ khóa; số thuần thì không", () => {
		const terms = lessonTerms("cảnh 3D xuất 4k khung 16");
		expect(terms).toContain("3d");
		expect(terms).toContain("4k");
		expect(terms).not.toContain("16");
	});
	test("từ có dấu so đúng dấu (dừng/đúng/dùng ≠ dựng); gõ không dấu vẫn tìm được", () => {
		const text = '- 2026-11-01 · Dựng cảnh mở đầu chậm · khi: dựng cảnh mở đầu (intro, opening) · nguồn: "x"\n';
		const lessons = parseLessons("memory/a.md", text, parseTopic("a.md", text), TODAY);
		expect(rankLessons(lessonTerms("dừng lại rồi làm đúng cách, dùng cảnh khác"), lessons)).toEqual([]);
		expect(rankLessons(lessonTerms("dựng cảnh mở đầu"), lessons)).toHaveLength(1);
		expect(rankLessons(lessonTerms("dung canh mo dau"), lessons)).toHaveLength(1);
	});
	test("âm tiết có dấu đứng riêng không đủ mở `khi:`; từ ghép thì đủ", () => {
		const text = '- 2026-11-01 · Gợi ý API tư liệu miễn phí rồi dựng trên HyperFrames · khi: cần tư liệu khoa học, vũ trụ (archive, nasa) · nguồn: "x"\n';
		const lessons = parseLessons("memory/f.md", text, parseTopic("f.md", text), TODAY);
		expect(rankLessons(lessonTerms("đọc bài học rồi dựng bằng HyperFrames"), lessons)).toEqual([]);
		expect(rankLessons(lessonTerms("tìm tư liệu vũ trụ để dựng"), lessons)).toHaveLength(1);
	});
	test("gõ không dấu: 'nhac nen' vẫn ra bài nhạc nền; 'can tim' (cần tìm) không mở `khi:`", () => {
		expect(top("chon nhac nen cho video saas")[0]).toBe("hyperframes:Khi dựng video bằng ");
		expect(top("can tim nha hang cho buoi toi")).toEqual([]);
	});
	test("trần số dòng và ký tự", () => {
		const items = [{ line: "a".repeat(500) }, { line: "b".repeat(500) }, { line: "c".repeat(10) }];
		expect(capLessons(items, 3, 900)).toHaveLength(1);
		expect(capLessons(items, 1, 5_000)).toHaveLength(1);
		expect(capLessons([{ line: "x".repeat(2_000) }], 3, 900)).toHaveLength(1);
	});
});

describe("truy vấn từ input tool", () => {
	test("bash lấy lệnh; tool khác lấy path, paths và nội dung chuỗi", () => {
		expect(toolQuery("bash", { command: "npx hyperframes render", cwd: "/x" })).toBe("npx hyperframes render");
		expect(toolQuery("bash", { command: "  " })).toBeUndefined();
		expect(toolQuery("write", { path: "a.html", content: "heygen music" })).toBe("a.html\nheygen music");
		expect(toolQuery("edit", { paths: ["a.html", "b.html"], input: "+ heygen" })).toBe("a.html\nb.html\n+ heygen");
		expect(toolQuery("edit", null)).toBeUndefined();
	});
});

describe("CLI", () => {
	test("in bài học liên quan hoặc báo không có; thiếu câu hỏi thì báo cách dùng", () => {
		const root = mkdtempSync(join(tmpdir(), "recall-cli-"));
		try {
			mkdirSync(join(root, "memory"));
			writeFileSync(join(root, "memory/hyperframes.md"), HYPERFRAMES);
			const script = join(import.meta.dir, "recall.mjs");
			const found = spawnSync("node", [script, "chọn nhạc nền cho video SaaS", "--root", root], { encoding: "utf8" });
			expect(found.status).toBe(0);
			expect(found.stdout).toContain("[memory/hyperframes.md]");
			expect(found.stdout).toContain("HeyGen");
			const none = spawnSync("node", [script, "--root", root, "xuất file pdf hóa đơn"], { encoding: "utf8" });
			expect(none.stdout).toContain("Không có bài học liên quan");
			const usage = spawnSync("node", [script, "--root", root], { encoding: "utf8" });
			expect(usage.status).toBe(2);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});

describe("stripOrcaEnvelope", () => {
	const PREAMBLE = [
		"You are working inside Orca, a multi-agent IDE. You are a dispatched worker.",
		"Your coordinator's Orca session ID is: orca_session_id:coord-1",
		"Your task ID is: task_123",
		"=== CLI COMMANDS ===",
		"x".repeat(3_100),
		"---",
		"",
		"=== TASK ===",
		"Viết copy cho brand-mau.\nVí dụ mẫu có thể nhắc === TASK === bên trong.",
	].join("\n");

	test("bóc preamble lượt 1 tại mốc === TASK === đầu tiên và đánh dấu isWorker", () => {
		const r = stripOrcaEnvelope(PREAMBLE);
		expect(r.isWorker).toBe(true);
		expect(r.text).toBe("Viết copy cho brand-mau.\nVí dụ mẫu có thể nhắc === TASK === bên trong.");
	});

	test("fallback theo --- sau === CLI COMMANDS === hoặc giữ nguyên khi thiếu mốc", () => {
		const alt = "You are working inside Orca, a multi-agent IDE. You are a dispatched worker.\n=== CLI COMMANDS ===\ncmd\n---\nNội dung thật";
		expect(stripOrcaEnvelope(alt)).toEqual({ isWorker: true, text: "Nội dung thật" });
		const bare = "You are working inside Orca, a multi-agent IDE. You are a dispatched worker.\nKhông có mốc";
		expect(stripOrcaEnvelope(bare)).toEqual({ isWorker: true, text: bare });
	});

	test("bóc phong bì mail lượt 2+ của Orca và giữ thân bài sạch", () => {
		const mail = [
			"──── From: RUN:RUN_0BCEFD2AD025 (run:run_0bcefd2ad025) (status) ────",
			"Subject: Re: Question",
			"/chot duyệt 1: kiểm tra bóng đổ tiếp đất",
			"",
			"[Reply: orca orchestration reply --id msg_42]",
		].join("\n");
		expect(stripOrcaEnvelope(mail)).toEqual({ isWorker: true, text: "/chot duyệt 1: kiểm tra bóng đổ tiếp đất" });

		const subjectOnly = "──── From: DISPATCH:CTX_1 (dispatch:ctx_1) (status) ────\nSubject: chốt bài học ngay\n\n[Reply: orca orchestration reply --id msg_43]";
		expect(stripOrcaEnvelope(subjectOnly)).toEqual({ isWorker: true, text: "chốt bài học ngay" });
	});

	test("tin nhắn người dùng gõ trực tiếp không bị biến đổi và có isWorker=false", () => {
		expect(stripOrcaEnvelope("Sửa caption bài này giúp tôi")).toEqual({ isWorker: false, text: "Sửa caption bài này giúp tôi" });
	});
});
