export const DEMO_USER = {
  user_id: "demo-alex",
  email: "guest@example.test",
  name: "Alex Morgan",
  picture: null,
  created_at: "2026-01-01T00:00:00.000Z"
};

export const DEMO_CLASS = {
  class_id: "class-demo-2006",
  name: "Class of 2006",
  graduation_year: 2006,
  school_name: "Lincoln High School",
  description: "A little archive of the people, places, and ordinary days that made senior year ours.",
  join_code: "DEMO06",
  created_by: DEMO_USER.user_id,
  created_at: "2026-01-01T00:00:00.000Z",
  member_count: 5
};

export const DEMO_MEMBERS = [
  DEMO_USER,
  { user_id: "demo-jamie", name: "Jamie Park", picture: null },
  { user_id: "demo-sam", name: "Sam Rivera", picture: null },
  { user_id: "demo-riley", name: "Riley Chen", picture: null },
  { user_id: "demo-jordan", name: "Jordan Brooks", picture: null }
];

export const DEMO_CAPSULE_ITEMS = [
  {
    item_id: "demo-cap-1", class_id: DEMO_CLASS.class_id, uploaded_by: "demo-jamie",
    uploader_name: "Jamie Park", file_type: "photo", original_filename: "last-day-on-the-steps.jpg",
    storage_path: "demo/last-day-on-the-steps.svg", caption: "The last afternoon on the front steps",
    created_at: "2026-06-12T16:30:00.000Z"
  },
  {
    item_id: "demo-cap-2", class_id: DEMO_CLASS.class_id, uploaded_by: "demo-sam",
    uploader_name: "Sam Rivera", file_type: "document", original_filename: "senior-superlatives.pdf",
    storage_path: "demo/senior-superlatives.pdf", caption: "Senior superlatives, assembled in homeroom",
    created_at: "2026-06-10T13:00:00.000Z"
  },
  {
    item_id: "demo-cap-3", class_id: DEMO_CLASS.class_id, uploaded_by: "demo-alex",
    uploader_name: "Alex Morgan", file_type: "photo", original_filename: "field-day-2006.jpg",
    storage_path: "demo/field-day-2006.svg", caption: "Field day: very serious competition",
    created_at: "2026-05-22T18:15:00.000Z"
  },
  {
    item_id: "demo-cap-4", class_id: DEMO_CLASS.class_id, uploaded_by: "demo-riley",
    uploader_name: "Riley Chen", file_type: "photo", original_filename: "locker-notes.jpg",
    storage_path: "demo/locker-notes.svg", caption: "Notes we left in each other's lockers",
    created_at: "2026-04-28T14:40:00.000Z"
  }
];

export const DEMO_QUOTES = [
  {
    quote_id: "demo-quote-1", class_id: DEMO_CLASS.class_id, user_id: "demo-jamie",
    user_name: "Jamie Park", class_name: DEMO_CLASS.name,
    quote: "You can't spell memories without me. I checked.",
    created_at: "2026-06-01T12:00:00.000Z"
  },
  {
    quote_id: "demo-quote-2", class_id: DEMO_CLASS.class_id, user_id: "demo-sam",
    user_name: "Sam Rivera", class_name: DEMO_CLASS.name,
    quote: "Somehow we made it through the group project.",
    created_at: "2026-05-30T12:00:00.000Z"
  },
  {
    quote_id: "demo-quote-3", class_id: DEMO_CLASS.class_id, user_id: "demo-riley",
    user_name: "Riley Chen", class_name: DEMO_CLASS.name,
    quote: "Keep the weird parts. Those are the good parts.",
    created_at: "2026-05-29T12:00:00.000Z"
  }
];

