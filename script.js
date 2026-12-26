
// ========== بداية ملف script.js ==========


// =====================================
// بداية وظيفة البحث والتصفية
// =====================================

function filterItems() {

    const q = document
        .getElementById("q")
        .value.trim().toLowerCase();

    const type = document.getElementById("type").value;

    const cat = document.getElementById("cat").value;

    const cards = document.querySelectorAll(".card");

    let count = 0;

    cards.forEach(function(card) {

        const okName =
            card.dataset.name.toLowerCase().includes(q);

        const okType =
            type === "all" || card.dataset.type === type;

        const okCat =
            cat === "all" || card.dataset.cat === cat;

        const visible = okName && okType && okCat;

        card.style.display = visible ? "block" : "none";

        if (visible) {
            count++;
        }

    });

    document.getElementById("empty").style.display =
        count ? "none" : "block";

}

// نهاية وظيفة البحث والتصفية


// =====================================
// بداية أزرار البحث
// =====================================

document
    .getElementById("searchButton")
    .addEventListener("click", filterItems);


document
    .getElementById("q")
    .addEventListener("keydown", function(event) {

        if (event.key === "Enter") {
            filterItems();
        }

    });

// نهاية أزرار البحث


// =====================================
// بداية فتح وإغلاق نموذج إضافة البلاغ
// =====================================

const reportModal =
    document.getElementById("reportModal");


function openReportModal() {

    reportModal.classList.add("show");

    reportModal.setAttribute("aria-hidden", "false");

}


function closeReportModal() {

    reportModal.classList.remove("show");

    reportModal.setAttribute("aria-hidden", "true");

}


document
    .getElementById("openReportButton")
    .addEventListener("click", openReportModal);


document
    .getElementById("closeReportButton")
    .addEventListener("click", closeReportModal);


document
    .getElementById("cancelReportButton")
    .addEventListener("click", closeReportModal);


// إغلاق النافذة عند الضغط خارج النموذج
reportModal.addEventListener("click", function(event) {

    if (event.target === reportModal) {
        closeReportModal();
    }

});


// إغلاق النافذة بزر Escape
document.addEventListener("keydown", function(event) {

    if (event.key === "Escape") {
        closeReportModal();
    }

});

// نهاية فتح وإغلاق نموذج إضافة البلاغ


// =====================================
// بداية خاصية التصوير واختيار الصور
// =====================================


// تحديد عناصر الكاميرا والمعرض
const cameraInput =
    document.getElementById("cameraInput");


const galleryInput =
    document.getElementById("galleryInput");


const imagePreview =
    document.getElementById("imagePreview");


// زر فتح الكاميرا
document
    .getElementById("takePhotoButton")
    .addEventListener("click", function() {

        cameraInput.click();

    });


// زر فتح معرض الصور
document
    .getElementById("choosePhotoButton")
    .addEventListener("click", function() {

        galleryInput.click();

    });


// وظيفة عرض الصورة بعد التصوير أو الاختيار
function showImage(event) {

    const file = event.target.files[0];

    if (!file) {
        return;
    }


    // التأكد من أن الملف صورة
    if (!file.type.startsWith("image/")) {

        alert("يرجى اختيار ملف صورة.");

        event.target.value = "";

        return;

    }


    // حذف رابط الصورة السابقة من الذاكرة
    if (imagePreview.dataset.objectUrl) {

        URL.revokeObjectURL(
            imagePreview.dataset.objectUrl
        );

    }


    // إنشاء رابط مؤقت للصورة
    const imageUrl = URL.createObjectURL(file);


    // عرض الصورة
    imagePreview.src = imageUrl;

    imagePreview.dataset.objectUrl = imageUrl;

    imagePreview.style.display = "block";

}


// تشغيل وظيفة عرض الصورة عند التصوير
cameraInput.addEventListener("change", showImage);


// تشغيل وظيفة عرض الصورة عند الاختيار من المعرض
galleryInput.addEventListener("change", showImage);


// نهاية خاصية التصوير واختيار الصور


// =====================================
// الربط مع Supabase
// =====================================
const $ = function (id) { return document.getElementById(id); };
let db = null;

function say(text) { $("gateMsg").textContent = text; }

try {
    db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
} catch (e) {
    say("تعذر الاتصال: تأكد من الإنترنت ومن بيانات ملف config.js");
}

// صورة افتراضية لكل تصنيف عند عدم رفع صورة
const fallback = { electronics: "phone", personal: "backpack", books: "book", other: "magnifier" };

