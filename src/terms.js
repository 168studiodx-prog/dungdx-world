import "./styles/tokens.css";
import "./styles/main.css";
import { api, lockViewportZoom } from "./lib/api.js";

lockViewportZoom();

function resolveUiLang(params) {
  const queryLang = params.get("lang");
  if (queryLang === "en" || queryLang === "vi") return queryLang;
  try {
    const raw = localStorage.getItem("dx_lang_v1");
    const parsed = raw ? JSON.parse(raw) : "vi";
    return parsed === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

(async function () {
  const params = new URLSearchParams(window.location.search);
  const lang = resolveUiLang(params);
  const isVi = lang === "vi";
  document.documentElement.lang = lang;

  const backEl = document.querySelector(".terms-back");
  if (backEl) {
    backEl.textContent = isVi ? "← Quay lại Dũng D.x" : "← Back to Dũng D.x";
  }
  const indexEl = document.querySelector(".terms-index");
  if (indexEl) {
    indexEl.textContent = isVi ? "(PHÁP LÝ) — LƯU TRỮ CHÍNH SÁCH" : "(LEGAL) — POLICY ARCHIVE";
  }
  const titleEl = document.getElementById("terms-title");
  const updatedEl = document.getElementById("terms-updated");
  const container = document.getElementById("terms-body");
  if (titleEl) {
    titleEl.textContent = isVi ? "Đang tải chính sách…" : "Loading policy…";
  }

  const pathParts = window.location.pathname.split("/").filter(Boolean);
  let slug =
    params.get("slug") || (pathParts[0] === "terms" && pathParts[1] ? pathParts[1] : "cookie");
  if (slug.toLowerCase() === "cookies") {
    slug = "cookie";
    if (window.location.pathname === "/terms/cookies") {
      window.history.replaceState(null, "", "/terms/cookie");
    }
  }

  try {
    const data = await api.getTerms(slug, lang);
    const doc = data.document;
    document.title = `${doc.title} — Dũng D.x`;
    if (titleEl) titleEl.textContent = doc.title;
    if (updatedEl) {
      updatedEl.textContent = isVi
        ? `Ngày hiệu lực: ${doc.updatedAt}`
        : `Effective date: ${doc.updatedAt}`;
    }
    container.innerHTML = "";
    doc.sections.forEach((sec) => {
      const card = document.createElement("section");
      card.className = "terms-section";
      const h2 = document.createElement("h2");
      h2.textContent = sec.heading;
      const p = document.createElement("p");
      p.textContent = sec.body;
      card.appendChild(h2);
      card.appendChild(p);
      container.appendChild(card);
    });
  } catch (err) {
    const isNotFound = err?.status === 404;
    if (titleEl) {
      titleEl.textContent = isNotFound
        ? isVi
          ? "Không tìm thấy tài liệu"
          : "Policy not found"
        : isVi
        ? "Không thể tải chính sách"
        : "Unable to load policy";
    }
    if (updatedEl) updatedEl.textContent = "";
    if (container) {
      container.innerHTML = "";
      const card = document.createElement("section");
      card.className = "terms-section";
      const p = document.createElement("p");
      p.textContent = isNotFound
        ? isVi
          ? "Tài liệu pháp lý bạn yêu cầu không tồn tại."
          : "The requested legal document does not exist."
        : isVi
        ? "Vui lòng thử lại hoặc quay về trang chủ."
        : "Please try again or return to the home page.";
      card.appendChild(p);
      container.appendChild(card);
    }
  }
})();
