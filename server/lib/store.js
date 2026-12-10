import fs from "node:fs";
import path from "node:path";

const KV_URL = (
  process.env.KV_REST_API_URL ||
  process.env.UPSTASH_REDIS_REST_URL ||
  ""
).trim();
const KV_TOKEN = (
  process.env.KV_REST_API_TOKEN ||
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  ""
).trim();

const USE_KV = Boolean(KV_URL && KV_TOKEN);

const KEYS = {
  orders: "dx_world:orders",
  ordersHash: "dx_world:orders_h",
  waitlist: "dx_world:waitlist",
  waitlistHash: "dx_world:waitlist_h",
  reactions: "dx_world:reactions",
  reactionsHash: "dx_world:reactions_h",
  profiles: "dx_world:profiles",
  profilesHash: "dx_world:profiles_h",
  adminOverrides: "dx_world:admin_overrides",
  revokedSessions: "dx_world:revoked_sids",
  userNotificationsHash: "dx_world:user_notifs_h",
};

const localRateBuckets = new Map();
const localRevokedSids = new Map();

export function getClientIp(req) {
  if (process.env.VERCEL) {
    const vercelIp = req.headers?.["x-vercel-forwarded-for"];
    if (typeof vercelIp === "string" && vercelIp.trim()) {
      return vercelIp.split(",")[0].trim().slice(0, 64);
    }
    const realIp = req.headers?.["x-real-ip"];
    if (typeof realIp === "string" && realIp.trim()) {
      return realIp.trim().slice(0, 64);
    }
    const xff = req.headers?.["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      return xff.split(",")[0].trim().slice(0, 64);
    }
  }
  return String(req.socket?.remoteAddress || "unknown").slice(0, 64);
}

export async function checkRateLimit(bucketKey, limit = 20, windowSec = 60) {
  const cleanKey = `dx_world:rl:${String(bucketKey || "default").slice(0, 140)}`;
  if (USE_KV) {
    try {
      const count = Number(await kvCommand(["INCR", cleanKey])) || 1;
      if (count === 1) {
        await kvCommand(["EXPIRE", cleanKey, windowSec]);
      }
      return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
    } catch {
      // Fall back to per-instance in-memory bucket if KV is temporarily unreachable
    }
  }

  const now = Date.now();
  const windowMs = windowSec * 1000;
  let entry = localRateBuckets.get(cleanKey);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
  }
  entry.count += 1;
  localRateBuckets.set(cleanKey, entry);
  if (localRateBuckets.size > 500) {
    for (const [k, v] of localRateBuckets.entries()) {
      if (now > v.resetAt) localRateBuckets.delete(k);
    }
  }
  return { allowed: entry.count <= limit, remaining: Math.max(0, limit - entry.count) };
}

export async function isKeyLocked(lockKey) {
  const cleanKey = `dx_world:lock:${String(lockKey || "default").slice(0, 140)}`;
  if (USE_KV) {
    try {
      const val = await kvCommand(["GET", cleanKey]);
      return Boolean(val);
    } catch {
      // Fallback to local map
    }
  }
  const exp = localRateBuckets.get(cleanKey)?.resetAt || 0;
  if (exp > Date.now()) return true;
  localRateBuckets.delete(cleanKey);
  return false;
}

export async function setKeyLock(lockKey, durationSec = 900) {
  const cleanKey = `dx_world:lock:${String(lockKey || "default").slice(0, 140)}`;
  if (USE_KV) {
    try {
      await kvCommand(["SET", cleanKey, "1", "EX", durationSec]);
    } catch {}
  }
  localRateBuckets.set(cleanKey, { count: 1, resetAt: Date.now() + durationSec * 1000 });
}

export async function revokeSessionId(sidHash, ttlSec = 7 * 24 * 3600) {
  const clean = String(sidHash || "").trim();
  if (!clean) return;
  if (USE_KV) {
    try {
      await kvCommand(["SET", `${KEYS.revokedSessions}:${clean}`, "1", "EX", ttlSec]);
      return;
    } catch {}
  }
  localRevokedSids.set(clean, Date.now() + ttlSec * 1000);
  if (localRevokedSids.size > 1000) {
    const now = Date.now();
    for (const [k, exp] of localRevokedSids.entries()) {
      if (now > exp) localRevokedSids.delete(k);
    }
  }
}