function makeCard(r) {
    const card = document.createElement("article");
    card.className = "card";
    card.dataset.name = r.name;
    card.dataset.type = r.type;
    card.dataset.cat = r.category;
    // البنية ثابتة، ونصوص المستخدم تضاف بـ textContent للحماية
    card.innerHTML = '<div class="picture"><img style="width:100%;height:120px;object-fit:contain"></div>' +
        '<div class="card-content"><h3><span></span> <span class="badge"></span></h3><p></p><div class="meta"></div></div>';
    const img = card.querySelector("img");
    img.src = r.image_url || "images/" + fallback[r.category] + ".webp";
    img.alt = r.name;
    card.querySelector("h3 span").textContent = r.name;
    const badge = card.querySelector(".badge");
    badge.textContent = r.type === "found" ? "تم العثور عليه" : "مفقود";
    if (r.type === "found") badge.classList.add("found");
    card.querySelector("p").textContent = r.description || "";
    card.querySelector(".meta").textContent = "📍 " + r.location + " — " +
        new Date(r.created_at).toLocaleDateString("ar");
    // زر المطالبة يظهر على الأغراض المعثور عليها التي لم تُسلَّم
    const content = card.querySelector(".card-content");
    if (r.status === "returned") {
        badge.textContent = "تم استرجاعه";
    } else if (r.type === "found") {
        const button = document.createElement("button");
        button.className = "btn claim";
        button.textContent = claimed[r.id] || "هذا غرضي";
        button.disabled = !!claimed[r.id];
        button.addEventListener("click", function () { claimItem(r); });
        content.appendChild(button);
    }
    return card;
}

let claimed = {};
const labels = { pending: "طلبك قيد المراجعة", accepted: "تم قبول طلبك", rejected: "رُفض طلبك" };

async function claimItem(r) {
    const proof = prompt("صف علامة مميزة في «" + r.name + "» غير ظاهرة في البلاغ، ومكان ووقت فقدانه:");
    if (proof === null) return;
    if (proof.trim().length < 5) { alert("اكتب وصفاً أوضح (5 أحرف على الأقل)."); return; }
    const { error } = await db.from("claims").insert({ report_id: r.id, proof: proof.trim().slice(0, 500) });
    if (error) { alert("لم يُرسل الطلب: " + error.message); return; }
    alert("أُرسل طلبك. راجع موظف المفقودات ومعك بطاقتك الجامعية.");
    loadReports();
}

async function loadReports() {
    const { data, error } = await db.from("reports").select("*")
        .order("created_at", { ascending: false });
    if (error) { alert("تعذر تحميل البلاغات: " + error.message); return; }
    const { data: auth } = await db.auth.getSession();
    const mine = await db.from("claims").select("report_id,status").eq("user_id", auth.session.user.id);
    claimed = {};
    (mine.data || []).forEach(function (c) { claimed[c.report_id] = labels[c.status]; });
    $("cards").replaceChildren(...data.map(makeCard));
    $("stat-total").textContent = data.length;
    $("stat-found").textContent = data.filter(function (r) { return r.type === "found"; }).length;
    $("stat-returned").textContent = data.filter(function (r) { return r.status === "returned"; }).length;
    filterItems();
}

function showSite(session) {
    document.documentElement.classList.toggle("in", !!session);
    if (session) loadReports();
}

if (db) db.auth.getSession().then(function (res) { showSite(res.data.session); });

async function signIn(isNew) {
    if (!db || !$("gateForm").reportValidity()) return;
    say("انتظر...");
    const login = { email: $("gateUser").value.trim(), password: $("gatePass").value };
    const { data, error } = isNew ? await db.auth.signUp(login) : await db.auth.signInWithPassword(login);
    if (error) { say("لم تنجح العملية: " + error.message); return; }
    if (!data.session) { say("تحقق من بريدك لتأكيد الحساب ثم سجل الدخول."); return; }
    say("");
    $("gateForm").reset();
    showSite(data.session);
}

$("gateForm").addEventListener("submit", function (e) { e.preventDefault(); signIn(false); });
$("signupButton").addEventListener("click", function () { signIn(true); });

$("loginButton").addEventListener("click", async function () {
    await db.auth.signOut();
    $("cards").replaceChildren();
    showSite(null);
});

// آخر صورة اختارها المستخدم من الكاميرا أو المعرض
let chosen = null;
[cameraInput, galleryInput].forEach(function (input) {
    input.addEventListener("change", function () { if (input.files[0]) chosen = input.files[0]; });
});
function clearForm() {
    $("reportForm").reset();
    chosen = null;
    imagePreview.removeAttribute("src");
    imagePreview.style.display = "none";
}
$("cancelReportButton").addEventListener("click", clearForm);

$("reportForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    const button = this.querySelector("[type=submit]");
    button.disabled = true;
    try {
        const { data: auth } = await db.auth.getSession();
        let imageUrl = null;
        if (chosen) {
            const path = auth.session.user.id + "/" + Date.now() + "." + chosen.type.split("/")[1];
            const up = await db.storage.from("items").upload(path, chosen);
            if (up.error) throw up.error;
            imageUrl = db.storage.from("items").getPublicUrl(path).data.publicUrl;
        }
        const { error } = await db.from("reports").insert({
            type: $("reportType").value,
            name: $("itemName").value.trim(),
            category: $("itemCategory").value,
            location: $("itemLocation").value.trim(),
            description: $("itemDescription").value.trim(),
            image_url: imageUrl
        });
        if (error) throw error;
        clearForm();
        closeReportModal();
        await loadReports();
        alert("تم حفظ البلاغ.");
    } catch (err) {
        alert("لم يُحفظ البلاغ: " + err.message);
    } finally {
        button.disabled = false;
    }
});
