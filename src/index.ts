import { Hono } from "hono";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  Types & Environment                                                */
/* ------------------------------------------------------------------ */

type Bindings = {
  DB: D1Database;
  R2_BUCKET?: R2Bucket;
  ASSETS?: Fetcher;
  JWT_SECRET: string;
  ADMIN_MEMBER_PIN?: string;
};

type Variables = {
  user: { id: number; username: string; role: string };
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allowHeaders: ["Content-Type", "Authorization"] }));

/* ------------------------------------------------------------------ */
/*  Authentication helpers (Web Crypto, zero external deps)            */
/* ------------------------------------------------------------------ */

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64urlEncode = (buf: Uint8Array | ArrayBuffer): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const b64urlDecode = (str: string): Uint8Array => {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

const pbkdf2 = async (password: string, salt: Uint8Array): Promise<Uint8Array> => {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: "SHA-256" },
    key,
    256
  );
  return new Uint8Array(bits);
};

const hashPassword = async (password: string): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt);
  return `pbkdf2_sha256$100000$${b64urlEncode(salt)}$${b64urlEncode(hash)}`;
};

const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  if (stored.startsWith("pbkdf2_sha256$")) {
    try {
      const [, iterStr, saltB64, hashB64] = stored.split("$");
      if (!iterStr || !saltB64 || !hashB64) return false;
      const salt = b64urlDecode(saltB64);
      const hash = await pbkdf2(password, salt);
      return b64urlEncode(hash) === hashB64;
    } catch {
      return false;
    }
  }
  // 純文字比對（例如 seed 建立的預設管理員）
  return stored === password;
};

const signToken = async (payload: { id: number; username: string; role: string }, secret: string): Promise<string> => {
  const header = b64urlEncode(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = b64urlEncode(enc.encode(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 })));
  const sigInput = `${header}.${body}`;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(sigInput)));
  return `${sigInput}.${b64urlEncode(sig)}`;
};

const verifyToken = async (token: string, secret: string): Promise<{ id: number; username: string; role: string } | null> => {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const sigInput = `${parts[0]}.${parts[1]}`;
    const key = await crypto.subtle.importKey("raw", enc.encode(secret) as unknown as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, b64urlDecode(parts[2]) as unknown as BufferSource, enc.encode(sigInput) as unknown as BufferSource);
    if (!valid) return null;
    const data = JSON.parse(dec.decode(b64urlDecode(parts[1])));
    if (data.exp * 1000 < Date.now()) return null;
    return { id: data.id, username: data.username, role: data.role };
  } catch {
    return null;
  }
};

/* ------------------------------------------------------------------ */
/*  Safe D1 helpers — never throw "results is not iterable"            */
/* ------------------------------------------------------------------ */

const toRows = (res: D1Result<Record<string, unknown>> | undefined | null): Record<string, unknown>[] => {
  if (!res || !Array.isArray(res.results)) return [];
  return res.results as Record<string, unknown>[];
};

const first = (res: D1Result<Record<string, unknown>> | undefined | null): Record<string, unknown> | null => {
  const rows = toRows(res);
  return rows.length > 0 ? rows[0] : null;
};

/* ------------------------------------------------------------------ */
/*  Admin settings — member directory PIN (persisted, default 1234)    */
/* ------------------------------------------------------------------ */

const getDirectoryPin = async (c: any): Promise<string> => {
  const row = first(
    await c.env.DB.prepare("SELECT value FROM admin_settings WHERE key = 'member_directory_pin'").all()
  );
  if (row?.value) return String(row.value);
  return (c.env.ADMIN_MEMBER_PIN as string) || "1234";
};

/* ------------------------------------------------------------------ */
/*  Middleware                                                         */
/* ------------------------------------------------------------------ */

const auth = async (c: any, next: any) => {
  const header = c.req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const user = token ? await verifyToken(token, c.env.JWT_SECRET) : null;
  if (!user) return c.json({ error: "未授權，請先登入" }, 401);
  c.set("user", user);
  await next();
};

const adminOnly = async (c: any, next: any) => {
  const user = c.get("user");
  if (!user || user.role !== "admin") return c.json({ error: "需要管理員權限" }, 403);
  await next();
};

const bearerViewer = async (c: any): Promise<{ id: number; username: string; role: string } | null> => {
  const header = c.req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return token ? verifyToken(token, c.env.JWT_SECRET) : null;
};

/* ------------------------------------------------------------------ */
/*  Validation schemas                                                 */
/* ------------------------------------------------------------------ */

const userCreateSchema = z.object({
  username: z
    .string()
    .min(3, "用戶名稱至少 3 個字元")
    .max(30, "用戶名稱最多 30 個字元")
    .regex(/^[a-zA-Z0-9_]+$/, "用戶名稱僅能包含英文字母、數字和底線"),
  member_id: z
    .string()
    .min(2, "會員ID至少 2 個字元")
    .max(40, "會員ID最多 40 個字元")
    .regex(/^[a-zA-Z0-9_-]+$/, "會員ID僅能包含英文字母、數字、底線和連字號"),
  password: z.string().min(8, "密碼至少 8 個字元").max(72, "密碼最多 72 個字元"),
});

const userEditSchema = z.object({
  username: z
    .string()
    .min(3, "用戶名稱至少 3 個字元")
    .max(30, "用戶名稱最多 30 個字元")
    .regex(/^[a-zA-Z0-9_]+$/, "用戶名稱僅能包含英文字母、數字和底線")
    .optional(),
  password: z.string().min(8, "密碼至少 8 個字元").max(72, "密碼最多 72 個字元").optional(),
});

const loginSchema = z.object({
  member_id: z.string().min(1, "請輸入會員ID"),
  password: z.string().min(1, "請輸入密碼"),
});

const changePasswordSchema = z.object({
  old_password: z.string().min(1, "請輸入舊密碼"),
  new_password: z.string().min(8, "新密碼至少 8 個字元").max(72, "新密碼最多 72 個字元"),
});

const changePinSchema = z.object({
  current_pin: z.string().min(1, "請輸入目前 PIN"),
  new_pin: z.string().min(4, "新 PIN 至少 4 個字元").max(20, "新 PIN 最多 20 個字元"),
});

const tournamentSchema = z.object({
  title: z.string().min(2, "標題至少 2 個字元").max(120, "標題最多 120 個字元"),
  type: z.enum(["individual", "team", "three_decks"]),
  max_team_members: z.number().int().min(1).max(10).optional(),
  max_participants: z.number().int().min(1).max(100000).optional().nullable(),
  reserve_slots: z.number().int().min(0).max(100000).optional().nullable(),
  show_decks_publicly: z.boolean().optional(),
  is_deck_locked: z.boolean().optional(),
  status: z.enum(["upcoming", "registration", "in_progress", "completed"]).optional(),
});

const imageUrl = z.string().refine((v) => /^(\/api\/asset\/|data:image\/)/i.test(v), "請使用上傳的卡組圖片（禁止貼上外部網址）");

const deckEntrySchema = z.object({
  deck_name: z.string().min(1, "請填寫卡組名稱").max(100),
  deck_image_url: imageUrl,
});

const registerIndividualSchema = z.object({
  deck_name: z.string().min(1, "請填寫卡組名稱").max(100),
  deck_image_url: imageUrl,
});

const registerThreeDecksSchema = z.object({
  decks: z.array(deckEntrySchema).length(3, "三牌組賽制（BO3）需提交 3 副卡組"),
});

const registerTeamSchema = z.object({
  team_name: z.string().min(2, "隊名至少 2 個字元").max(60),
  deck_name: z.string().min(1, "請填寫卡組名稱").max(100),
  deck_image_url: imageUrl,
  members: z
    .array(
      z.object({
        username: z.string().min(1, "請填寫隊員用戶名稱"),
        deck_name: z.string().min(1, "請填寫卡組名稱").max(100),
        deck_image_url: imageUrl,
      })
    )
    .min(1, "一支隊伍至少需要 1 名隊友"),
});

const matchSchema = z.object({
  player_1_id: z.number().int().nullable().optional(),
  player_2_id: z.number().int().nullable().optional(),
  team_1_id: z.number().int().nullable().optional(),
  team_2_id: z.number().int().nullable().optional(),
  first_player_id: z.number().int().nullable().optional(),
  winner_id: z.number().int().nullable().optional(),
  winner_team_id: z.number().int().nullable().optional(),
  round_number: z.number().int().min(1).nullable().optional(),
  table_number: z.number().int().min(1).max(200).nullable().optional(),
  time_slot: z.string().max(40).nullable().optional(),
  status: z.enum(["pending", "in_progress", "completed"]).optional(),
});

const bracketConfigSchema = z.object({
  bracket_type: z.enum(["round_robin", "single_elim", "double_elim"]).optional(),
  seed: z.array(z.number().int().positive().nullable()).max(300).optional(),
});

const scheduleCanvasSchema = z.object({
  tables: z.array(z.number().int().min(1).max(200)).max(64).optional(),
  time_slots: z.array(z.string().min(1).max(40)).max(64).optional(),
});

const matchScheduleSchema = z.object({
  updates: z
    .array(
      z.object({
        id: z.number().int().positive(),
        round_number: z.number().int().min(1),
        table_number: z.number().int().min(1).max(200).nullable().optional(),
        time_slot: z.string().min(1).max(40).nullable().optional(),
      })
    )
    .min(1)
    .max(500),
});

/* ------------------------------------------------------------------ */
/*  Public: health & image upload                                      */
/* ------------------------------------------------------------------ */

app.get("/api/health", (c) => c.json({ ok: true, time: new Date().toISOString() }));

app.post("/api/upload", async (c) => {
  try {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!file || typeof file === "string" || !(file instanceof File)) return c.json({ error: "未上傳任何檔案" }, 400);
    if (file.size > 4 * 1024 * 1024) return c.json({ error: "檔案過大（上限 4MB）" }, 400);
    const buffer = await file.arrayBuffer();
    const key = `decks/${Date.now()}-${crypto.randomUUID()}.${file.name.split(".").pop() ?? "png"}`;

    if (c.env.R2_BUCKET) {
      await c.env.R2_BUCKET.put(key, buffer, { httpMetadata: { contentType: file.type } });
      return c.json({ url: `/api/asset/${key}` });
    }
    const dataUrl = `data:${file.type || "image/png"};base64,${btoa(String.fromCharCode(...new Uint8Array(buffer)))}`;
    return c.json({ url: dataUrl, note: "尚未設定 R2 儲存桶，圖片已以 Base64 形式內嵌（僅建議用於小型圖片）" });
  } catch (e: any) {
    return c.json({ error: `上傳失敗：${e.message || "未知錯誤"}` }, 500);
  }
});

