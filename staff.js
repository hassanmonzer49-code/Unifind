// لوحة الموظف: دخول مستقل، طلبات الاستلام، وجرس البلاغات الجديدة
const el = function (id) { return document.getElementById(id); };
let staffDb = null, staffId = null, timer = null, fresh = [], latest = [];

try {
    // جلسة منفصلة عن دخول الطالب، ولا تُحفظ بعد إغلاق الصفحة
    staffDb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY,
        { auth: { persistSession: false, storageKey: "unifind-staff" } });
} catch (e) {
    el("msg").textContent = "تعذر الاتصال: تأكد من الإنترنت ومن ملف config.js";
}

function add(parent, tag, text, cls) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    parent.appendChild(node);
    return node;
}

// ---------- الجرس ----------
function seenId() {
    try { return Number(localStorage.getItem("seen-" + staffId)) || 0; } catch (e) { return 0; }
}

async function checkNew() {
    const { data, error } = await staffDb.from("reports").select("*").order("id", { ascending: false });
    if (error || !staffId) return;
    latest = data;
    fresh = data.filter(function (r) { return r.id > seenId(); });
    el("bell").textContent = fresh.length ? "🔔 بلاغات جديدة: " + fresh.length : "🔔 لا بلاغات جديدة";
    el("staffLink").textContent = fresh.length ? "موظف 🔔 " + fresh.length : "موظف";
}

el("bell").onclick = function () {
    el("news").replaceChildren();
    fresh.forEach(function (r) {
        add(el("news"), "p", (r.type === "found" ? "عُثر على: " : "مفقود: ") + r.name + " — " + r.location);
    });
    if (latest.length) {
        try { localStorage.setItem("seen-" + staffId, latest[0].id); } catch (e) {}
    }
    fresh = [];
    el("bell").textContent = "🔔 لا بلاغات جديدة";
    el("staffLink").textContent = "موظف";
};

// يبقي مكان الموظف محجوزاً، ويخرجه إذا انتهت المدة
async function heartbeat() {
    const ping = await staffDb.rpc("staff_ping");
    if (ping.data === false) {
        await staffSignOut();
        el("msg").textContent = "انتهت جلسة الموظف، سجل الدخول من جديد.";
        return;
    }
    checkNew();
}

// ---------- طلبات الاستلام ----------
async function loadClaims() {
    const { data, error } = await staffDb.from("claims")
        .select("*, reports(name, location, description, image_url)")
        .eq("status", "pending").order("created_at");
    el("list").replaceChildren();
    if (error) { el("msg").textContent = "تعذر التحميل: " + error.message; return; }
    el("msg").textContent = data.length ? "طلبات تنتظر قرارك: " + data.length : "لا توجد طلبات معلقة.";
    data.forEach(function (c) {
        const card = add(el("list"), "article", "", "card");
        add(card, "h3", c.reports.name);
        if (c.reports.image_url) add(card, "img", "").src = c.reports.image_url;
        add(card, "p", "مكان البلاغ: " + c.reports.location);
        add(card, "p", c.reports.description || "");
        add(card, "p", "مقدم الطلب: " + c.email);
        add(card, "p", c.proof, "proof");
        add(card, "button", "✓ تحققت وسلّمت الغرض", "btn").onclick = function () { decide(c, true); };
        add(card, "button", "✗ رفض", "btn light").onclick = function () { decide(c, false); };
    });
}

async function decide(c, accept) {
    const question = accept
        ? "هل تحققت من البطاقة الجامعية وسلّمت «" + c.reports.name + "» إلى " + c.email + "؟"
        : "هل تريد رفض طلب " + c.email + "؟";
    if (!confirm(question)) return;
    const { error } = await staffDb.rpc("decide_claim", { claim_id: c.id, accept: accept });
    if (error) alert("لم يُنفذ القرار: " + error.message);
    await loadClaims();
    if (db) loadReports();
}

// ---------- الدخول والخروج ----------
async function staffSignOut() {
    staffId = null;
    clearInterval(timer);
    fresh = [];
    latest = [];
    el("list").replaceChildren();
    el("news").replaceChildren();
    el("staffForm").reset();
    el("staffForm").hidden = false;
    el("staffArea").hidden = true;
    el("staffLink").textContent = "موظف";
    el("msg").textContent = "";
    if (staffDb) {
        await staffDb.rpc("leave_staff"); // تحرير مكان الموظف
        await staffDb.auth.signOut();
    }
}

el("staffForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!staffDb) return;
    el("msg").textContent = "انتظر...";
    const { data, error } = await staffDb.auth.signInWithPassword(
        { email: el("staffEmail").value.trim(), password: el("staffPass").value });
    if (error) { el("msg").textContent = "البريد أو كلمة السر غير صحيحة."; return; }
    const join = await staffDb.rpc("join_staff", { code: el("staffCode").value });
    if (join.data !== "ok") {
        await staffSignOut();
        el("msg").textContent = join.error ? "خطأ في قاعدة البيانات: " + join.error.message
            : join.data === "full" ? "يوجد ثلاثة موظفين متصلين الآن."
            : join.data === "wait" ? "محاولات كثيرة، انتظر ثم حاول."
            : "رمز الموظفين غير صحيح.";
        return;
    }
    staffId = data.session.user.id;
    el("staffForm").reset();
    el("staffForm").hidden = true;
    el("staffArea").hidden = false;
    await loadClaims();
    await checkNew();
    // فحص البلاغات الجديدة كل 30 ثانية
    clearInterval(timer);
    timer = setInterval(heartbeat, 30000);
});

el("staffLink").addEventListener("click", function () {
    el("staffModal").classList.add("show");
    if (staffId) { loadClaims(); checkNew(); }
});
el("staffClose").addEventListener("click", function () { el("staffModal").classList.remove("show"); });
el("staffOut").addEventListener("click", staffSignOut);
el("loginButton").addEventListener("click", staffSignOut);
