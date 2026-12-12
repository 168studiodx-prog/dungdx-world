import { ARTIST_CONFIG } from "../config/artist.js";
import { sendJson } from "../server/lib/api-utils.js";

const SLUG_ALIASES = {
  cookies: "cookie",
  legal: "notice",
};

const LEGAL_DOCUMENTS = {
  cookie: {
    slug: "cookie",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    vi: {
      title: "Chính sách Cookie",
      sections: [
        {
          heading: "1. Cookie thiết yếu",
          body: "Cookie thiết yếu giúp duy trì điều hướng, bảo mật phiên đăng nhập, giỏ hàng và tùy chọn đồng ý cookie trên website chính thức của Dũng D.x.",
        },
        {
          heading: "2. Phân tích & Hiệu năng",
          body: "Cookie phân tích tùy chọn giúp đo lường tốc độ tải trang và độ ổn định tính năng khi bạn bật trong phần Cài đặt Cookie.",
        },
        {
          heading: "3. Cá nhân hóa",
          body: "Cookie cá nhân hóa tùy chọn ghi nhớ ngôn ngữ hiển thị và tùy chọn phát nội dung giữa các lần truy cập.",
        },
        {
          heading: "4. Quản lý tùy chọn của bạn",
          body: "Bạn có thể cập nhật hoặc rút lại sự đồng ý bất kỳ lúc nào tại mục Cài đặt Cookie ở chân trang hoặc biểu ngữ thông báo cookie.",
        },
      ],
    },
    en: {
      title: "Cookie Policy",
      sections: [
        {
          heading: "1. Essential Cookies",
          body: "Strictly necessary cookies keep navigation, session security, cart state, and cookie consent preferences working properly on Dũng D.x's official website.",
        },
        {
          heading: "2. Analytics & Performance",
          body: "Optional analytics cookies help measure page load performance and feature reliability when enabled in Cookie Settings.",
        },
        {
          heading: "3. Personalization",
          body: "Optional personalization cookies remember display language and media playback preferences across visits.",
        },
        {
          heading: "4. Managing Your Preferences",
          body: "You can update or withdraw your consent at any time from Cookie Settings in the footer or consent banner.",
        },
      ],
    },
  },
  terms: {
    slug: "terms",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    vi: {
      title: "Điều khoản & Điều kiện",
      sections: [
        {
          heading: "1. Nền tảng chính thức",
          body: `${ARTIST_CONFIG.artist.tagline} là nền tảng trực tuyến chính thức của nghệ sĩ ${ARTIST_CONFIG.artist.name}, được quản lý bởi ${ARTIST_CONFIG.artist.company}.`,
        },
        {
          heading: "2. Quyền sở hữu trí tuệ",
          body: `Toàn bộ âm nhạc, hình ảnh, nhận diện thương hiệu, nhãn hiệu và nội dung nghe nhìn trên website này thuộc quyền sở hữu của ${ARTIST_CONFIG.artist.name} / ${ARTIST_CONFIG.artist.company}. Nghiêm cấm mọi hành vi sử dụng thương mại hoặc phân phối lại khi chưa có sự cho phép.`,
        },
        {
          heading: "3. Đặt hàng & Thanh toán",
          body: "Mọi đơn hàng sản phẩm thời trang chính hãng được xác nhận theo tình trạng tồn kho thực tế và thông tin thanh toán hợp lệ tại thời điểm đặt hàng.",
        },
      ],
    },
    en: {
      title: "Terms and Conditions",
      sections: [
        {
          heading: "1. Official Platform",
          body: `${ARTIST_CONFIG.artist.tagline} is the official online platform for artist ${ARTIST_CONFIG.artist.name}, managed by ${ARTIST_CONFIG.artist.company}.`,
        },
        {
          heading: "2. Intellectual Property",
          body: `All music, visuals, branding, trademarks, and audiovisual content on this site belong to ${ARTIST_CONFIG.artist.name} / ${ARTIST_CONFIG.artist.company}. Unauthorized commercial use or redistribution is prohibited.`,
        },
        {
          heading: "3. Orders & Payment",
          body: "All official merchandise orders are subject to stock availability and valid payment confirmation at the time of checkout.",
        },
      ],
    },
  },
  privacy: {
    slug: "privacy",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    vi: {
      title: "Chính sách Bảo mật",
      sections: [
        {
          heading: "1. Đơn vị quản lý & Liên hệ",
          body: `${ARTIST_CONFIG.artist.company} — ${ARTIST_CONFIG.legal.location}. Liên hệ: ${ARTIST_CONFIG.legal.contactEmail}.`,
        },
        {
          heading: "2. Mục đích sử dụng thông tin",
          body: "Địa chỉ email, số điện thoại, địa chỉ giao hàng và cookie phiên được mã hóa chỉ dùng để đăng nhập tài khoản, xử lý đơn hàng, lưu tùy chọn cookie và gửi thông báo khi bạn đăng ký nhận tin.",
        },
        {
          heading: "3. Bảo vệ dữ liệu",
          body: "Chúng tôi không bán hoặc chia sẻ thông tin cá nhân của bạn cho bên thứ ba ngoài phạm vi cần thiết để vận chuyển đơn hàng và xác thực đăng nhập.",
        },
      ],
    },
    en: {
      title: "Privacy Policy",
      sections: [
        {
          heading: "1. Contact & Data Controller",
          body: `${ARTIST_CONFIG.artist.company} — ${ARTIST_CONFIG.legal.location}. Contact: ${ARTIST_CONFIG.legal.contactEmail}.`,
        },
        {
          heading: "2. How Information Is Used",
          body: "Email addresses, phone numbers, shipping details, and signed session cookies are used solely for account sign-in, order fulfillment, cookie preference storage, and notifications you opt into.",
        },
        {
          heading: "3. Data Protection",
          body: "We do not sell or share your personal information with third parties beyond what is required to deliver your orders and authenticate your session.",
        },
      ],
    },
  },
  notice: {
    slug: "notice",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    vi: {
      title: "Thông báo Pháp lý & Nghệ sĩ Chính thức",
      sections: [
        {
          heading: "1. Bản quyền & Quyền sở hữu",
          body: `${ARTIST_CONFIG.legal.copyright} NGHIÊM CẤM MỌI HÀNH VI SỬ DỤNG THƯƠNG MẠI HOẶC XUẤT BẢN TRÁI PHÉP.`,
        },
        {
          heading: "2. Quản lý nghệ sĩ & Liên hệ",
          body: `Nghệ sĩ: ${ARTIST_CONFIG.artist.name} · ${ARTIST_CONFIG.artist.company} · ${ARTIST_CONFIG.legal.location} · Email: ${ARTIST_CONFIG.legal.contactEmail}`,
        },
      ],
    },
    en: {
      title: "Official Artist & Legal Notice",
      sections: [
        {
          heading: "1. Copyright & Ownership",
          body: `${ARTIST_CONFIG.legal.copyright} UNAUTHORIZED COMMERCIAL USE OR PUBLICATION IS PROHIBITED.`,
        },
        {
          heading: "2. Artist Management & Contact",
          body: `Artist: ${ARTIST_CONFIG.artist.name} · ${ARTIST_CONFIG.artist.company} · ${ARTIST_CONFIG.legal.location} · Email: ${ARTIST_CONFIG.legal.contactEmail}`,
        },
      ],
    },
  },
};

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const rawSlug = String(req.query?.slug || "cookie").trim().toLowerCase();
  const canonicalSlug = SLUG_ALIASES[rawSlug] || rawSlug;
  const lang = String(req.query?.lang || "vi").trim().toLowerCase() === "en" ? "en" : "vi";

  const entry = LEGAL_DOCUMENTS[canonicalSlug];
  if (!entry) {
    return sendJson(res, 404, {
      ok: false,
      error: lang === "en" ? "Legal document not found." : "Không tìm thấy tài liệu pháp lý.",
    });
  }

  const localized = entry[lang] || entry.vi;
  return sendJson(res, 200, {
    ok: true,
    document: {
      slug: entry.slug,
      lang,
      title: localized.title,
      updatedAt: entry.updatedAt,
      sections: localized.sections,
    },
  });
}