app.get("/api/asset/*", async (c) => {
  if (!c.env.R2_BUCKET) return new Response("找不到資源 — 尚未設定 R2 儲存桶", { status: 404 });
  const key = c.req.path.replace("/api/asset/", "");
  const obj = await c.env.R2_BUCKET.get(key);
  if (!obj) return new Response("找不到資源", { status: 404 });
  const headers = new Headers();
  obj.httpMetadata?.contentType && headers.set("Content-Type", obj.httpMetadata.contentType);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(obj.body, { headers });
});

/* ------------------------------------------------------------------ */
/*  Auth routes (public registration disabled; accounts created by     */
/*  administrators via /api/admin/users)                               */
/* ------------------------------------------------------------------ */

const handleLogin = async (c: Context<{ Bindings: Bindings }>) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { member_id, password } = parsed.data;
  const cleanMemberId = member_id.trim();

  // 會員ID 或用戶名稱皆可登入（不區分大小寫）
  const row = first(
    await c.env.DB.prepare(
      "SELECT id, username, member_id, password_hash, role FROM users WHERE lower(member_id) = lower(?) OR lower(username) = lower(?)"
    ).bind(cleanMemberId, cleanMemberId).all()
  );
  if (!row) return c.json({ error: "會員ID或密碼錯誤" }, 401);
  const ok = await verifyPassword(password, row.password_hash as string);
  if (!ok) return c.json({ error: "會員ID或密碼錯誤" }, 401);

  const user = { id: row.id as number, username: row.username as string, role: row.role as string };
  const token = await signToken(user, c.env.JWT_SECRET);
  return c.json({ token, user });
};

app.post("/api/auth/login", handleLogin);
/** 登入別名（與 /api/auth/login 相同邏輯） */
app.post("/api/login", handleLogin);

app.get("/api/auth/me", auth, async (c) => {
  const u = c.get("user");
  const row = first(await c.env.DB.prepare("SELECT id, username, member_id, role, created_at FROM users WHERE id = ?").bind(u.id).all());
  return c.json({ user: row });
});

app.patch("/api/auth/me", auth, async (c) => {
  const u = c.get("user");
  const body = await c.req.json().catch(() => null);
  const { username } = body || {};
  if (!username || typeof username !== "string" || username.trim().length < 3) {
    return c.json({ error: "用戶名稱至少需要 3 個字元" }, 400);
  }
  const clean = username.trim().slice(0, 30);
  const taken = first(await c.env.DB.prepare("SELECT id FROM users WHERE username = ? AND id != ?").bind(clean, u.id).all());
  if (taken) return c.json({ error: "此用戶名稱已被使用" }, 409);
  await c.env.DB.prepare("UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?").bind(clean, u.id).run();
  const row = first(await c.env.DB.prepare("SELECT id, username, member_id, role, created_at FROM users WHERE id = ?").bind(u.id).all());
  return c.json({ user: row });
});

/* ------------------------------------------------------------------ */
/*  User: change password                                              */
/* ------------------------------------------------------------------ */

app.post("/api/user/change-password", auth, async (c) => {
  const parsed = changePasswordSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { old_password, new_password } = parsed.data;

  const u = c.get("user");
  const row = first(await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(u.id).all());
  if (!row) return c.json({ error: "找不到該用戶" }, 404);
  const ok = await verifyPassword(old_password, row.password_hash as string);
  if (!ok) return c.json({ error: "舊密碼不正確" }, 400);

  const hash = await hashPassword(new_password);
  await c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(hash, u.id).run();
  return c.json({ ok: true, message: "密碼已更新" });
});

/* ------------------------------------------------------------------ */
/*  Admin: user management                                             */
/* ------------------------------------------------------------------ */

app.post("/api/admin/users", auth, adminOnly, async (c) => {
  const parsed = userCreateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);

  const { username, member_id, password } = parsed.data;
  const cleanMemberId = member_id.trim();
  const existing = first(
    await c.env.DB.prepare("SELECT id FROM users WHERE lower(member_id) = lower(?) OR username = ?")
      .bind(cleanMemberId, username).all()
  );
  if (existing) return c.json({ error: "此會員ID或用戶名稱已被使用" }, 409);

  const hash = await hashPassword(password);
  const b = await c.env.DB.prepare(
    "INSERT INTO users (username, member_id, password_hash, role) VALUES (?, ?, ?, 'player') RETURNING id"
  ).bind(username, cleanMemberId, hash).first();
  if (!b || !b.id) return c.json({ error: "帳戶建立失敗" }, 500);

  return c.json({ user: { id: b.id as number, username, member_id: cleanMemberId, role: "player" } }, 201);
});

app.patch("/api/admin/users/:id", auth, adminOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const body = await c.req.json().catch(() => null);
  const parsed = userEditSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { username, password } = parsed.data;

  const existing = first(await c.env.DB.prepare("SELECT id, role FROM users WHERE id = ?").bind(id).all());
  if (!existing) return c.json({ error: "找不到該用戶" }, 404);
  if (!username && !password) return c.json({ error: "沒有需要更新的欄位" }, 400);

  if (username) {
    const taken = first(await c.env.DB.prepare("SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?").bind(username, id).all());
    if (taken) return c.json({ error: "此用戶名稱已被使用" }, 409);
  }

  if (username && password) {
    const hash = await hashPassword(password);
    await c.env.DB.prepare("UPDATE users SET username = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(username, hash, id).run();
  } else if (password) {
    const hash = await hashPassword(password);
    await c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(hash, id).run();
  } else {
    await c.env.DB.prepare("UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?").bind(username, id).run();
  }

  const row = first(await c.env.DB.prepare("SELECT id, username, member_id, role, created_at FROM users WHERE id = ?").bind(id).all());
  return c.json({ user: row, message: "用戶資料已更新" });
});

app.get("/api/admin/users", auth, adminOnly, async (c) => {
  const rows = toRows(
    await c.env.DB.prepare(
      "SELECT id, username, member_id, role, created_at FROM users ORDER BY created_at DESC LIMIT 200"
    ).all()
  );
  return c.json({ users: rows });
});

/* ------------------------------------------------------------------ */
/*  Admin: protected member directory (secondary PIN)                  */
/* ------------------------------------------------------------------ */

app.post("/api/admin/members", auth, adminOnly, async (c) => {
  const expected = await getDirectoryPin(c);

  const body = await c.req.json().catch(() => null);
  const pin = (body?.pin ?? "").toString();
  if (!pin) return c.json({ error: "請輸入會員資料庫 PIN" }, 400);
  if (pin !== expected) return c.json({ error: "PIN 錯誤，無法解鎖會員資料庫" }, 403);

  const rows = toRows(
    await c.env.DB.prepare(
      `SELECT u.id, u.username, u.member_id, u.role, u.created_at,
              (SELECT COUNT(*) FROM registrations r WHERE r.user_id = u.id AND r.status = 'active') AS active_entries,
              (SELECT COUNT(*) FROM matches m WHERE m.winner_id = u.id) AS wins,
              (SELECT COUNT(*) FROM matches m WHERE m.player_1_id = u.id OR m.player_2_id = u.id) AS games,
              (SELECT COUNT(*) FROM registrations r WHERE r.user_id = u.id AND r.status = 'disqualified') AS disqualified_entries
       FROM users u ORDER BY u.created_at ASC LIMIT 500`
    ).all()
  );
  return c.json({ members: rows });
});

app.post("/api/admin/change-pin", auth, adminOnly, async (c) => {
  const parsed = changePinSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { current_pin, new_pin } = parsed.data;

  const current = await getDirectoryPin(c);
  if (current_pin !== current) return c.json({ error: "目前 PIN 錯誤" }, 403);

  await c.env.DB.prepare(
    `INSERT INTO admin_settings (key, value, updated_at)
     VALUES ('member_directory_pin', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).bind(new_pin).run();
  return c.json({ ok: true, message: "會員資料庫 PIN 已更新" });
});

/* ------------------------------------------------------------------ */
/*  Users (public profiles)                                            */
/* ------------------------------------------------------------------ */

app.get("/api/users/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const user = first(await c.env.DB.prepare("SELECT id, username, role, created_at FROM users WHERE id = ?").bind(id).all());
  if (!user) return c.json({ error: "找不到該用戶" }, 404);

  const statsResult = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM matches m
        WHERE m.status = 'completed'
          AND m.tournament_id IN (SELECT id FROM tournaments WHERE status = 'completed')
          AND (m.winner_id = ? OR m.winner_team_id IN (SELECT team_id FROM team_members WHERE user_id = ?))) AS wins,
       (SELECT COUNT(*) FROM matches m
        WHERE m.status = 'completed'
          AND m.tournament_id IN (SELECT id FROM tournaments WHERE status = 'completed')
          AND (m.player_1_id = ? OR m.player_2_id = ?
               OR m.team_1_id IN (SELECT team_id FROM team_members WHERE user_id = ?)
               OR m.team_2_id IN (SELECT team_id FROM team_members WHERE user_id = ?))
          AND (m.winner_id IS NULL OR m.winner_id != ?)
          AND (m.winner_team_id IS NULL OR m.winner_team_id NOT IN (SELECT team_id FROM team_members WHERE user_id = ?))) AS losses
    `.replace(/\s+/g, " ").trim()
  ).bind(id, id, id, id, id, id, id, id).first();

  const matches = toRows(
    await c.env.DB.prepare(
      `SELECT m.id, m.round_number, m.first_player_id, m.winner_id, m.winner_team_id, m.status, m.tournament_id,
              t.title AS tournament_title, t.status AS tournament_status, t.type AS tournament_type,
              p1.username AS player_1_name, p2.username AS player_2_name
       FROM matches m
       LEFT JOIN tournaments t ON t.id = m.tournament_id
       LEFT JOIN users p1 ON p1.id = m.player_1_id
       LEFT JOIN users p2 ON p2.id = m.player_2_id
       WHERE (m.player_1_id = ? OR m.player_2_id = ? OR m.team_1_id IN (SELECT team_id FROM team_members WHERE user_id = ?) OR m.team_2_id IN (SELECT team_id FROM team_members WHERE user_id = ?))
       ORDER BY m.tournament_id DESC, m.round_number DESC LIMIT 200`
    ).bind(id, id, id, id).all()
  );

  const tournaments = toRows(
    await c.env.DB.prepare(
      `SELECT t.*, r.team_id, r.status AS registration_status, r.kicked_reason,
              (SELECT tm.team_name FROM teams tm WHERE tm.id = r.team_id) AS team_name
       FROM registrations r JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.user_id = ? ORDER BY t.created_at DESC`
    ).bind(id).all()
  );

  const disqualifications = toRows(
    await c.env.DB.prepare(
      `SELECT t.title AS tournament_title, (SELECT tm.team_name FROM teams tm WHERE tm.id = r.team_id) AS team_name,
              r.kicked_reason, r.registered_at
       FROM registrations r JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.user_id = ? AND r.status = 'disqualified'
       ORDER BY r.registered_at DESC`
    ).bind(id).all()
  );

  return c.json({ user, stats: { wins: statsResult?.wins ?? 0, losses: statsResult?.losses ?? 0 }, matches, tournaments, disqualifications });
});

