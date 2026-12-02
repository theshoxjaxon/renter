// Serversiz demo: butun "backend" brauzerda, ma'lumotlar localStorage'da.
// Demo kirish: admin +998901112233 / admin123, foydalanuvchi +998900000001 / demo
// ponytail: parollar ochiq saqlanadi (demo uchun). Haqiqiy foydalanuvchilar uchun server + hash kerak.
import seed from "./seed.json";

const KEY = "gcr_demo_db_v1";
const WEEK = 7 * 864e5;
export const ADMIN_PHONE = "+998901112233";
const ADMIN_PASSWORD = "admin123";
const adminUser = { id: "admin", name: "Bosh admin", phone: ADMIN_PHONE, role: "admin", owner: true, status: "approved" };

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const now = () => new Date().toISOString();
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const cleanPhone = (v) => "+" + String(v || "").replace(/\D/g, "");
const text = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const publicUser = ({ password, ...u }) => u;

function demoData() {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const car = seed.cars.find((c) => c.available) || seed.cars[0];
  const user = { id: "demo", name: "Demo Mijoz", phone: "+998900000001", email: "demo@example.com", role: "user", status: "approved", password: "demo", createdAt: now(), lastLogin: now() };
  const mk = (id, startOff, days, status) => ({
    id, tgCode: id, userId: user.id, carId: car.id, carName: car.name, startDate: day(startOff), endDate: day(startOff + days), days,
    delivery: false, address: "", deliveryUsd: 0, totalUsd: car.priceUsd * days, totalUzs: Math.round(car.priceUsd * days * seed.settings.usdRate), status, createdAt: now(),
  });
  return {
    ...structuredClone(seed),
    users: [user],
    bookings: [mk("b1", 2, 3, "new"), mk("b2", 10, 2, "confirmed")],
    notifications: [{ id: "n1", type: "booking", message: "📥 Yangi bron (demo)", read: false, createdAt: now() }],
    sessions: {},
  };
}

let db;
function load() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* buzilgan bo'lsa qayta yaratiladi */ }
  return (db ||= demoData());
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* bloklangan */ } };
export function resetDemo() { db = null; try { localStorage.removeItem(KEY); } catch { /* */ } }

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new ApiError(status, message); };

const routes = [];
const route = (method, pattern, access, handler) =>
  routes.push({ method, re: new RegExp("^" + pattern.replace(/:id/g, "([\\w-]+)") + "$"), access, handler });

const session = (userId) => {
  const token = newId() + newId();
  db.sessions[token] = { userId, expires: Date.now() + WEEK };
  return token;
};
const dropSessions = (userId) => { for (const [t, s] of Object.entries(db.sessions)) if (s.userId === userId) delete db.sessions[t]; };
const notify = (type, message) => { db.notifications.unshift({ id: newId(), type, message, read: false, createdAt: now() }); db.notifications = db.notifications.slice(0, 200); };
const ownerPassword = () => db.ownerPassword || ADMIN_PASSWORD;

route("GET", "/cars", "public", () => ({ cars: db.cars, usdRate: db.settings.usdRate, deliveryFeeUsd: db.settings.deliveryFeeUsd }));

route("POST", "/register", "public", ({ body }) => {
  const name = text(body.name, 60), email = text(body.email).toLowerCase();
  const phone = cleanPhone(body.phone), password = String(body.password || "");
  if (name.length < 2) fail(400, "Ismingizni kiriting");
  if (!/^\+998\d{9}$/.test(phone)) fail(400, "Telefon raqam to'liq emas");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Email noto'g'ri");
  if (password.length < 4 || password.length > 64) fail(400, "Parol kamida 4 ta belgi bo'lsin");
  if (phone === ADMIN_PHONE || db.users.some((u) => u.phone === phone)) fail(409, "Bunday akkaunt mavjud");
  if (email && db.users.some((u) => u.email === email)) fail(409, "Bunday akkaunt mavjud (email band)");
  const user = { id: newId(), name, phone, email, role: "user", status: email ? "approved" : "pending", password, createdAt: now(), lastLogin: now() };
  db.users.push(user);
  notify(email ? "info" : "request", email ? `🔔 Yangi foydalanuvchi: ${name}, ${phone}, ${email}` : `🙋 Ruxsat so'rovi: ${name}, ${phone}`);
  return { token: session(user.id), user: publicUser(user) };
});

route("POST", "/login", "public", ({ body }) => {
  const phone = cleanPhone(body.phone), password = String(body.password || "").slice(0, 64);
  let user = null;
  if (phone === ADMIN_PHONE) { if (password === ownerPassword()) user = adminUser; }
  else { const f = db.users.find((u) => u.phone === phone); if (f && f.password === password) user = f; }
  if (!user) fail(401, "Telefon raqam yoki parol noto'g'ri");
  if (user.mustChange && Date.now() > user.tempExpires) fail(403, "Vaqtinchalik parol muddati tugagan. Admindan yangisini so'rang");
  if (user.status === "blocked") fail(403, "Akkauntingiz bloklangan");
  if (user !== adminUser) user.lastLogin = now();
  return { token: session(user.id), user: publicUser(user) };
});