export async function isSessionIdRevoked(sidHash) {
  const clean = String(sidHash || "").trim();
  if (!clean) return false;
  if (USE_KV) {
    try {
      const val = await kvCommand(["GET", `${KEYS.revokedSessions}:${clean}`]);
      if (val) return true;
    } catch {}
  }
  const exp = localRevokedSids.get(clean) || 0;
  if (exp > Date.now()) return true;
  localRevokedSids.delete(clean);
  return false;
}

function getLocalStorePath() {
  if (process.env.VERCEL) {
    return "/tmp/dx-world-store.json";
  }
  return path.join(process.cwd(), "data", "store.json");
}

function emptyStore() {
  return {
    orders: [],
    waitlist: [],
    reactions: {},
    profiles: {},
    adminOverrides: {},
    userNotifications: {},
  };
}

let writeQueue = Promise.resolve();

function readLocalStore() {
  const filePath = getLocalStorePath();
  try {
    if (!fs.existsSync(filePath)) {
      return emptyStore();
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : [],
      reactions:
        parsed.reactions && typeof parsed.reactions === "object"
          ? parsed.reactions
          : {},
      profiles:
        parsed.profiles && typeof parsed.profiles === "object"
          ? parsed.profiles
          : {},
      adminOverrides:
        parsed.adminOverrides && typeof parsed.adminOverrides === "object"
          ? parsed.adminOverrides
          : {},
      userNotifications:
        parsed.userNotifications && typeof parsed.userNotifications === "object"
          ? parsed.userNotifications
          : {},
    };
  } catch {
    return emptyStore();
  }
}