/* ------------------------------------------------------------------ */
/*  Tournaments (admin create)                                         */
/* ------------------------------------------------------------------ */

app.get("/api/tournaments", async (c) => {
  const rows = toRows(
    await c.env.DB.prepare(
      `SELECT t.*, u.username AS creator_username,
              (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'active') AS registrant_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'reserve') AS reserve_count,
              (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id) AS match_count
       FROM tournaments t LEFT JOIN users u ON u.id = t.created_by
       ORDER BY t.created_at DESC`
    ).all()
  );
  return c.json({ tournaments: rows });
});

app.get("/api/tournaments/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const tournament = first(
    await c.env.DB.prepare(
      `SELECT t.*, u.username AS creator_username,
              (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'active') AS registrant_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'reserve') AS reserve_count
       FROM tournaments t LEFT JOIN users u ON u.id = t.created_by WHERE t.id = ?`
    ).bind(id).all()
  );
  if (!tournament) return c.json({ error: "找不到該預辦賽事" }, 404);
  return c.json({ tournament });
});

app.post("/api/tournaments", auth, adminOnly, async (c) => {
  const parsed = tournamentSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { title, type, max_team_members, max_participants, reserve_slots, show_decks_publicly, is_deck_locked, status } = parsed.data;
  const admin = c.get("user");
  const b = await c.env.DB.prepare(
    "INSERT INTO tournaments (title, type, max_team_members, max_participants, reserve_slots, show_decks_publicly, is_deck_locked, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id"
  ).bind(title, type, max_team_members ?? 1, max_participants ?? null, reserve_slots ?? 0, show_decks_publicly ? 1 : 0, is_deck_locked ? 1 : 0, status ?? "upcoming", admin.id).first();
  return c.json({ tournament: { id: b?.id, title, type, max_team_members: max_team_members ?? 1, max_participants: max_participants ?? null, reserve_slots: reserve_slots ?? 0, show_decks_publicly: show_decks_publicly ? 1 : 0, is_deck_locked: is_deck_locked ? 1 : 0, status: status ?? "upcoming" } }, 201);
});

app.patch("/api/tournaments/:id", auth, adminOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const existing = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).all());
  if (!existing) return c.json({ error: "找不到該預辦賽事" }, 404);
  const parsed = tournamentSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const merged = { ...existing, ...parsed.data, updated_at: new Date().toISOString() };
  await c.env.DB.prepare(
    "UPDATE tournaments SET title = ?, type = ?, max_team_members = ?, max_participants = ?, reserve_slots = ?, show_decks_publicly = ?, is_deck_locked = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
  ).bind(merged.title, merged.type, merged.max_team_members, merged.max_participants ?? null, merged.reserve_slots ?? 0, merged.show_decks_publicly ? 1 : 0, Number(merged.is_deck_locked ?? 0), merged.status, id).run();
  const row = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).all());
  return c.json({ tournament: row });
});

/** 完整更新賽事設定（「修改比賽資料」視窗使用）。status 省略時保留原值，
 *  使進行中／已結束的賽事編輯時不會被意外改回開放報名。 */
app.put("/api/tournaments/:id", auth, adminOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const existing = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).all());
  if (!existing) return c.json({ error: "找不到該預辦賽事" }, 404);
  const parsed = tournamentSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const { title, type, max_team_members, max_participants, reserve_slots, show_decks_publicly, is_deck_locked, status } = parsed.data;
  const effStatus = status ?? existing.status;
  await c.env.DB.prepare(
    "UPDATE tournaments SET title = ?, type = ?, max_team_members = ?, max_participants = ?, reserve_slots = ?, show_decks_publicly = ?, is_deck_locked = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
  ).bind(title, type, max_team_members ?? 1, max_participants ?? null, reserve_slots ?? 0, show_decks_publicly ? 1 : 0, is_deck_locked ? 1 : 0, effStatus, id).run();
  const row = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).all());
  return c.json({ tournament: row });
});

app.delete("/api/tournaments/:id", auth, adminOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const exists = first(await c.env.DB.prepare("SELECT id FROM tournaments WHERE id = ?").bind(id).all());
  if (!exists) return c.json({ error: "找不到該預辦賽事" }, 404);

  // 以單一交易依序刪除子資料（葉 → 根），再刪除賽事本身，
  // 避免 registrations / matches / decks / teams 參照導致外部鍵約束失敗
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM decks WHERE registration_id IN (SELECT id FROM registrations WHERE tournament_id = ?)").bind(id),
    c.env.DB.prepare("DELETE FROM matches WHERE tournament_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM registrations WHERE tournament_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM team_members WHERE team_id IN (SELECT id FROM teams WHERE tournament_id = ?)").bind(id),
    c.env.DB.prepare("DELETE FROM teams WHERE tournament_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM tournaments WHERE id = ?").bind(id),
  ]);
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/*  Registration & deck submission                                     */
/* ------------------------------------------------------------------ */

const getPublicUser = async (db: D1Database, username: string, excludeId?: number) => {
  const row = first(await db.prepare("SELECT id, username, role FROM users WHERE username = ? AND id != ?").bind(username, excludeId ?? 0).all());
  return row;
};

/** 建立報名紀錄並回傳其 id */
const insertRegistration = async (db: D1Database, userId: number, tid: number, seating: string) => {
  const b = await db.prepare("INSERT INTO registrations (user_id, tournament_id, status) VALUES (?, ?, ?) RETURNING id")
    .bind(userId, tid, seating).first();
  if (!b || !b.id) throw new Error("報名資料寫入失敗");
  return b as { id: number };
};

/** 依 slot 1..N 順序寫入多副卡組（三牌組賽制 3 副、個人／隊制 1 副） */
const insertDecks = async (db: D1Database, registrationId: number, decks: { deck_name: string; deck_image_url: string }[]) => {
  for (let i = 0; i < decks.length; i++) {
    await db.prepare("INSERT INTO decks (registration_id, deck_name, deck_image_url, slot) VALUES (?, ?, ?, ?)")
      .bind(registrationId, decks[i].deck_name, decks[i].deck_image_url, i + 1).run();
  }
};

app.get("/api/tournaments/:id/registrations", async (c) => {
  const tid = Number(c.req.param("id"));
  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);

  const viewer = await bearerViewer(c);
  const isAdminView = !!viewer && viewer.role === "admin";
  // 卡組資料僅在「管理員」或賽事開啟「公開卡組資料」時顯示；一般玩家只看到姓名／會員ID
  const decksVisible = isAdminView || Number(t.show_decks_publicly ?? 0) === 1;

  const countByStatus = async (status: string) => {
    const r = await c.env.DB.prepare(
      "SELECT COUNT(*) AS c FROM registrations WHERE tournament_id = ? AND status = ?"
    ).bind(tid, status).first();
    return Number(r?.c ?? 0);
  };

  const userRegistered = async () => {
    if (!viewer) return false;
    const r = first(await c.env.DB.prepare("SELECT id FROM registrations WHERE user_id = ? AND tournament_id = ?").bind(viewer.id, tid).all());
    return !!r;
  };

  const count = await countByStatus("active");
  const reserve_count = await countByStatus("reserve");
  const user_registered = await userRegistered();

  const hideDecks = (rows: Record<string, unknown>[]) => {
    if (decksVisible) return;
    rows.forEach((r) => { r.deck_name = null; r.deck_image_url = null; r.decks = null; });
  };

  if (t.type === "individual" || t.type === "three_decks") {
    const rows = toRows(
      await c.env.DB.prepare(
        `SELECT r.id, r.user_id, r.registered_at, r.status, r.kicked_reason, u.username,
                (SELECT d.deck_name FROM decks d WHERE d.registration_id = r.id ORDER BY d.slot ASC LIMIT 1) AS deck_name,
                (SELECT d.deck_image_url FROM decks d WHERE d.registration_id = r.id ORDER BY d.slot ASC LIMIT 1) AS deck_image_url
         FROM registrations r JOIN users u ON u.id = r.user_id
         WHERE r.tournament_id = ? ORDER BY r.registered_at`
      ).bind(tid).all()
    );
    // 三牌組賽制：一併附上全部 3 副卡組，供前端顯示卡組 1/2/3
    if (t.type === "three_decks" && decksVisible) {
      const deckRows = toRows(
        await c.env.DB.prepare(
          `SELECT r.id AS registration_id, d.slot, d.deck_name, d.deck_image_url
           FROM decks d JOIN registrations r ON r.id = d.registration_id
           WHERE r.tournament_id = ? ORDER BY r.id, d.slot`
        ).bind(tid).all()
      );
      const byReg = new Map<number, { deck_name: string; deck_image_url: string }[]>();
      for (const d of deckRows) {
        const rid = Number(d.registration_id);
        if (!byReg.has(rid)) byReg.set(rid, []);
        byReg.get(rid)!.push({ deck_name: d.deck_name as string, deck_image_url: d.deck_image_url as string });
      }
      rows.forEach((r) => { r.decks = byReg.get(Number(r.id)) ?? []; });
    }
    hideDecks(rows);
    return c.json({ hidden: !decksVisible, count, reserve_count, user_registered, registrations: rows, teams: [] });
  }

  const rows = toRows(
    await c.env.DB.prepare(
      `SELECT t.id AS team_id, t.team_name, t.captain_id, u.username AS captain_username,
              (CASE WHEN EXISTS(SELECT 1 FROM registrations rr WHERE rr.team_id = t.id AND rr.status = 'active') THEN 'active'
                    WHEN EXISTS(SELECT 1 FROM registrations rr WHERE rr.team_id = t.id AND rr.status = 'reserve') THEN 'reserve'
                    ELSE 'disqualified' END) AS status,
              (SELECT r.kicked_reason FROM registrations r WHERE r.team_id = t.id AND r.status = 'disqualified' LIMIT 1) AS kicked_reason,
              (SELECT r.id FROM registrations r WHERE r.team_id = t.id AND r.user_id = t.captain_id LIMIT 1) AS captain_registration_id
       FROM teams t JOIN users u ON u.id = t.captain_id
       WHERE t.tournament_id = ? ORDER BY t.created_at`
    ).bind(tid).all()
  );
  const teams = await Promise.all(rows.map(async (row) => {
    const members = toRows(
      await c.env.DB.prepare(
        `SELECT tm.user_id, u.username,
                (SELECT d.deck_name FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.user_id = tm.user_id AND r.tournament_id = ? ORDER BY d.slot ASC LIMIT 1) AS deck_name,
                (SELECT d.deck_image_url FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.user_id = tm.user_id AND r.tournament_id = ? ORDER BY d.slot ASC LIMIT 1) AS deck_image_url
         FROM team_members tm JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ?
         ORDER BY tm.joined_at`
      ).bind(tid, tid, row.team_id).all()
    );
    return { ...row, members };
  }));
  teams.forEach((tm) => hideDecks(tm.members));
  return c.json({ hidden: !decksVisible, count, reserve_count, user_registered, registrations: [], teams });
});

