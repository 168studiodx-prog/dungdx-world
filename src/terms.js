import "./styles/tokens.css";
import "./styles/main.css";
import { api, lockViewportZoom } from "./lib/api.js";

lockViewportZoom();

(async function () {
  const params = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.split("/").filter(Boolean);
  const slug =
    params.get("slug") || (pathParts[0] === "terms" && pathParts[1] ? pathParts[1] : "cookie");

  try {
    const data = await api.getTerms(slug);
    const doc = data.document;
    document.title = `${doc.title} — Dũng D.x`;
    document.getElementById("terms-title").textContent = doc.title;
    document.getElementById("terms-updated").textContent = `Effective date: ${doc.updatedAt}`;
    const container = document.getElementById("terms-body");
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
  } catch {
    document.getElementById("terms-title").textContent = "Unable to load policy";
    document.getElementById("terms-body").textContent =
      "Please try again or return to the home page.";
  }
})();