function writeLocalStore(data) {
  const filePath = getLocalStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function withLocalLock(fn) {
  const task = writeQueue.then(async () => {
    const store = readLocalStore();
    const result = await fn(store);
    writeLocalStore(store);
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

async function kvCommand(args) {
  const res = await fetch(KV_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error(`KV error ${res.status}`);
  }
  const json = await res.json();
  return json?.result;
}

async function kvGetJson(key, fallback) {
  const raw = await kvCommand(["GET", key]);
  if (!raw) return fallback;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

async function kvSetJson(key, val) {
  await kvCommand(["SET", key, JSON.stringify(val)]);
}

async function kvHGetJson(hashKey, field, fallback = null) {
  const raw = await kvCommand(["HGET", hashKey, field]);
  if (!raw) return fallback;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

async function kvHSetJson(hashKey, field, val) {
  await kvCommand(["HSET", hashKey, field, JSON.stringify(val)]);
}

async function kvHGetAllPairs(hashKey) {
  const arr = await kvCommand(["HGETALL", hashKey]);
  if (!Array.isArray(arr)) return [];
  const pairs = [];
  for (let i = 0; i < arr.length - 1; i += 2) {
    pairs.push([String(arr[i]), arr[i + 1]]);
  }
  return pairs;
}

export function getStorageMode() {
  if (USE_KV) return "kv";
  return process.env.VERCEL ? "tmp-json" : "local-json";
}

export async function listOrders() {
  if (USE_KV) {
    const [hashVals, legacy] = await Promise.all([
      kvCommand(["HVALS", KEYS.ordersHash]).catch(() => []),
      kvGetJson(KEYS.orders, []).catch(() => []),
    ]);
    const byId = new Map();
    if (Array.isArray(legacy)) {
      for (const o of legacy) {
        if (o?.orderId) byId.set(String(o.orderId).toUpperCase(), o);
      }
    }
    if (Array.isArray(hashVals)) {
      for (const raw of hashVals) {
        try {
          const o = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (o?.orderId) byId.set(String(o.orderId).toUpperCase(), o);
        } catch {}
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  return readLocalStore().orders;
}

export async function getOrderById(orderId) {
  const id = String(orderId || "").trim().toUpperCase();
  if (!id) return null;
  if (USE_KV) {
    const direct = await kvHGetJson(KEYS.ordersHash, id, null).catch(() => null);
    if (direct) return direct;
  }
  const orders = await listOrders();
  return orders.find((o) => String(o.orderId).toUpperCase() === id) || null;
}

export async function saveOrder(order) {
  const id = String(order?.orderId || "").trim().toUpperCase();
  if (USE_KV && id) {
    await kvHSetJson(KEYS.ordersHash, id, order);
    return order;
  }
  return withLocalLock((store) => {
    const filtered = store.orders.filter(
      (o) => String(o.orderId).toUpperCase() !== id
    );
    store.orders = [order, ...filtered];
    return order;
  });
}

export async function updateOrder(orderId, updater) {
  const id = String(orderId || "").trim().toUpperCase();
  if (!id) return null;

  if (USE_KV) {
    const current = await getOrderById(id);
    if (!current) return null;
    const updated = updater({ ...current });
    await kvHSetJson(KEYS.ordersHash, id, updated);
    return updated;
  }

  return withLocalLock((store) => {
    const idx = store.orders.findIndex((o) => String(o.orderId).toUpperCase() === id);
    if (idx === -1) return null;
    const updated = updater({ ...store.orders[idx] });
    store.orders[idx] = updated;
    return updated;
  });
}

export async function listWaitlist() {
  if (USE_KV) {
    const [hashVals, legacy] = await Promise.all([
      kvCommand(["HVALS", KEYS.waitlistHash]).catch(() => []),
      kvGetJson(KEYS.waitlist, []).catch(() => []),
    ]);
    const byKey = new Map();
    if (Array.isArray(legacy)) {
      for (const entry of legacy) {
        if (entry?.email) byKey.set(`${entry.topic || "general"}:${entry.email}`, entry);
      }
    }
    if (Array.isArray(hashVals)) {
      for (const raw of hashVals) {
        try {
          const entry = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (entry?.email) byKey.set(`${entry.topic || "general"}:${entry.email}`, entry);
        } catch {}
      }
    }
    return Array.from(byKey.values()).sort(
      (a, b) => new Date(b.subscribedAt).getTime() - new Date(a.subscribedAt).getTime()
    );
  }
  return readLocalStore().waitlist;
}

export async function addWaitlistEntry(entry) {
  if (USE_KV) {
    await kvHSetJson(KEYS.waitlistHash, `${entry.topic || "general"}:${entry.email}`, entry);
    return entry;
  }

  return withLocalLock((store) => {
    const filtered = store.waitlist.filter(
      (item) => !(item.email === entry.email && item.topic === entry.topic)
    );
    store.waitlist = [entry, ...filtered].slice(0, 1000);
    return entry;
  });
}

export async function getReactions() {
  if (USE_KV) {
    const [pairs, legacy] = await Promise.all([
      kvHGetAllPairs(KEYS.reactionsHash).catch(() => []),
      kvGetJson(KEYS.reactions, {}).catch(() => ({})),
    ]);
    const out = legacy && typeof legacy === "object" ? JSON.parse(JSON.stringify(legacy)) : {};
    for (const [field, val] of pairs) {
      const sep = field.lastIndexOf("::");
      if (sep <= 0) continue;
      const cid = field.slice(0, sep);
      const emoji = field.slice(sep + 2);
      if (!out[cid] || typeof out[cid] !== "object") out[cid] = {};
      out[cid][emoji] = Math.max(Number(out[cid][emoji]) || 0, Number(val) || 0);
    }
    return out;
  }
  return readLocalStore().reactions;
}

export async function incrementReaction(contentId, emoji) {
  const id = String(contentId || "").trim();
  const key = String(emoji || "").trim();
  if (!id || !key) return {};

  if (USE_KV) {
    const field = `${id}::${key}`;
    let nextVal = Number(await kvCommand(["HINCRBY", KEYS.reactionsHash, field, 1])) || 1;
    const all = await getReactions();
    const cur = all[id] || {};
    if ((Number(cur[key]) || 0) > nextVal) {
      nextVal = Number(cur[key]) + 1;
      await kvCommand(["HSET", KEYS.reactionsHash, field, String(nextVal)]);
      cur[key] = nextVal;
    }
    return cur;
  }

  return withLocalLock((store) => {
    if (!store.reactions[id] || typeof store.reactions[id] !== "object") {
      store.reactions[id] = {};
    }
    store.reactions[id][key] = (Number(store.reactions[id][key]) || 0) + 1;
    return { ...store.reactions[id] };
  });
}

export async function getUserProfile(email) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return null;
  if (USE_KV) {
    const direct = await kvHGetJson(KEYS.profilesHash, key, null).catch(() => null);
    if (direct) return direct;
    const all = await kvGetJson(KEYS.profiles, {}).catch(() => ({}));
    return all && typeof all === "object" ? all[key] || null : null;
  }
  const all = readLocalStore().profiles;
  return all[key] || null;
}

export async function listUserProfiles() {
  if (USE_KV) {
    const [pairs, legacy] = await Promise.all([
      kvHGetAllPairs(KEYS.profilesHash).catch(() => []),
      kvGetJson(KEYS.profiles, {}).catch(() => ({})),
    ]);
    const byEmail = new Map();
    if (legacy && typeof legacy === "object") {
      for (const [email, prof] of Object.entries(legacy)) {
        if (email && prof && typeof prof === "object") {
          byEmail.set(email.toLowerCase(), { email: email.toLowerCase(), ...prof });
        }
      }
    }
    for (const [field, raw] of pairs) {
      try {
        const prof = typeof raw === "string" ? JSON.parse(raw) : raw;
        const email = String(field || "").trim().toLowerCase();
        if (email && prof && typeof prof === "object") {
          byEmail.set(email, { email, ...prof });
        }
      } catch {}
    }
    return Array.from(byEmail.values());
  }
  const all = readLocalStore().profiles || {};
  return Object.entries(all).map(([email, prof]) => ({
    email: email.toLowerCase(),
    ...(prof || {}),
  }));
}

export const DEFAULT_ADMIN_EMAIL = "168studiodx@gmail.com";

export async function saveUserProfile(email, profile) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return null;
  const existing = await getUserProfile(key).catch(() => null);
  const isDefaultAdmin = key === DEFAULT_ADMIN_EMAIL;
  const role = isDefaultAdmin
    ? "admin"
    : profile?.role === "admin"
    ? "admin"
    : profile?.role === "user"
    ? "user"
    : existing?.role === "admin"
    ? "admin"
    : "user";
  const status = isDefaultAdmin
    ? "active"
    : profile?.status === "blocked"
    ? "blocked"
    : profile?.status === "active"
    ? "active"
    : existing?.status || "active";
  const entry = {
    displayName: String(profile?.displayName ?? existing?.displayName ?? "").trim(),
    phone: String(profile?.phone ?? existing?.phone ?? "").trim(),
    province: String(profile?.province ?? existing?.province ?? "").trim(),
    address: String(profile?.address ?? existing?.address ?? "").trim(),
    role,
    status,
    adminNote:
      typeof profile?.adminNote === "string"
        ? profile.adminNote.trim().slice(0, 400)
        : existing?.adminNote || "",
    updatedAt: new Date().toISOString(),
  };

  if (USE_KV) {
    await kvHSetJson(KEYS.profilesHash, key, entry);
    return entry;
  }

  return withLocalLock((store) => {
    if (!store.profiles || typeof store.profiles !== "object") {
      store.profiles = {};
    }
    store.profiles[key] = entry;
    return { ...entry };
  });
}

export async function removeWaitlistEntry(email, topic = "general") {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanTopic = String(topic || "general").trim();
  if (!cleanEmail) return false;

  if (USE_KV) {
    await kvCommand(["HDEL", KEYS.waitlistHash, `${cleanTopic}:${cleanEmail}`]).catch(() => 0);
    const legacy = await kvGetJson(KEYS.waitlist, []).catch(() => []);
    if (Array.isArray(legacy) && legacy.length > 0) {
      const next = legacy.filter(
        (item) => !(String(item.email || "").toLowerCase() === cleanEmail && (item.topic || "general") === cleanTopic)
      );
      if (next.length !== legacy.length) {
        await kvSetJson(KEYS.waitlist, next).catch(() => {});
      }
    }
    return true;
  }

  return withLocalLock((store) => {
    const before = store.waitlist.length;
    store.waitlist = store.waitlist.filter(
      (item) => !(String(item.email || "").toLowerCase() === cleanEmail && (item.topic || "general") === cleanTopic)
    );
    return store.waitlist.length !== before;
  });
}

function normalizeOverrides(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  return {
    products: obj.products && typeof obj.products === "object" ? obj.products : {},
    promoCodes: obj.promoCodes && typeof obj.promoCodes === "object" ? obj.promoCodes : {},
    shipping: obj.shipping && typeof obj.shipping === "object" ? obj.shipping : null,
    payment: obj.payment && typeof obj.payment === "object" ? obj.payment : null,
    notify: obj.notify && typeof obj.notify === "object" ? obj.notify : null,
    notifications: Array.isArray(obj.notifications) ? obj.notifications : null,
    updatedAt: obj.updatedAt || null,
  };
}

export async function getAdminOverrides() {
  if (USE_KV) {
    const raw = await kvGetJson(KEYS.adminOverrides, {}).catch(() => ({}));
    return normalizeOverrides(raw);
  }
  return normalizeOverrides(readLocalStore().adminOverrides);
}

export async function saveAdminOverrides(updater) {
  if (USE_KV) {
    const current = await getAdminOverrides();
    const next = normalizeOverrides({
      ...updater(current),
      updatedAt: new Date().toISOString(),
    });
    await kvSetJson(KEYS.adminOverrides, next);
    return next;
  }

  return withLocalLock((store) => {
    const current = normalizeOverrides(store.adminOverrides);
    const next = normalizeOverrides({
      ...updater(current),
      updatedAt: new Date().toISOString(),
    });
    store.adminOverrides = next;
    return next;
  });
}

export async function listUserNotifications(email) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return [];
  if (USE_KV) {
    const list = await kvHGetJson(KEYS.userNotificationsHash, key, []).catch(() => []);
    return Array.isArray(list) ? list : [];
  }
  const all = readLocalStore().userNotifications || {};
  return Array.isArray(all[key]) ? all[key] : [];
}

export async function addUserNotification(email, notif) {
  const key = String(email || "").trim().toLowerCase();
  if (!key || !notif) return [];
  const entry = {
    id: String(notif.id || `un-${Date.now()}`),
    date: String(notif.date || new Date().toISOString().slice(0, 10)),
    createdAt: String(notif.createdAt || new Date().toISOString()),
    category: notif.category || { vi: "ĐƠN HÀNG", en: "ORDER" },
    title: notif.title || { vi: "", en: "" },
    body: notif.body || { vi: "", en: "" },
    href: String(notif.href || "/orders"),
    scope: "user",
  };
  if (USE_KV) {
    const cur = await listUserNotifications(key);
    const next = [entry, ...cur.filter((n) => n.id !== entry.id)].slice(0, 30);
    await kvHSetJson(KEYS.userNotificationsHash, key, next).catch(() => {});
    return next;
  }
  return withLocalLock((store) => {
    if (!store.userNotifications || typeof store.userNotifications !== "object") {
      store.userNotifications = {};
    }
    const cur = Array.isArray(store.userNotifications[key]) ? store.userNotifications[key] : [];
    const next = [entry, ...cur.filter((n) => n.id !== entry.id)].slice(0, 30);
    store.userNotifications[key] = next;
    return next;
  });
}

export async function resetStore() {
  if (USE_KV) {
    const keys = await kvCommand(["KEYS", "dx_world:*"]).catch(() => []);
    if (Array.isArray(keys) && keys.length > 0) {
      await kvCommand(["DEL", ...keys]).catch(() => {});
    }
    return { mode: "kv", cleared: Array.isArray(keys) ? keys.length : 0 };
  }
  return withLocalLock((store) => {
    store.orders = [];
    store.waitlist = [];
    store.reactions = {};
    store.profiles = {};
    store.adminOverrides = {};
    store.userNotifications = {};
    return { mode: getStorageMode(), cleared: 1 };
  });
}