app.post("/api/tournaments/:id/register", auth, async (c) => {
  const tid = Number(c.req.param("id"));
  const user = c.get("user");
  if (user.role === "admin") return c.json({ error: "管理員無法報名參賽，請使用一般玩家帳號" }, 403);

  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);
  if (t.status !== "registration") return c.json({ error: "報名已截止（僅報名中狀態可報名）" }, 400);

  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: "請求內容無效" }, 400);

  const existingReg = first(await c.env.DB.prepare("SELECT id FROM registrations WHERE user_id = ? AND tournament_id = ?").bind(user.id, tid).all());
  if (existingReg) return c.json({ error: "您已報名此預辦賽事" }, 409);

  const countByStatus = async (status: string) => {
    const r = await c.env.DB.prepare("SELECT COUNT(*) AS c FROM registrations WHERE tournament_id = ? AND status = ?").bind(tid, status).first();
    return Number(r?.c ?? 0);
  };

  // 依照名額判斷新報名的狀態：主要名額滿 → 後備；後備也滿 → 拒絕（回傳 null 表示額滿）
  const seatingStatus = async (increment: number): Promise<"active" | "reserve" | null> => {
    const max = t.max_participants != null ? Number(t.max_participants) : null;
    const reserveLimit = Number(t.reserve_slots ?? 0);
    const [active, reserveCount] = await Promise.all([countByStatus("active"), countByStatus("reserve")]);
    if (max == null) return "active";
    if (active + increment <= max) return "active";
    if (reserveLimit > 0 && reserveCount + increment <= reserveLimit) return "reserve";
    return null;
  };

  try {
    if (t.type === "individual") {
      const parsed = registerIndividualSchema.safeParse(body);
      if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
      const { deck_name, deck_image_url } = parsed.data;

      const seating = await seatingStatus(1);
      if (seating === null) return c.json({ error: "參賽名額已滿（含後備名額），報名已截止" }, 400);

      const b = await insertRegistration(c.env.DB, user.id, tid, seating);
      await insertDecks(c.env.DB, b.id, [{ deck_name, deck_image_url }]);

      return c.json({ ok: true, message: seating === "reserve" ? "報名成功，您已被列入後備名單" : "報名成功", registration_id: b.id, status: seating }, 201);
    }

    if (t.type === "three_decks") {
      const parsed = registerThreeDecksSchema.safeParse(body);
      if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
      const decks = parsed.data.decks;
      if (new Set(decks.map((d) => d.deck_name.trim().toLowerCase())).size !== 3) {
        return c.json({ error: "三牌組賽制需要 3 副不同的卡組名稱" }, 400);
      }

      const seating = await seatingStatus(1);
      if (seating === null) return c.json({ error: "參賽名額已滿（含後備名額），報名已截止" }, 400);

      const b = await insertRegistration(c.env.DB, user.id, tid, seating);
      await insertDecks(c.env.DB, b.id, decks);

      return c.json({ ok: true, message: seating === "reserve" ? "報名成功，您已被列入後備名單" : "報名成功，已提交 3 副卡組", registration_id: b.id, status: seating }, 201);
    }

    if (t.type === "team") {
      const parsed = registerTeamSchema.safeParse(body);
      if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
      const { team_name, members, deck_name: captainDeckName, deck_image_url: captainDeckImage } = parsed.data;
      const required = (t.max_team_members as number) || 3;
      const totalMembers = members.length + 1; // captain + teammates
      if (totalMembers !== required) {
        return c.json({ error: `此預辦賽事每隊剛好需要 ${required} 名玩家（隊長 + ${required - 1} 名隊友），您提供了 ${totalMembers} 名。` }, 400);
      }

      const seating = await seatingStatus(totalMembers);
      if (seating === null) return c.json({ error: "參賽名額已滿（含後備名額），報名已截止" }, 400);

      const teammates: { id: number; username: string; deck_name: string; deck_image_url: string }[] = [];
      const seen = new Set<string>();
      for (const m of members) {
        if (seen.has(m.username)) return c.json({ error: `隊員用戶名稱重複：${m.username}` }, 400);
        seen.add(m.username);
        const tu = await getPublicUser(c.env.DB, m.username);
        if (!tu) return c.json({ error: `用戶名稱不存在：${m.username}` }, 400);
        if (tu.role === "admin") return c.json({ error: `用戶「${m.username}」為管理員，無法報名參賽` }, 403);
        teammates.push({ id: tu.id as number, username: tu.username as string, deck_name: m.deck_name, deck_image_url: m.deck_image_url });
      }

      const existingTeam = first(
        await c.env.DB.prepare("SELECT id FROM teams WHERE team_name = ? AND tournament_id = ?").bind(team_name, tid).all()
      );
      if (existingTeam) return c.json({ error: "此預辦賽事中已存在相同隊名" }, 409);

      // Ensure teammates aren't already registered in this tournament
      for (const tm of teammates) {
        const dup = first(
          await c.env.DB.prepare("SELECT id FROM registrations WHERE user_id = ? AND tournament_id = ?").bind(tm.id, tid).all()
        );
        if (dup) return c.json({ error: `用戶「${tm.username}」已報名此預辦賽事` }, 409);
      }

      const teamInsert = await c.env.DB.prepare(
        "INSERT INTO teams (team_name, tournament_id, captain_id) VALUES (?, ?, ?) RETURNING id"
      ).bind(team_name, tid, user.id).first();
      if (!teamInsert || !teamInsert.id) throw new Error("隊伍資料寫入失敗");
      const teamId = teamInsert.id as number;

      // Captain registration + deck
      const capReg = await c.env.DB.prepare("INSERT INTO registrations (user_id, tournament_id, team_id, status) VALUES (?, ?, ?, ?) RETURNING id")
        .bind(user.id, tid, teamId, seating).first();
      if (!capReg || !capReg.id) throw new Error("隊長報名失敗");
      await c.env.DB.prepare("INSERT INTO decks (registration_id, deck_name, deck_image_url) VALUES (?, ?, ?)")
        .bind(capReg.id, captainDeckName, captainDeckImage).run();
      await c.env.DB.prepare("INSERT INTO team_members (team_id, user_id) VALUES (?, ?)").bind(teamId, user.id).run();

      for (const tm of teammates) {
        const reg = await c.env.DB.prepare("INSERT INTO registrations (user_id, tournament_id, team_id, status) VALUES (?, ?, ?, ?) RETURNING id")
          .bind(tm.id, tid, teamId, seating).first();
        if (!reg || !reg.id) throw new Error(`隊員 ${tm.username} 報名失敗`);
        await c.env.DB.prepare("INSERT INTO decks (registration_id, deck_name, deck_image_url) VALUES (?, ?, ?)")
          .bind(reg.id, tm.deck_name, tm.deck_image_url).run();
        await c.env.DB.prepare("INSERT INTO team_members (team_id, user_id) VALUES (?, ?)").bind(teamId, tm.id).run();
      }

      return c.json({ ok: true, message: seating === "reserve" ? `隊伍「${team_name}」報名成功，已列入後備名單` : `隊伍「${team_name}」報名成功`, team_id: teamId, status: seating }, 201);
    }

    return c.json({ error: "不支援的賽事類型" }, 400);
  } catch (e: any) {
    return c.json({ error: `報名失敗：${e?.message || "未知錯誤"}` }, 500);
  }
});

/* ------------------------------------------------------------------ */
/*  Admin: disqualify / kick a participant or team                     */
/* ------------------------------------------------------------------ */