route("POST", "/logout", "any", ({ token }) => { delete db.sessions[token]; return { ok: true }; });
route("GET", "/me", "any", ({ user }) => ({ user: publicUser(user) }));

route("POST", "/change-password", "any", ({ user, body, token }) => {
  const forced = Boolean(user.mustChange);
  if (!forced && user.role !== "admin") fail(403, "Parolni almashtirish talab qilinmagan");
  if (user.status === "blocked") fail(403, "Akkauntingiz bloklangan");
  if (forced && Date.now() > user.tempExpires) fail(403, "Vaqtinchalik parol muddati tugagan. Admindan yangisini so'rang");
  const password = String(body.password || "");
  const min = user.role === "admin" ? 6 : 4;
  if (password.length < min || password.length > 64) fail(400, `Parol kamida ${min} ta belgi bo'lsin`);
  const current = user.owner ? ownerPassword() : user.password;
  if (!forced && String(body.oldPassword || "") !== current) fail(400, "Eski parol noto'g'ri");
  if (password === current) fail(400, "Yangi parol eskisidan farq qilsin");
  if (user.owner) db.ownerPassword = password;
  else { user.password = password; delete user.mustChange; delete user.tempExpires; }
  dropSessions(user.id);
  db.sessions[token] = { userId: user.id, expires: Date.now() + WEEK };
  return { user: publicUser(user) };
});

route("GET", "/bookings/my", "user", ({ user }) => ({ bookings: db.bookings.filter((b) => b.userId === user.id).map((b) => ({ ...b, botLink: "" })) }));

route("POST", "/bookings", "user", ({ user, body }) => {
  const car = db.cars.find((c) => c.id === Number(body.carId));
  if (!car || !car.available) fail(400, "Bu mashina hozir mavjud emas");
  const { startDate, endDate } = body;
  const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
  if (!valid(startDate) || !valid(endDate)) fail(400, "Sanalarni tanlang");
  if (startDate < today()) fail(400, "O'tgan sanaga bron qilib bo'lmaydi");
  const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 864e5);
  if (days < 1 || days > 60) fail(400, "Muddat 1 kundan 60 kungacha bo'lsin");
  if (db.bookings.some((b) => b.carId === car.id && ["new", "confirmed"].includes(b.status) && startDate < b.endDate && endDate > b.startDate)) fail(409, "Bu sanalarda mashina band");
  const delivery = body.delivery === true;
  const address = delivery ? text(body.address, 200) : "";
  if (delivery && address.length < 5) fail(400, "Yetkazib berish manzilini yozing");
  const deliveryUsd = delivery ? db.settings.deliveryFeeUsd : 0;
  const totalUsd = car.priceUsd * days + deliveryUsd;
  const booking = { id: newId(), tgCode: newId(), userId: user.id, carId: car.id, carName: car.name, startDate, endDate, days, delivery, address, deliveryUsd, totalUsd, totalUzs: Math.round(totalUsd * db.settings.usdRate), status: "new", createdAt: now() };
  db.bookings.unshift(booking);
  notify("booking", `📥 Yangi bron\n🚘 ${car.name}\n📅 ${startDate} → ${endDate} (${days} kun)`);
  return { booking: { ...booking, botLink: "" } };
});

route("PATCH", "/bookings/:id/cancel", "user", ({ user, params }) => {
  const b = db.bookings.find((x) => x.id === params[0] && x.userId === user.id);
  if (!b || !["new", "confirmed"].includes(b.status)) fail(404, "Bron topilmadi");
  b.status = "cancelled";
  notify("booking", `❌ Bron bekor qilindi\n🚘 ${b.carName}`);
  return { ok: true };
});

// ---------- admin ----------
route("GET", "/admin/data", "admin", () => ({
  users: db.users.filter((u) => u.role !== "admin").map(publicUser),
  admins: [adminUser, ...db.users.filter((u) => u.role === "admin")].map(publicUser),
  bookings: db.bookings,
  notifications: db.notifications,
  cars: db.cars,
  settings: { ...db.settings, telegramLinked: false, botUsername: "" },
}));

const findClient = (id) => db.users.find((x) => x.id === id && x.role !== "admin") || fail(404, "Foydalanuvchi topilmadi");

