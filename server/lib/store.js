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
  waitlist: "dx_world:waitlist",
  reactions: "dx_world:reactions",
  profiles: "dx_world:profiles",
};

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

export function getStorageMode() {
  if (USE_KV) return "kv";
  return process.env.VERCEL ? "tmp-json" : "local-json";
}

export async function listOrders() {
  if (USE_KV) {
    const orders = await kvGetJson(KEYS.orders, []);
    return Array.isArray(orders) ? orders : [];
  }
  return readLocalStore().orders;
}

export async function getOrderById(orderId) {
  const id = String(orderId || "").trim().toUpperCase();
  if (!id) return null;
  const orders = await listOrders();
  return orders.find((o) => String(o.orderId).toUpperCase() === id) || null;
}

export async function saveOrder(order) {
  if (USE_KV) {
    const orders = await listOrders();
    const filtered = orders.filter(
      (o) => String(o.orderId).toUpperCase() !== String(order.orderId).toUpperCase()
    );
    const next = [order, ...filtered].slice(0, 500);
    await kvSetJson(KEYS.orders, next);
    return order;
  }
  return withLocalLock((store) => {
    const filtered = store.orders.filter(
      (o) => String(o.orderId).toUpperCase() !== String(order.orderId).toUpperCase()
    );
    store.orders = [order, ...filtered].slice(0, 500);
    return order;
  });
}

export async function updateOrder(orderId, updater) {
  const id = String(orderId || "").trim().toUpperCase();
  if (!id) return null;

  if (USE_KV) {
    const orders = await listOrders();
    const idx = orders.findIndex((o) => String(o.orderId).toUpperCase() === id);
    if (idx === -1) return null;
    const updated = updater({ ...orders[idx] });
    orders[idx] = updated;
    await kvSetJson(KEYS.orders, orders);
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
    const list = await kvGetJson(KEYS.waitlist, []);
    return Array.isArray(list) ? list : [];
  }
  return readLocalStore().waitlist;
}

export async function addWaitlistEntry(entry) {
  if (USE_KV) {
    const list = await listWaitlist();
    const filtered = list.filter(
      (item) => !(item.email === entry.email && item.topic === entry.topic)
    );
    const next = [entry, ...filtered].slice(0, 1000);
    await kvSetJson(KEYS.waitlist, next);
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
    const data = await kvGetJson(KEYS.reactions, {});
    return data && typeof data === "object" ? data : {};
  }
  return readLocalStore().reactions;
}

export async function incrementReaction(contentId, emoji) {
  const id = String(contentId || "").trim();
  const key = String(emoji || "").trim();
  if (!id || !key) return {};

  if (USE_KV) {
    const all = await getReactions();
    if (!all[id] || typeof all[id] !== "object") all[id] = {};
    all[id][key] = (Number(all[id][key]) || 0) + 1;
    await kvSetJson(KEYS.reactions, all);
    return all[id];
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
    const all = await kvGetJson(KEYS.profiles, {});
    return all && typeof all === "object" ? all[key] || null : null;
  }
  const all = readLocalStore().profiles;
  return all[key] || null;
}

export async function saveUserProfile(email, profile) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return null;
  const entry = {
    displayName: String(profile?.displayName || "").trim(),
    phone: String(profile?.phone || "").trim(),
    province: String(profile?.province || "").trim(),
    address: String(profile?.address || "").trim(),
    updatedAt: new Date().toISOString(),
  };

  if (USE_KV) {
    const all = await kvGetJson(KEYS.profiles, {});
    const map = all && typeof all === "object" ? all : {};
    map[key] = entry;
    await kvSetJson(KEYS.profiles, map);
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