app.post("/api/tournaments/:id/registrations/:regId/kick", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const regId = Number(c.req.param("regId"));

  const body = await c.req.json().catch(() => null);
  const reason = (body?.reason ?? "").toString().trim();
  if (!reason) return c.json({ error: "請填寫剔除原因" }, 400);
  if (reason.length > 200) return c.json({ error: "剔除原因最多 200 個字元" }, 400);

  const reg = first(
    await c.env.DB.prepare("SELECT id, user_id, team_id, status FROM registrations WHERE id = ? AND tournament_id = ?")
      .bind(regId, tid).all()
  );
  if (!reg) return c.json({ error: "找不到該報名資料" }, 404);
  if (reg.status && reg.status === "disqualified") return c.json({ error: "該參賽者已被剔除" }, 409);

  if (reg.team_id) {
    // 整隊剔除
    await c.env.DB.prepare(
      "UPDATE registrations SET status = 'disqualified', kicked_reason = ? WHERE team_id = ? AND tournament_id = ?"
    ).bind(reason, reg.team_id, tid).run();
  } else {
    await c.env.DB.prepare(
      "UPDATE registrations SET status = 'disqualified', kicked_reason = ? WHERE id = ? AND tournament_id = ?"
    ).bind(reason, regId, tid).run();
  }

  return c.json({ ok: true, registration_id: regId, reason });
});

/** 從賽事中刪除參賽者（僅限管理員）。隊伍賽會整隊移除；
 *  若賽事已有配對紀錄則拒絕，避免外部鍵／勝負資料錯亂，請改用「剔除」。 */
app.delete("/api/tournaments/:id/registrations/:userId", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const userId = Number(c.req.param("userId"));

  const reg = first(
    await c.env.DB.prepare("SELECT id, team_id FROM registrations WHERE user_id = ? AND tournament_id = ?")
      .bind(userId, tid).all()
  );
  if (!reg) return c.json({ error: "找不到該報名資料" }, 404);

  if (reg.team_id) {
    const hasMatches = first(await c.env.DB.prepare("SELECT id FROM matches WHERE tournament_id = ? LIMIT 1").bind(tid).all());
    if (hasMatches) return c.json({ error: "已有配對紀錄，請改用「剔除」功能移除參賽者" }, 409);
    await c.env.DB.batch([
      // decks 採 ON DELETE CASCADE，隨 registrations 一併刪除
      c.env.DB.prepare("DELETE FROM registrations WHERE team_id = ?").bind(reg.team_id),
      // teams 刪除時 team_members 採 ON DELETE CASCADE 一併移除
      c.env.DB.prepare("DELETE FROM teams WHERE id = ?").bind(reg.team_id),
    ]);
  } else {
    await c.env.DB.prepare("DELETE FROM registrations WHERE id = ?").bind(reg.id).run();
  }

  return c.json({ ok: true });
});

/** 修改參賽者的卡組（1 副，或三牌組賽制共 3 副）。
 *  權限：管理員可修改任意參賽者；一般玩家僅能修改自己的卡組，
 *  且當賽事開啟「卡組鎖定」時拒絕修改（管理員不受鎖定限制）。 */
app.put("/api/tournaments/:id/registrations/:userId", auth, async (c) => {
  const tid = Number(c.req.param("id"));
  const userId = Number(c.req.param("userId"));
  const user = c.get("user");
  const isAdmin = user.role === "admin";

  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);

  const reg = first(
    await c.env.DB.prepare("SELECT id, user_id, team_id, status FROM registrations WHERE user_id = ? AND tournament_id = ?")
      .bind(userId, tid).all()
  );
  if (!reg) return c.json({ error: "找不到該報名資料" }, 404);
  if (!isAdmin && user.id !== Number(reg.user_id)) {
    return c.json({ error: "您僅能修改自己的卡組" }, 403);
  }
  if (reg.status === "disqualified") return c.json({ error: "該參賽者已被剔除，無法修改卡組" }, 409);
  if (!isAdmin && Number(t.is_deck_locked ?? 0) === 1) {
    return c.json({ error: "卡組修改已鎖定，目前無法修改卡組" }, 403);
  }

  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: "請求內容無效" }, 400);

  // 接受 { decks: [...] }（多副）或 { deck_name, deck_image_url }（單副）
  let decks: { deck_name: string; deck_image_url: string }[];
  if (Array.isArray(body.decks)) {
    decks = body.decks;
  } else if (typeof body.deck_name === "string") {
    decks = [{ deck_name: body.deck_name, deck_image_url: body.deck_image_url }];
  } else {
    return c.json({ error: "請提供卡組資料" }, 400);
  }

  const expected = t.type === "three_decks" ? 3 : 1;
  if (decks.length !== expected) {
    return c.json({ error: t.type === "three_decks" ? "三牌組賽制需要恰好 3 副卡組" : `此賽制僅需 1 副卡組` }, 400);
  }

  const parsed = z.array(deckEntrySchema).safeParse(decks);
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const validDecks = parsed.data;
  if (new Set(validDecks.map((d) => d.deck_name.trim().toLowerCase())).size !== validDecks.length) {
    return c.json({ error: "卡組名稱不可重複" }, 400);
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM decks WHERE registration_id = ?").bind(reg.id),
    ...validDecks.map((d, i) =>
      c.env.DB.prepare("INSERT INTO decks (registration_id, deck_name, deck_image_url, slot) VALUES (?, ?, ?, ?)")
        .bind(reg.id, d.deck_name, d.deck_image_url, i + 1)
    ),
  ]);

  return c.json({ ok: true, registration_id: reg.id, decks: validDecks });
});

/* ------------------------------------------------------------------ */
/*  Draw / Matchmaking                                                 */
/* ------------------------------------------------------------------ */

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const getRoundNumber = async (db: D1Database, tid: number): Promise<number> => {
  const roundNumber = await db.prepare("SELECT COALESCE(MAX(round_number),0) + 1 AS next FROM matches WHERE tournament_id = ?").bind(tid).first();
  return Number(roundNumber?.next ?? 1);
};

const winCount = (m: Record<string, unknown>[], uid: number): number => m.filter((x) => x.winner_id === uid).length;

app.post("/api/tournaments/:id/draw", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);
  if (t.status !== "in_progress" && t.status !== "registration") {
    return c.json({ error: "預辦賽事必須處於「進行中」或「報名中」狀態才能進行抽籤" }, 400);
  }

  const round = await getRoundNumber(c.env.DB, tid);

  if (t.type === "individual" || t.type === "three_decks") {
    // 僅抽取仍為「正常」狀態的報名（被剔除者不參與配對）
    const players = toRows(
      await c.env.DB.prepare(
        "SELECT r.user_id AS id, u.username FROM registrations r JOIN users u ON u.id = r.user_id WHERE r.tournament_id = ? AND r.status = 'active' ORDER BY r.registered_at"
      ).bind(tid).all()
    );
    if (players.length < 2) return c.json({ error: "至少需要 2 名玩家才能進行抽籤" }, 400);

    const prior = toRows(await c.env.DB.prepare("SELECT winner_id, player_1_id, player_2_id, round_number FROM matches WHERE tournament_id = ?").bind(tid).all());
    const sorted = players.sort((a, b) => winCount(prior, b.id as number) - winCount(prior, a.id as number));
    const paired = shuffle(sorted).reduce<{ a: any; b: any }[]>((acc, p, i, arr) => {
      if (i % 2 === 0) acc.push({ a: p, b: arr[i + 1] });
      return acc;
    }, []);

    const created = [];
    for (const pair of paired) {
      if (!pair.b) continue; // odd one out gets a bye
      const firstPlayer = Math.random() < 0.5 ? pair.a : pair.b;
      const b = await c.env.DB.prepare(
        "INSERT INTO matches (tournament_id, round_number, player_1_id, player_2_id, first_player_id, status) VALUES (?, ?, ?, ?, ?, 'pending') RETURNING id"
      ).bind(tid, round, pair.a.id, pair.b.id, firstPlayer.id).first();
      created.push({ id: b?.id, round_number: round, player_1_id: pair.a.id, player_2_id: pair.b.id, player_1: pair.a.username, player_2: pair.b.username, first_player: firstPlayer.username });
    }
    return c.json({ ok: true, round, matches: created, byes: players.length % 2 === 1 ? 1 : 0 });
  }

  if (t.type === "team") {
    // 僅抽取仍有「正常」成員的隊伍
    const teams = toRows(
      await c.env.DB.prepare(
        `SELECT DISTINCT t.id, t.team_name, t.captain_id FROM teams t
         JOIN registrations r ON r.team_id = t.id
         WHERE t.tournament_id = ? AND r.status = 'active'
         ORDER BY t.created_at`
      ).bind(tid).all()
    );
    if (teams.length < 2) return c.json({ error: "至少需要 2 支隊伍才能進行抽籤" }, 400);

    const prior = toRows(await c.env.DB.prepare("SELECT winner_team_id, team_1_id, team_2_id FROM matches WHERE tournament_id = ?").bind(tid).all());
    const teamWins = (m: Record<string, unknown>[], tid2: number) => m.filter((x) => x.winner_team_id === tid2).length;
    const sorted = teams.sort((a, b) => teamWins(prior, b.id as number) - teamWins(prior, a.id as number));
    const paired = shuffle(sorted).reduce<{ a: any; b: any }[]>((acc, p, i, arr) => {
      if (i % 2 === 0) acc.push({ a: p, b: arr[i + 1] });
      return acc;
    }, []);

    const created = [];
    for (const pair of paired) {
      if (!pair.b) continue;
      const firstTeam = Math.random() < 0.5 ? pair.a : pair.b;
      const b = await c.env.DB.prepare(
        "INSERT INTO matches (tournament_id, round_number, team_1_id, team_2_id, first_player_id, status) VALUES (?, ?, ?, ?, ?, 'pending') RETURNING id"
      ).bind(tid, round, pair.a.id, pair.b.id, firstTeam.captain_id).first();
      created.push({ id: b?.id, round_number: round, team_1_id: pair.a.id, team_2_id: pair.b.id, team_1: pair.a.team_name, team_2: pair.b.team_name, first_player_id: firstTeam.captain_id });
    }
    return c.json({ ok: true, round, matches: created, byes: teams.length % 2 === 1 ? 1 : 0 });
  }

  return c.json({ error: "不支援的類型" }, 400);
});

/* ------------------------------------------------------------------ */
/*  Visual bracket & schedule editor                                   */
/* ------------------------------------------------------------------ */

const BRACKET_TYPE_LABELS: Record<string, string> = {
  round_robin: "循環賽",
  single_elim: "單敗淘汰",
  double_elim: "雙敗淘汰",
};

