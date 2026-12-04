/**
 * Central configuration for Dũng D.x's official full-stack website.
 * Update social URLs, release embeds, content items, tour dates, and shop catalog here.
 */
export const ARTIST_CONFIG = {
  artist: {
    name: "Dũng D.x",
    displayName: "Dũng D.x",
    siteTitle: "Dũng D.x — Official World",
    tagline: "Dũng D.x's World",
    description:
      "Dũng D.x's official platform for music, news, events, exclusive content, and merchandise. All in one place.",
    company: "168 Studio",
    bio: {
      en: "Official creative hub for artist Dũng D.x — featuring music releases, visual projects, live appearances, merchandise drops, and direct fan updates.",
      vi: "Không gian sáng tạo chính thức của nghệ sĩ Dũng D.x — nơi cập nhật âm nhạc, dự án hình ảnh, lịch diễn, merchandise và thông tin dành riêng cho người hâm mộ.",
    },
    milestones: [
      {
        year: "2026",
        title: { en: "DŨNG D.X'S WORLD Launch", vi: "Ra mắt DŨNG D.X'S WORLD" },
        detail: {
          en: "Official interactive fandom platform uniting music, visuals, tour access, and limited merchandise.",
          vi: "Nền tảng tương tác chính thức kết nối âm nhạc, hình ảnh, lịch diễn và sản phẩm giới hạn.",
        },
      },
      {
        year: "2026",
        title: { en: "Upcoming Debut Era", vi: "Kỷ nguyên âm nhạc mới" },
        detail: {
          en: "New singles, studio sessions, and visual storytelling currently in production.",
          vi: "Các đĩa đơn mới, phiên thu âm và dự án hình ảnh đang trong quá trình hoàn thiện.",
        },
      },
    ],
    featuredRelease: {
      title: "LATEST RELEASE",
      subtitle: "Dũng D.x — Official Music & Visuals",
      status: { en: "Coming Soon", vi: "Sắp ra mắt" },
      youtubeEmbedUrl: null,
      spotifyEmbedUrl: null,
      appleMusicEmbedUrl: null,
    },
    heroVideoUrl: null, // Example: "/assets/videos/hero-dx.mp4" (centered subject hero loop)
    heroPosterUrl: "/assets/images/hero-dx.jpg",
    socials: [
      { id: "youtube", label: "Dũng D.x on YouTube", url: "https://www.youtube.com/@dxzglozooo" },
      { id: "tiktok", label: "Dũng D.x on TikTok", url: "https://www.tiktok.com/@dxzglozooo" },
      { id: "facebook", label: "Dũng D.x on Facebook", url: "https://www.facebook.com/DxnqxOfficial" },
      { id: "instagram", label: "Dũng D.x on Instagram", url: "https://www.instagram.com/dxzglozooo/" },
      { id: "threads", label: "Dũng D.x on Threads", url: "https://www.threads.com/@dxzglozooo" },
      { id: "spotify", label: "Dũng D.x on Spotify", url: "https://open.spotify.com/artist/6kY1oakVubd3QDOkoDKqXP" },
      { id: "applemusic", label: "Dũng D.x on Apple Music", url: "https://music.apple.com/vn/artist/d%C5%A9ng-d-x/1762019593" },
    ],
  },
  contents: [
    {
      id: "cnt-hero-visual",
      category: "gallery",
      date: "2026-12-04",
      image: "/assets/images/portrait-dx.jpg",
      title: {
        en: "Noir Rim Portrait — Official Key Visual",
        vi: "Chân dung Noir Ánh Đỏ — Hình ảnh chủ đạo",
      },
      summary: {
        en: "Official monochrome editorial key visual introducing the aesthetic direction of Dũng D.x's World.",
        vi: "Bộ ảnh chủ đạo phong cách tối giản ánh sáng tương phản mở đầu cho thế giới âm nhạc của Dũng D.x.",
      },
      duration: "Editorial Photo",
      embedUrl: null,
    },
    {
      id: "cnt-debut-teaser",
      category: "video",
      date: "2026-12-04",
      image: "/assets/images/hero-dx.jpg",
      title: {
        en: "Official Visual Teaser — Studio Sessions",
        vi: "Teaser hình ảnh chính thức — Studio Sessions",
      },
      summary: {
        en: "Behind-the-scenes look into the upcoming sound design and visual production.",
        vi: "Góc nhìn hậu trường quá trình sản xuất âm thanh và hình ảnh cho dự án sắp tới.",
      },
      duration: "Teaser · Coming Soon",
      embedUrl: null,
    },
    {
      id: "cnt-single-preview",
      category: "music",
      date: "2026-12-04",
      image: "/assets/images/portrait-dx.jpg",
      title: {
        en: "Upcoming Debut Single — Streaming Announcement",
        vi: "Đĩa đơn sắp phát hành — Thông báo phát trực tuyến",
      },
      summary: {
        en: "Pre-save alerts for YouTube, Spotify, and Apple Music when the debut single drops.",
        vi: "Đăng ký nhận thông báo ngay khi đĩa đơn đầu tay phát hành trên YouTube, Spotify và Apple Music.",
      },
      duration: "Audio · Pre-save",
      embedUrl: null,
    },
  ],
  notifications: [
    {
      id: "notif-launch",
      title: { en: "Welcome to DŨNG D.X'S WORLD", vi: "Chào mừng đến với DŨNG D.X'S WORLD" },
      body: {
        en: "Official artist portal is live. Explore Content, Tour, and Shop or sign in to save items.",
        vi: "Cổng thông tin chính thức đã hoạt động. Khám phá Nội dung, Tour, Cửa hàng hoặc đăng nhập để lưu mục yêu thích.",
      },
      date: "2026-12-04",
      category: { en: "Announcement", vi: "Thông báo" },
    },
    {
      id: "notif-music",
      title: { en: "New Music & Visuals Coming Soon", vi: "Âm nhạc & Hình ảnh mới sắp ra mắt" },
      body: {
        en: "Register your email in Tour or Content to get first-day release notifications.",
        vi: "Đăng ký email tại mục Tour hoặc Nội dung để nhận thông báo phát hành sớm nhất.",
      },
      date: "2026-12-04",
      category: { en: "Release", vi: "Phát hành" },
    },
  ],
  tour: {
    status: "upcoming",
    headline: {
      en: "TOUR UPDATES & PRIORITY ACCESS",
      vi: "LỊCH DIỄN & QUYỀN ƯU TIÊN",
    },
    description: {
      en: "Upcoming live shows and showcase dates for Dũng D.x will be listed here. Join the pre-sale waitlist for early ticket codes.",
      vi: "Các đêm diễn và showcase sắp tới của Dũng D.x sẽ được cập nhật tại đây. Đăng ký danh sách chờ để nhận mã mua vé sớm.",
    },
    events: [
      {
        id: "tour-hcm-showcase",
        city: "Ho Chi Minh City, Viet Nam",
        venue: "To Be Announced",
        date: "2026 · TBA",
        title: {
          en: "Dũng D.x — Debut Showcase",
          vi: "Dũng D.x — Showcase Ra Mắt",
        },
        status: { en: "Waitlist Open", vi: "Đang mở đăng ký chờ" },
      },
      {
        id: "tour-hn-showcase",
        city: "Ha Noi, Viet Nam",
        venue: "To Be Announced",
        date: "2026 · TBA",
        title: {
          en: "Dũng D.x — Live Session",
          vi: "Dũng D.x — Đêm Nhạc Trực Tiếp",
        },
        status: { en: "Coming Soon", vi: "Sắp mở bán" },
      },
    ],
  },
  shop: {
    status: "open",
    currency: "VND",
    headline: {
      en: "MERCHANDISE",
      vi: "MERCHANDISE",
    },
    description: {
      en: "Official limited drops from 168 Studio & Dũng D.x. Starting with our signature scarf collection — expanding soon into tops, bottoms, headwear, and accessories.",
      vi: "Sản phẩm giới hạn chính thức từ 168 Studio & Dũng D.x. Mở đầu với dòng khăn đặc trưng, tiếp tục mở rộng sang áo, quần, mũ và phụ kiện.",
    },
    categories: [
      { id: "all", label: { en: "All", vi: "Tất cả" } },
      { id: "scarf", label: { en: "Scarf", vi: "Khăn" } },
      { id: "tops", label: { en: "Tops", vi: "Áo" } },
      { id: "bottoms", label: { en: "Bottoms", vi: "Quần" } },
      { id: "headwear", label: { en: "Headwear", vi: "Mũ" } },
      { id: "accessories", label: { en: "Accessories", vi: "Phụ kiện" } },
    ],
    items: [
      {
        id: "dx-scarf-01",
        categoryId: "scarf",
        name: {
          en: "D.X NOIR SILK BANDANA",
          vi: "KHĂN LỤA D.X NOIR",
        },
        category: { en: "Scarf", vi: "Khăn" },
        priceVnd: 490000,
        image: "/assets/images/product-khan.jpg",
        sizes: ["65x65 cm", "90x90 cm"],
        badge: { en: "First Drop", vi: "Phiên bản đầu" },
        inStock: true,
        description: {
          en: "Signature matte-black modal silk scarf with tonal monochrome border and subtle D.x weave. First official drop from Dũng D.x.",
          vi: "Khăn lụa modal đen lì phiên bản đầu tiên của Dũng D.x với viền họa tiết đơn sắc tinh tế, phù hợp phối cổ, đầu hoặc phụ kiện túi.",
        },
      },
    ],
  },
    legal: {
    copyright: "© 2026 168 STUDIO · Dũng D.x. ALL RIGHTS RESERVED.",
    contactEmail: "contact@dungdx.world",
    location: "Ho Chi Minh City, Viet Nam",
    updatedAt: "2026-12-04",
  },
};