const DEMO_PROFILES = {
  "demo-alex": {
    favorite_movie: "The Princess Bride", favorite_memory: "The whole class singing on the bus home",
    dream_job: "Somewhere around old books and good stories", life_motto: "Save the ticket stubs",
    advice_to_freshmen: "Take the picture, even if your hair looks weird.", theme_preset: "pink"
  },
  "demo-jamie": {
    favorite_movie: "10 Things I Hate About You", favorite_memory: "Painting the senior hallway mural",
    bucket_list_item: "See every national park", life_motto: "Make something with your friends",
    song_of_my_life: "Float On", theme_preset: "blue"
  },
  "demo-sam": {
    favorite_movie: "School of Rock", favorite_memory: "Our terrible band winning the talent show",
    dream_job: "Sound engineer", advice_to_freshmen: "The cafeteria fries are better on Thursdays.",
    theme_preset: "green"
  },
  "demo-riley": {
    favorite_movie: "Spirited Away", favorite_memory: "Late-night yearbook club", life_motto: "Stay curious",
    theme_preset: "retro"
  },
  "demo-jordan": {
    favorite_movie: "Back to the Future", favorite_memory: "The snow day that lasted a week",
    ten_year_vision: "Still laughing with the same people", theme_preset: "default"
  }
};

const DEMO_PROFILE_STORAGE_KEY = "yearbook-demo-profile";

function getDemoProfile(userId) {
  const baseProfile = { graduation_year: DEMO_CLASS.graduation_year, ...(DEMO_PROFILES[userId] || {}) };
  if (userId !== DEMO_USER.user_id) return baseProfile;

  try {
    return { ...baseProfile, ...JSON.parse(localStorage.getItem(DEMO_PROFILE_STORAGE_KEY) || "{}") };
  } catch {
    return baseProfile;
  }
}

export const DEMO_BOARD = {
  board_owner: { user_id: DEMO_USER.user_id, name: DEMO_USER.name, picture: null },
  postits: [
    {
      postit_id: "demo-note-1", board_owner_id: DEMO_USER.user_id, author_id: "demo-jamie",
      author_name: "Jamie Park", message: "You saved me a seat every morning. I never forgot that. — J",
      color: "yellow", created_at: "2026-06-11T15:00:00.000Z"
    },
    {
      postit_id: "demo-note-2", board_owner_id: DEMO_USER.user_id, author_id: "demo-sam",
      author_name: "Sam Rivera", message: "Still owe you a rematch at Mario Kart. Summer reunion?",
      color: "pink", created_at: "2026-06-10T15:00:00.000Z"
    },
    {
      postit_id: "demo-note-3", board_owner_id: DEMO_USER.user_id, author_id: "demo-riley",
      author_name: "Riley Chen", message: "Thanks for making high school feel a little smaller and a lot kinder.",
      color: "blue", created_at: "2026-06-09T15:00:00.000Z"
    }
  ],
  photos: [
    {
      photo_id: "demo-board-photo-1", board_owner_id: DEMO_USER.user_id, author_id: "demo-jordan",
      author_name: "Jordan Brooks", storage_path: "demo/reunion-photo.svg",
      back_note: "Proof we all came back. Reunion, 2016.", created_at: "2026-06-08T15:00:00.000Z"
    }
  ]
};

function getDemoBoard(userId) {
  const member = DEMO_MEMBERS.find((item) => item.user_id === userId) || DEMO_USER;
  if (userId === DEMO_USER.user_id) return DEMO_BOARD;
  return {
    board_owner: { user_id: member.user_id, name: member.name, picture: member.picture },
    postits: DEMO_BOARD.postits.map((postit, index) => ({
      ...postit,
      postit_id: `${postit.postit_id}-${userId}`,
      board_owner_id: member.user_id,
      message: [
        `You made senior year better, ${member.name.split(" ")[0]}. Never change.`,
        "Best study buddy and worst influence on the vending machine budget.",
        "Let's actually keep in touch this time!"
      ][index]
    })),
    photos: DEMO_BOARD.photos.map((photo) => ({
      ...photo,
      photo_id: `${photo.photo_id}-${userId}`,
      board_owner_id: member.user_id
    }))
  };
}

function mockResponse(config, data, status = 200) {
  return Promise.resolve({ data, status, statusText: "OK", headers: {}, config, request: {} });
}