const isBracketType = (v: unknown): v is "round_robin" | "single_elim" | "double_elim" =>
  v === "round_robin" || v === "single_elim" || v === "double_elim";

const safeJSON = (raw: unknown, fallback: unknown): any => {
  if (raw == null) return fallback;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
};

const nextPow2 = (n: number): number => {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
};

const log2Pow2 = (p: number): number => Math.round(Math.log2(p));

type BracketConfig = {
  bracket_type: string;
  seed: (number | null)[];
  schedule: { tables?: number[]; time_slots?: string[] };
};

const getBracketConfig = async (db: D1Database, tid: number): Promise<BracketConfig> => {
  const row = first(await db.prepare("SELECT * FROM tournament_config WHERE tournament_id = ?").bind(tid).all());
  const seedRaw = safeJSON(row?.seed_order, []);
  const schedule = safeJSON(row?.schedule_json, {});
  return {
    bracket_type: isBracketType(row?.bracket_type) ? (row.bracket_type as string) : "round_robin",
    seed: Array.isArray(seedRaw) ? seedRaw.map((x: any) => (x == null ? null : Number(x))) : [],
    schedule: typeof schedule === "object" && schedule !== null ? schedule : {},
  };
};

const upsertBracketConfig = async (
  db: D1Database,
  tid: number,
  patch: { bracket_type?: string; seed?: (number | null)[]; schedule?: any }
): Promise<BracketConfig> => {
  const existing = first(await db.prepare("SELECT bracket_type, seed_order, schedule_json FROM tournament_config WHERE tournament_id = ?").bind(tid).all());
  const bracket_type = patch.bracket_type ?? (isBracketType(existing?.bracket_type) ? (existing.bracket_type as string) : "round_robin");
  const seed = patch.seed !== undefined ? patch.seed : safeJSON(existing?.seed_order, []);
  const schedule = patch.schedule !== undefined ? patch.schedule : safeJSON(existing?.schedule_json, {});
  await db
    .prepare(
      `INSERT INTO tournament_config (tournament_id, bracket_type, seed_order, schedule_json, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(tournament_id) DO UPDATE SET
         bracket_type = excluded.bracket_type,
         seed_order = excluded.seed_order,
         schedule_json = excluded.schedule_json,
         updated_at = datetime('now')`
    )
    .bind(tid, bracket_type, JSON.stringify(seed), JSON.stringify(schedule))
    .run();
  return { bracket_type, seed, schedule };
};

/** 賽事中「可供配對」的參賽者（剔除／後備者不參與） */
const bracketParticipants = async (db: D1Database, t: { id: number; type: string }) => {
  if (t.type === "individual" || t.type === "three_decks") {
    const rows = toRows(
      await db.prepare(
        `SELECT r.user_id AS id, u.username AS label FROM registrations r
         JOIN users u ON u.id = r.user_id
         WHERE r.tournament_id = ? AND r.status = 'active' ORDER BY r.registered_at`
      ).bind(t.id).all()
    );
    return rows.map((r) => ({ id: Number(r.id), label: String(r.label ?? ""), kind: "player" as const }));
  }
  const rows = toRows(
    await db.prepare(
      `SELECT DISTINCT t.id, t.team_name AS label FROM teams t
       JOIN registrations r ON r.team_id = t.id
       WHERE t.tournament_id = ? AND r.status = 'active' ORDER BY t.created_at`
    ).bind(t.id).all()
  );
  return rows.map((r) => ({ id: Number(r.id), label: String(r.label ?? ""), kind: "team" as const }));
};

/** 依種子順序產生 P 個位置（null = 空位／輪空）；不足者依報名序補滿 */
const normalizeSeed = (rawSeed: unknown[], participants: { id: number }[], P: number): (number | null)[] => {
  const slots: (number | null)[] = new Array(P).fill(null);
  const ids = new Set(participants.map((p) => p.id));
  const used = new Set<number>();
  let idx = 0;
  for (const s of rawSeed) {
    if (idx >= P) break;
    const v = Number(s);
    if (Number.isFinite(v) && !used.has(v) && ids.has(v)) {
      slots[idx] = v;
      used.add(v);
      idx++;
    }
  }
  for (const p of participants) {
    if (used.has(p.id)) continue;
    while (idx < P && slots[idx] != null) idx++;
    if (idx >= P) break;
    slots[idx] = p.id;
    used.add(p.id);
    idx++;
  }
  return slots;
};

/* 賽程樹節點：a/b 為左／右輸入來源 */
type BracketValue =
  | { kind: "part"; id: number }
  | { kind: "win"; from: string }
  | { kind: "lose"; from: string }
  | { kind: "none" };

type BracketNode = {
  slot: string;
  group: "winners" | "losers" | "grand";
  round: number;
  index: number;
  a: BracketValue;
  b: BracketValue;
};

type SV = { p?: number; from?: string; lose?: string } | null;

const toVal = (v: SV): BracketValue => {
  if (v == null) return { kind: "none" };
  if (v.p != null) return { kind: "part", id: v.p };
  if (v.lose) return { kind: "lose", from: v.lose };
  return { kind: "win", from: v.from ?? "" };
};

/** 勝部（單敗淘汰）節點；輪空（單邊為空）自動晉級，不產生對戰；template 模式強制產生完整骨架（空的席位以「待定」呈現） */
const buildWinners = (slots: (number | null)[], L: number, prefix: "W" | "L", template = false): BracketNode[] => {
  const P = slots.length;
  const nodes: BracketNode[] = [];
  let prev: SV[] = slots.map((s) => (s != null ? { p: s as number } : null));
  for (let r = 1; r <= L; r++) {
    const mCount = P >> r;
    const next: SV[] = new Array(mCount).fill(null);
    for (let i = 0; i < mCount; i++) {
      const va = prev[2 * i];
      const vb = prev[2 * i + 1];
      const node: BracketNode = { slot: `${prefix}${r}/${i}`, group: prefix === "W" ? "winners" : "losers", round: r, index: i, a: toVal(va), b: toVal(vb) };
      if ((va != null && vb != null) || template) {
        nodes.push(node);
        next[i] = { from: node.slot };
      } else if (va != null || vb != null) {
        next[i] = va ?? vb;
      } else {
        next[i] = null;
      }
    }
    prev = next;
  }
  return nodes;
};

/** 敗部（雙敗淘汰）；不含總決賽（GF 由本函式附上）。template 模式強制補齊敗部對戰，作為抽籤前的骨架 */
const buildLosers = (slots: (number | null)[], P: number, L: number, template = false): BracketNode[] => {
  const nodes: BracketNode[] = [];
  if (P < 4) return nodes;
  const wb = buildWinners(slots, L, "W", template);
  const wSet = new Set(wb.map((x) => x.slot));

  let prev: SV[] = [];
  for (let i = 0; i < P >> 1; i++) {
    prev.push(wSet.has(`W1/${i}`) ? { lose: `W1/${i}` } : null);
  }

  const Rl = 2 * (L - 1);
  for (let q = 1; q <= Rl; q++) {
    const q2 = Math.floor((q + 1) / 2) + 1;
    const mCount = P >>> q2;
    const pairs: [SV, SV][] = [];
    if (q === 1) {
      for (let j = 0; j < mCount; j++) pairs.push([prev[2 * j], prev[2 * j + 1]]);
    } else if (q % 2 === 0) {
      const k = q / 2;
      for (let j = 0; j < mCount; j++) {
        pairs.push([prev[j], wSet.has(`W${k + 1}/${j}`) ? { lose: `W${k + 1}/${j}` } : null]);
      }
    } else {
      for (let j = 0; j < mCount; j++) pairs.push([prev[2 * j], prev[2 * j + 1]]);
    }
    const next: SV[] = [];
    for (let j = 0; j < pairs.length; j++) {
      const [a, b] = pairs[j];
      if ((a != null && b != null) || template) {
        const node: BracketNode = { slot: `L${q}/${j}`, group: "losers", round: q, index: j, a: toVal(a), b: toVal(b) };
        nodes.push(node);
        next.push({ from: node.slot });
      } else {
        next.push(a ?? b);
      }
    }
    prev = next;
  }

  if (Rl > 0 && L >= 1) {
    nodes.push({ slot: "GF", group: "grand", round: Rl + 1, index: 0, a: { kind: "win", from: `W${L}/0` }, b: { kind: "win", from: `L${Rl}/0` } });
  }
  return nodes;
};

/** 依賽制建立整棵賽程樹（P = 種子位數；template 模式在參賽者不足時仍產生完整骨架） */
const buildBracketNodes = (type: string, P: number, slots: (number | null)[], template = false): BracketNode[] => {
  const L = log2Pow2(P);
  if (type === "single_elim" || (type === "double_elim" && P < 4)) return buildWinners(slots, L, "W", template);
  if (type === "double_elim") return [...buildWinners(slots, L, "W", template), ...buildLosers(slots, P, L, template)];
  return [];
};

/** 循環賽：圓環法產生所有輪次的兩兩配對 */
const roundRobinRounds = (participants: { id: number }[]): { round: number; pairs: { a: number; b: number }[] }[] => {
  const ids = participants.map((p) => p.id);
  const arr = [...ids];
  if (arr.length % 2 === 1) arr.push(-1);
  const m = arr.length;
  const rounds: { round: number; pairs: { a: number; b: number }[] }[] = [];
  for (let r = 0; r < m - 1; r++) {
    const pairs: { a: number; b: number }[] = [];
    for (let i = 0; i < m / 2; i++) {
      const a = arr[i];
      const b = arr[m - 1 - i];
      if (a >= 0 && b >= 0 && a !== b) pairs.push({ a, b });
    }
    if (pairs.length) rounds.push({ round: r + 1, pairs });
    arr.splice(1, 0, arr.pop()!);
  }
  return rounds;
};

