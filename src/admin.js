import "./styles/tokens.css";
import "./styles/main.css";
import { lockViewportZoom } from "./lib/api.js";
import { renderAdminPage } from "./features/admin.js";

lockViewportZoom();

const LANG_KEY = "dx_lang_v1";

function readLang() {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    const val = raw ? JSON.parse(raw) : "vi";
    return val === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

async function mountAdmin() {
  const root = document.getElementById("admin-main");
  if (!root) return;
  const lang = readLang();
  document.documentElement.lang = lang;

  const ctx = {
    lang,
    navigate(path) {
      window.location.href = path || "/";
    },
    renderCurrentSubpage() {
      mountAdmin();
    },
  };

  root.innerHTML = "";
  await renderAdminPage(root, ctx);
}

document.addEventListener("DOMContentLoaded", mountAdmin);