route("PATCH", "/admin/users/:id", "admin", ({ params, body }) => {
  const u = findClient(params[0]);
  if (body.status !== undefined) {
    if (!["approved", "pending", "blocked"].includes(body.status)) fail(400, "Holat noto'g'ri");
    u.status = body.status;
  }
  return { ok: true };
});
route("POST", "/admin/users/:id/temp-password", "admin", ({ params }) => {
  const u = findClient(params[0]);
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const password = Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  Object.assign(u, { password, mustChange: true, tempExpires: Date.now() + 24 * 3600e3 });
  dropSessions(u.id);
  return { password };
});
route("DELETE", "/admin/users/:id", "admin", ({ params }) => {
  findClient(params[0]);
  db.users = db.users.filter((u) => u.id !== params[0]);
  db.bookings.forEach((b) => { if (b.userId === params[0] && ["new", "confirmed"].includes(b.status)) b.status = "cancelled"; });
  dropSessions(params[0]);
  return { ok: true };
});
route("PATCH", "/admin/bookings/:id", "admin", ({ params, body }) => {
  const b = db.bookings.find((x) => x.id === params[0]) || fail(404, "Bron topilmadi");
  const allowed = { new: ["confirmed", "cancelled"], confirmed: ["done", "cancelled"] };
  if (!allowed[b.status]?.includes(body.status)) fail(400, "Holatni o'zgartirib bo'lmaydi");
  b.status = body.status;
  return { ok: true };
});
route("POST", "/admin/admins", "owner", ({ body }) => {
  const phone = cleanPhone(body.phone);
  if (!/^\+998\d{9}$/.test(phone)) fail(400, "Telefon raqam to'liq emas");
  if (phone === ADMIN_PHONE) fail(409, "Bu bosh adminning raqami");
  const found = db.users.find((u) => u.phone === phone);
  if (found) {
    if (found.role === "admin") fail(409, "Bu raqam allaqachon admin");
    if (body.promote !== true) return { exists: { name: found.name, phone } };
    Object.assign(found, { role: "admin", status: "approved" });
    dropSessions(found.id);
  } else {
    const name = text(body.name, 60), password = String(body.password || "");
    if (name.length < 2) fail(400, "Admin ismini kiriting");
    if (password.length < 6 || password.length > 64) fail(400, "Parol kamida 6 ta belgi bo'lsin");
    db.users.push({ id: newId(), name, phone, email: "", role: "admin", status: "approved", password, mustChange: true, tempExpires: Date.now() + 24 * 3600e3, createdAt: now(), lastLogin: null });
  }
  return { ok: true };
});
route("DELETE", "/admin/admins/:id", "owner", ({ params }) => {
  const u = db.users.find((x) => x.id === params[0] && x.role === "admin") || fail(404, "Admin topilmadi");
  u.role = "user";
  if (u.mustChange && !u.lastLogin) db.users = db.users.filter((x) => x !== u);
  dropSessions(u.id);
  return { ok: true };
});
route("PATCH", "/admin/cars/:id", "admin", ({ params, body }) => {
  const car = db.cars.find((c) => c.id === Number(params[0])) || fail(404, "Mashina topilmadi");
  if (body.priceUsd !== undefined) {
    if (!(Number(body.priceUsd) > 0)) fail(400, "Narx noto'g'ri");
    car.priceUsd = Number(body.priceUsd);
  }
  if (body.available !== undefined) car.available = Boolean(body.available);
  if (body.image !== undefined) car.image = text(body.image, 500);
  return { ok: true };
});
route("POST", "/admin/cars", "admin", ({ body }) => {
  const name = text(body.name, 60);
  if (!name || !(Number(body.priceUsd) > 0)) fail(400, "Nom va narxni kiriting");
  db.cars.push({ id: Math.max(0, ...db.cars.map((c) => c.id)) + 1, name, category: text(body.category, 30) || "Sedan", tier: body.tier === "ekonom" ? "ekonom" : "premium", seats: 5, gear: "Avtomat", fuel: "Benzin", image: "", available: true, priceUsd: Number(body.priceUsd) });
  return { ok: true };
});
route("PATCH", "/admin/settings", "admin", ({ body }) => {
  const fee = Number(body.deliveryFeeUsd);
  if (!(fee >= 0)) fail(400, "Yetkazish narxi noto'g'ri");
  db.settings.deliveryFeeUsd = fee;
  db.settings.pickupAddress = text(body.pickupAddress, 300);
  return { ok: true };
});
route("POST", "/admin/notifications/read", "admin", () => { db.notifications.forEach((n) => (n.read = true)); return { ok: true }; });

// Frontend'dagi fetch o'rniga: xuddi shu javoblar va xatolar
export function localApi(path, method = "GET", body, token) {
  load();
  let match, found;
  for (const r of routes) if (r.method === method && (match = path.match(r.re))) { found = r; break; }
  if (!found) fail(404, "Topilmadi");
  let user = null;
  const s = db.sessions[token];
  if (s && s.expires > Date.now()) user = s.userId === "admin" ? adminUser : db.users.find((u) => u.id === s.userId) || null;
  if (found.access !== "public") {
    if (!user) fail(401, "Avval tizimga kiring");
    if (["admin", "owner"].includes(found.access) && (user.role !== "admin" || user.mustChange)) fail(403, "Faqat admin uchun");
    if (found.access === "owner" && !user.owner) fail(403, "Faqat bosh admin uchun");
    if (found.access === "user" && (user.role !== "user" || user.status !== "approved" || user.mustChange)) fail(403, "Admin ruxsati kerak");
  }
  try { return structuredClone(found.handler({ body: body || {}, user, token, params: match.slice(1) })); }
  finally { save(); }
}