/** 讀取賽事的對戰（含名稱與排程欄位），供賽程圖像化使用 */
const loadMatches = async (db: D1Database, tid: number): Promise<Record<string, unknown>[]> =>
  toRows(
    await db.prepare(
      `SELECT m.*, t.title AS tournament_title, t.type AS tournament_type,
              p1.username AS player_1_username, p2.username AS player_2_username,
              fp.username AS first_player_username, w.username AS winner_username,
              tm1.team_name AS team_1_name, tm2.team_name AS team_2_name, wteam.team_name AS winner_team_name
       FROM matches m
       LEFT JOIN tournaments t ON t.id = m.tournament_id
       LEFT JOIN users p1 ON p1.id = m.player_1_id
       LEFT JOIN users p2 ON p2.id = m.player_2_id
       LEFT JOIN users fp ON fp.id = m.first_player_id
       LEFT JOIN users w ON w.id = m.winner_id
       LEFT JOIN teams tm1 ON tm1.id = m.team_1_id
       LEFT JOIN teams tm2 ON tm2.id = m.team_2_id
       LEFT JOIN teams wteam ON wteam.id = m.winner_team_id
       WHERE m.tournament_id = ?
       ORDER BY m.round_number, m.id`
    ).bind(tid).all()
  );

/** 依已記錄的勝負，將勝部／敗部／總決賽的玩家席位重新同步到對應對戰 */
const syncBracketPlayers = async (c: any, tid: number): Promise<void> => {
  const db: D1Database = c.env.DB;
  const t = first(await db.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return;
  const config = await getBracketConfig(db, tid);
  if (config.bracket_type === "round_robin") return;
  const participants = await bracketParticipants(db, { id: t.id as number, type: t.type as string });
  if (participants.length < 2) return;
  const P = Math.max(2, nextPow2(participants.length), config.seed.length);
  const slots = normalizeSeed(config.seed, participants, P);
  const nodes = buildBracketNodes(config.bracket_type, P, slots, false);
  if (!nodes.length) return;

  const isTeam = t.type === "team";
  const idKey = (row: Record<string, unknown>) => String(row.bracket_slot ?? "");
  const matchesBySlot = new Map<string, Record<string, unknown>>();
  for (const row of toRows(await db.prepare("SELECT * FROM matches WHERE tournament_id = ? AND bracket_slot IS NOT NULL").bind(tid).all())) {
    matchesBySlot.set(idKey(row), row);
  }

  const winnerOf = (slot: string): number | null => {
    const row = matchesBySlot.get(slot);
    if (!row) return null;
    const w = row[isTeam ? "winner_team_id" : "winner_id"];
    return w != null ? Number(w) : null;
  };
  const loserOf = (slot: string): number | null => {
    const row = matchesBySlot.get(slot);
    if (!row) return null;
    const a = Number(row[isTeam ? "team_1_id" : "player_1_id"] ?? 0);
    const b = Number(row[isTeam ? "team_2_id" : "player_2_id"] ?? 0);
    const w = Number(row[isTeam ? "winner_team_id" : "winner_id"] ?? 0);
    if (!a || !b) return null;
    return w === a ? b : a;
  };
  const resolve = (v: BracketValue): number | null => {
    if (v.kind === "part") return v.id;
    if (v.kind === "win") return winnerOf(v.from);
    if (v.kind === "lose") return loserOf(v.from);
    return null;
  };

  const fields = isTeam ? ["team_1_id", "team_2_id"] : ["player_1_id", "player_2_id"];
  const statements = [];
  for (const node of nodes) {
    const row = matchesBySlot.get(node.slot);
    if (!row) continue;
    const p1 = resolve(node.a);
    const p2 = resolve(node.b);
    const cur1 = Number(row[fields[0]] ?? 0);
    const cur2 = Number(row[fields[1]] ?? 0);
    if (cur1 !== (p1 ?? 0) || cur2 !== (p2 ?? 0)) {
      statements.push(
        db.prepare(`UPDATE matches SET ${fields[0]} = ?, ${fields[1]} = ?, updated_at = datetime('now') WHERE id = ?`).bind(p1, p2, row.id)
      );
    }
  }
  if (statements.length) await db.batch(statements);
};

/** 依種子順序排序參賽者（未列於種子者依報名序排在後） */
const orderParticipantsBySeed = (participants: { id: number }[], seed: (number | null)[]): { id: number }[] => {
  const byId = new Map(participants.map((p) => [p.id, p]));
  const ordered: { id: number }[] = [];
  const used = new Set<number>();
  for (const s of seed) {
    if (s != null && byId.has(s) && !used.has(s)) {
      ordered.push(byId.get(s)!);
      used.add(s);
    }
  }
  for (const p of participants) {
    if (!used.has(p.id)) ordered.push(p);
  }
  return ordered;
};

/** 依賽制建立／重建整份賽程（先清空既有對戰再產生）。
 *  支援：0／1 位參賽者時以 template 模式預先建立完整骨架；size 指定種子位數；
 *  random 為 true 時隨機抽籤決定種子與席位。 */
const applyBracketSchedule = async (
  c: any,
  tid: number,
  params: { bracket_type: string; seed: (number | null)[]; size?: number; random?: boolean }
): Promise<{ bracket_type: string; created: number; rounds: number; P?: number; template?: boolean; roundRobin?: { round: number; pairs: number }[] }> => {
  const db: D1Database = c.env.DB;
  const tRow = first(await db.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!tRow) throw new Error("找不到該預辦賽事");
  const t = { id: tRow.id as number, type: tRow.type as string };
  const participants = await bracketParticipants(db, t);

  const isTeam = t.type === "team";
  const fields = isTeam ? ["team_1_id", "team_2_id"] : ["player_1_id", "player_2_id"];
  const config = await getBracketConfig(db, tid);

  await db.prepare("DELETE FROM matches WHERE tournament_id = ?").bind(tid).run();

  if (params.bracket_type === "round_robin") {
    const ordered = orderParticipantsBySeed(participants, params.random ? shuffle(participants.map((p) => p.id)) : params.seed);
    const rounds = roundRobinRounds(ordered);
    await upsertBracketConfig(db, tid, { bracket_type: params.bracket_type, seed: ordered.map((p) => p.id) });
    let created = 0;
    for (const r of rounds) {
      for (const pair of r.pairs) {
        await db
          .prepare(`INSERT INTO matches (tournament_id, round_number, ${fields[0]}, ${fields[1]}, status) VALUES (?, ?, ?, ?, 'pending')`)
          .bind(tid, r.round, pair.a, pair.b)
          .run();
        created++;
      }
    }
    return { bracket_type: params.bracket_type, created, rounds: rounds.length, roundRobin: rounds.map((r) => ({ round: r.round, pairs: r.pairs.length })) };
  }

  let P: number;
  if (params.size != null) {
    P = nextPow2(params.size);
  } else if (config.seed.length >= 2) {
    P = config.seed.length;
  } else {
    P = nextPow2(Math.max(participants.length, Number(tRow.max_participants ?? 0), 2));
  }
  if (participants.length < 2 && params.size == null && config.seed.length < 2 && !(Number(tRow.max_participants ?? 0) >= 2)) P = Math.max(P, 8);
  const L = log2Pow2(P);
  const slots = normalizeSeed(params.random ? shuffle(participants.map((p) => p.id)) : params.seed, participants, P);
  const template = participants.length < 2;
  await upsertBracketConfig(db, tid, { bracket_type: params.bracket_type, seed: slots });

  const nodes = buildBracketNodes(params.bracket_type, P, slots, template);
  let created = 0;
  for (const node of nodes) {
    const p1 = node.a.kind === "part" ? node.a.id : null;
    const p2 = node.b.kind === "part" ? node.b.id : null;
    const roundNumber = node.group === "winners" ? node.round : node.group === "losers" ? L + node.round : L + (2 * (L - 1)) + 1;
    await db
      .prepare(`INSERT INTO matches (tournament_id, round_number, ${fields[0]}, ${fields[1]}, bracket_slot, status) VALUES (?, ?, ?, ?, ?, 'pending')`)
      .bind(tid, roundNumber, p1, p2, node.slot)
      .run();
    created++;
  }
  return { bracket_type: params.bracket_type, created, rounds: Math.max(L, 1), P, template };
};

app.get("/api/tournaments/:id/bracket", async (c) => {
  const tid = Number(c.req.param("id"));
  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);
  const config = await getBracketConfig(c.env.DB, tid);
  const participants = await bracketParticipants(c.env.DB, { id: tid, type: t.type as string });
  const P =
    config.bracket_type === "round_robin"
      ? Math.max(2, participants.length)
      : Math.max(2, nextPow2(Math.max(participants.length, Number((t as any).max_participants ?? 0))), config.seed.length);
  const slots = config.bracket_type === "round_robin" ? config.seed : normalizeSeed(config.seed, participants, P);
  const matches = await loadMatches(c.env.DB, tid);
  return c.json({
    bracket_type: config.bracket_type,
    bracket_types: Object.keys(BRACKET_TYPE_LABELS).map((v) => ({ value: v, label: BRACKET_TYPE_LABELS[v] })),
    P,
    seed: slots,
    participants,
    matches,
    schedule: config.schedule,
  });
});

app.put("/api/tournaments/:id/bracket", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const exists = first(await c.env.DB.prepare("SELECT id FROM tournaments WHERE id = ?").bind(tid).all());
  if (!exists) return c.json({ error: "找不到該預辦賽事" }, 404);
  const parsed = bracketConfigSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const config = await upsertBracketConfig(c.env.DB, tid, { bracket_type: parsed.data.bracket_type, seed: parsed.data.seed });
  return c.json({ bracket_type: config.bracket_type, seed: config.seed });
});

app.post("/api/tournaments/:id/bracket/build", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);
  if (t.status !== "in_progress" && t.status !== "registration") {
    return c.json({ error: "僅有「進行中」或「報名中」的賽事可建立賽程" }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as any;
  const parsed = bracketConfigSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const config = await getBracketConfig(c.env.DB, tid);
  try {
    const res = await applyBracketSchedule(c, tid, {
      bracket_type: parsed.data.bracket_type ?? config.bracket_type,
      seed: parsed.data.seed ?? config.seed,
      size: typeof body.size === "number" ? body.size : undefined,
    });
    return c.json({ ok: true, ...res });
  } catch (e: any) {
    return c.json({ error: e.message || "建立賽程失敗" }, 400);
  }
});