function sampleImageSvg(path) {
  const palettes = [
    ["#fbcfe8", "#a855f7"], ["#bfdbfe", "#2563eb"], ["#fef08a", "#c2410c"], ["#bbf7d0", "#15803d"]
  ];
  const index = Math.abs(path.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0)) % palettes.length;
  const [paper, ink] = palettes[index];
  const label = path.split("/").pop().replace(/[-_]/g, " ").replace(/\.[^.]+$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 650"><rect width="900" height="650" fill="${paper}"/><path d="M0 510 Q220 430 440 520 T900 490 V650 H0Z" fill="${ink}" opacity=".17"/><rect x="62" y="58" width="776" height="534" fill="none" stroke="#1a1a1a" stroke-width="5"/><circle cx="450" cy="270" r="112" fill="#fff" opacity=".45"/><path d="M330 398l90-100 78 76 56-56 105 111H330z" fill="${ink}" opacity=".76"/><text x="450" y="535" text-anchor="middle" font-family="monospace" font-size="30" fill="#1a1a1a">${label.slice(0, 34)}</text><text x="450" y="100" text-anchor="middle" font-family="monospace" font-size="18" fill="#1a1a1a">LINCOLN HIGH · 2006</text></svg>`;
}

export function demoPreviewAdapter(config) {
  const rawUrl = config.url || "";
  const pathname = rawUrl.startsWith("http") ? new URL(rawUrl).pathname : rawUrl;
  const path = decodeURIComponent(pathname.replace(/^\/api/, "").split("?")[0]);
  const method = (config.method || "get").toLowerCase();
  const profileMatch = path.match(/^\/profiles\/([^/]+)$/);
  const isOwnProfile = path === "/profiles/me";
  const boardMatch = path.match(/^\/boards\/([^/]+)$/);
  const fileMatch = path.match(/^\/files\/(.+)$/);

  if (method === "put" && isOwnProfile) {
    try {
      const profile = { ...getDemoProfile(DEMO_USER.user_id), ...(config.data ? JSON.parse(config.data) : {}) };
      delete profile.graduation_year;
      localStorage.setItem(DEMO_PROFILE_STORAGE_KEY, JSON.stringify(profile));
      return mockResponse(config, profile);
    } catch {
      return Promise.reject({ config, message: "Could not save the demo profile." });
    }
  }
  if (method !== "get") {
    return Promise.reject({
      config,
      response: { status: 403, data: { detail: "Guest preview is read-only." } },
      message: "Guest preview is read-only."
    });
  }
  if (fileMatch) {
    return mockResponse(config, new Blob([sampleImageSvg(fileMatch[1])], { type: "image/svg+xml" }));
  }
  if (path === "/auth/me") return mockResponse(config, DEMO_USER);
  if (path === "/classes") return mockResponse(config, [DEMO_CLASS]);
  if (path === `/classes/${DEMO_CLASS.class_id}`) return mockResponse(config, DEMO_CLASS);
  if (path === `/classes/${DEMO_CLASS.class_id}/members`) return mockResponse(config, DEMO_MEMBERS);
  if (path === `/classes/${DEMO_CLASS.class_id}/capsule`) return mockResponse(config, DEMO_CAPSULE_ITEMS);
  if (path === `/classes/${DEMO_CLASS.class_id}/quotes`) return mockResponse(config, DEMO_QUOTES);
  if (path === `/classes/${DEMO_CLASS.class_id}/quotes/mine`) return mockResponse(config, null);
  if (profileMatch) {
    const member = DEMO_MEMBERS.find((item) => item.user_id === profileMatch[1]) || DEMO_USER;
    return mockResponse(config, {
      user: member,
      profile: getDemoProfile(member.user_id),
      senior_quotes: DEMO_QUOTES.filter((quote) => quote.user_id === member.user_id),
      shared_classes: [DEMO_CLASS.class_id]
    });
  }
  if (boardMatch) return mockResponse(config, getDemoBoard(boardMatch[1]));
  if (/^\/reports\//.test(path)) {
    return mockResponse(config, { report_count: 0, user_has_reported: false, reporters: [] });
  }
  return mockResponse(config, {});
}