/** 抽籤／填入參賽者：依隨機種子（或既有種子順序）將已報名者填入預先建立的骨架席位，並重建對戰 */
app.post("/api/tournaments/:id/bracket/seed", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const t = first(await c.env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(tid).all());
  if (!t) return c.json({ error: "找不到該預辦賽事" }, 404);
  if (t.status !== "in_progress" && t.status !== "registration") {
    return c.json({ error: "僅有「進行中」或「報名中」的賽事可進行抽籤" }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as any;
  const config = await getBracketConfig(c.env.DB, tid);
  try {
    const res = await applyBracketSchedule(c, tid, {
      bracket_type: config.bracket_type,
      seed: config.seed,
      size: typeof body.size === "number" ? body.size : undefined,
      random: body.random !== false,
    });
    return c.json({ ok: true, ...res });
  } catch (e: any) {
    return c.json({ error: e.message || "抽籤失敗" }, 400);
  }
});

app.put("/api/tournaments/:id/schedule", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const exists = first(await c.env.DB.prepare("SELECT id FROM tournaments WHERE id = ?").bind(tid).all());
  if (!exists) return c.json({ error: "找不到該預辦賽事" }, 404);
  const parsed = scheduleCanvasSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const config = await getBracketConfig(c.env.DB, tid);
  const schedule = { ...config.schedule, tables: parsed.data.tables, time_slots: parsed.data.time_slots };
  await upsertBracketConfig(c.env.DB, tid, { schedule });
  return c.json({ schedule });
});

app.put("/api/tournaments/:id/matches/schedule", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const exists = first(await c.env.DB.prepare("SELECT id FROM tournaments WHERE id = ?").bind(tid).all());
  if (!exists) return c.json({ error: "找不到該預辦賽事" }, 404);
  const parsed = matchScheduleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const rows = toRows(await c.env.DB.prepare("SELECT id FROM matches WHERE tournament_id = ?").bind(tid).all());
  const ids = new Set(rows.map((r) => Number(r.id)));
  const statements = [];
  for (const u of parsed.data.updates) {
    if (!ids.has(u.id)) continue;
    statements.push(
      c.env.DB.prepare("UPDATE matches SET round_number = ?, table_number = ?, time_slot = ?, updated_at = datetime('now') WHERE id = ?").bind(
        u.round_number,
        u.table_number ?? null,
        u.time_slot ?? null,
        u.id
      )
    );
  }
  if (statements.length) await c.env.DB.batch(statements);
  return c.json({ ok: true, updated: statements.length });
});

/* ------------------------------------------------------------------ */
/*  Matches — CRUD / record                                            */
/* ------------------------------------------------------------------ */

app.get("/api/tournaments/:id/matches", async (c) => {
  const tid = Number(c.req.param("id"));
  const rows = toRows(
    await c.env.DB.prepare(
      `SELECT m.*, t.title AS tournament_title, t.type AS tournament_type,
              p1.username AS player_1_username, p2.username AS player_2_username,
              fp.username AS first_player_username, w.username AS winner_username,
              tm1.team_name AS team_1_name, tm2.team_name AS team_2_name, wteam.team_name AS winner_team_name
       FROM matches m
       LEFT JOIN tournaments t ON t.id = m.tournament_id
       LEFT JOIN users p1 ON p1.id = m.player_1_id
       LEFT JOIN users p2 ON p2.id = m.player_2_id
       LEFT JOIN users fp ON fp.id = m.first_player_id
       LEFT JOIN users w ON w.id = m.winner_id
       LEFT JOIN teams tm1 ON tm1.id = m.team_1_id
       LEFT JOIN teams tm2 ON tm2.id = m.team_2_id
       LEFT JOIN teams wteam ON wteam.id = m.winner_team_id
       WHERE m.tournament_id = ?
       ORDER BY m.round_number, m.id`
    ).bind(tid).all()
  );
  return c.json({ matches: rows });
});

app.post("/api/tournaments/:id/matches", auth, adminOnly, async (c) => {
  const tid = Number(c.req.param("id"));
  const parsed = matchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const round = d.round_number ?? (await getRoundNumber(c.env.DB, tid));
  const b = await c.env.DB.prepare(
    `INSERT INTO matches (tournament_id, round_number, player_1_id, player_2_id, team_1_id, team_2_id, first_player_id, winner_id, winner_team_id, status, table_number, time_slot, bracket_slot)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?) RETURNING id`
  ).bind(tid, round, d.player_1_id ?? null, d.player_2_id ?? null, d.team_1_id ?? null, d.team_2_id ?? null, d.first_player_id ?? null, d.winner_id ?? null, d.winner_team_id ?? null, d.table_number ?? null, d.time_slot ?? null, null).first();
  return c.json({ match: { id: b?.id, ...d, round_number: round } }, 201);
});

const handleMatchUpdate = async (c: Context<{ Bindings: Bindings }>) => {
  const id = Number(c.req.param("id"));
  const existing = first(await c.env.DB.prepare("SELECT * FROM matches WHERE id = ?").bind(id).all());
  if (!existing) return c.json({ error: "找不到該場比賽" }, 404);

  const parsed = matchSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "驗證失敗", details: parsed.error.flatten() }, 400);
  const d = parsed.data;

  // 先手與勝方為獨立欄位：欄位省略（undefined）表示保留原值、
  // 明確傳入 null 表示清除（例如尚未決定勝方 / 先手尚未確定）。
  const pick = (v: unknown, fb: unknown) => (v === undefined ? fb : v);

  await c.env.DB.prepare(
    `UPDATE matches SET
       player_1_id = ?, player_2_id = ?, team_1_id = ?, team_2_id = ?,
       first_player_id = ?, winner_id = ?, winner_team_id = ?, status = ?, round_number = ?,
       table_number = ?, time_slot = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).bind(
    pick(d.player_1_id, existing.player_1_id), pick(d.player_2_id, existing.player_2_id),
    pick(d.team_1_id, existing.team_1_id), pick(d.team_2_id, existing.team_2_id),
    pick(d.first_player_id, existing.first_player_id), pick(d.winner_id, existing.winner_id),
    pick(d.winner_team_id, existing.winner_team_id), d.status ?? existing.status, pick(d.round_number, existing.round_number),
    pick(d.table_number, existing.table_number), pick(d.time_slot, existing.time_slot),
    id
  ).run();

  if (existing.bracket_slot != null) await syncBracketPlayers(c, existing.tournament_id as number);

  const row = first(await c.env.DB.prepare("SELECT * FROM matches WHERE id = ?").bind(id).all());
  return c.json({ match: row });
};

app.patch("/api/matches/:id", auth, adminOnly, handleMatchUpdate);
/** 記錄結果別名（PUT 與 PATCH 邏輯相同） */
app.put("/api/matches/:id", auth, adminOnly, handleMatchUpdate);

app.delete("/api/matches/:id", auth, adminOnly, async (c) => {
  const id = Number(c.req.param("id"));
  await c.env.DB.prepare("DELETE FROM matches WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/*  Leaderboard / Hall of Fame                                         */
/* ------------------------------------------------------------------ */

app.get("/api/leaderboard", async (c) => {
  const rows = toRows(
    await c.env.DB.prepare(
      `SELECT u.id, u.username,
              (SELECT COUNT(*) FROM matches m WHERE m.winner_id = u.id) AS wins,
              (SELECT COUNT(*) FROM matches m WHERE m.player_1_id = u.id OR m.player_2_id = u.id) AS played
       FROM users u
       ORDER BY wins DESC, played ASC LIMIT 50`
    ).all()
  );
  return c.json({ leaderboard: rows });
});

app.get("/api/hall-of-fame", async (c) => {
  const tournaments = toRows(
    await c.env.DB.prepare("SELECT * FROM tournaments WHERE status = 'completed' ORDER BY updated_at DESC LIMIT 25").all()
  );

  const results = await Promise.all(
    tournaments.map(async (t) => {
if (t.type === "individual" || t.type === "three_decks") {
        const stats = toRows(
          await c.env.DB.prepare(
            `SELECT m.winner_id AS user_id, u.username,
                    (SELECT d.deck_name FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.user_id = m.winner_id AND r.tournament_id = m.tournament_id ORDER BY d.id DESC LIMIT 1) AS deck_name,
                    (SELECT d.deck_image_url FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.user_id = m.winner_id AND r.tournament_id = m.tournament_id ORDER BY d.id DESC LIMIT 1) AS deck_image_url,
                    COUNT(*) AS wins
             FROM matches m LEFT JOIN users u ON u.id = m.winner_id
             WHERE m.tournament_id = ? AND m.winner_id IS NOT NULL
             GROUP BY m.winner_id ORDER BY wins DESC LIMIT 3`
          ).bind(t.id).all()
        );
        return { tournament: t, standings: stats };
      }
      const stats = toRows(
        await c.env.DB.prepare(
          `SELECT m.winner_team_id AS team_id, tm.team_name,
                  (SELECT d.deck_name FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.team_id = m.winner_team_id AND r.tournament_id = m.tournament_id ORDER BY d.id DESC LIMIT 1) AS deck_name,
                  (SELECT d.deck_image_url FROM decks d JOIN registrations r ON r.id = d.registration_id WHERE r.team_id = m.winner_team_id AND r.tournament_id = m.tournament_id ORDER BY d.id DESC LIMIT 1) AS deck_image_url,
                  COUNT(*) AS wins
           FROM matches m LEFT JOIN teams tm ON tm.id = m.winner_team_id
           WHERE m.tournament_id = ? AND m.winner_team_id IS NOT NULL
           GROUP BY m.winner_team_id ORDER BY wins DESC LIMIT 3`
        ).bind(t.id).all()
      );
      return { tournament: t, standings: stats };
    })
  );

  return c.json({ results });
});

/* ------------------------------------------------------------------ */
/*  Serve static site                                                  */
/* ------------------------------------------------------------------ */

app.get("/", (c) => c.redirect("/index.html"));

app.get("/favicon.ico", (c) => new Response(null, { status: 204 }));

app.notFound(async (c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "找不到資源" }, 404);
  if (c.env.ASSETS) {
    let res = await c.env.ASSETS.fetch(c.req.raw);
    if (res.status === 404) {
      res = await c.env.ASSETS.fetch(new Request(new URL("/index.html", c.req.url)));
    }
    return res;
  }
  return new Response("找不到資源", { status: 404 });
});

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: `伺服器錯誤：${err.message || "未知錯誤"}` }, 500);
});

export default app;