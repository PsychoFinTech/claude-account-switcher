// Claude Account Switcher - Background Service Worker
// Robust cookie + localStorage session management

const STORAGE_KEY = "claude_profiles";
const ACTIVE_KEY = "active_profile";

// All domains we need to capture cookies from for a full Claude session
const COOKIE_DOMAINS = [
  "claude.ai",
  ".claude.ai",
  "www.claude.ai",
  "accounts.anthropic.com",
  ".anthropic.com",
];

// ============================================================
//  COOKIE CAPTURE — grab everything from all Claude-related domains
// ============================================================
async function captureAllCookies() {
  const allCookies = [];
  const seen = new Set();

  for (const domain of COOKIE_DOMAINS) {
    try {
      const cookies = await chrome.cookies.getAll({ domain });
      for (const c of cookies) {
        const key = `${c.name}|${c.domain}|${c.path}`;
        if (!seen.has(key)) {
          seen.add(key);
          allCookies.push({
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: c.path,
            secure: c.secure,
            httpOnly: c.httpOnly,
            sameSite: c.sameSite,
            expirationDate: c.expirationDate,
            storeId: c.storeId,
          });
        }
      }
    } catch (e) {
      console.warn(`Cookie capture failed for ${domain}:`, e);
    }
  }

  // Also grab by URL to catch any we missed
  for (const url of ["https://claude.ai", "https://claude.ai/api", "https://accounts.anthropic.com"]) {
    try {
      const cookies = await chrome.cookies.getAll({ url });
      for (const c of cookies) {
        const key = `${c.name}|${c.domain}|${c.path}`;
        if (!seen.has(key)) {
          seen.add(key);
          allCookies.push({
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: c.path,
            secure: c.secure,
            httpOnly: c.httpOnly,
            sameSite: c.sameSite,
            expirationDate: c.expirationDate,
            storeId: c.storeId,
          });
        }
      }
    } catch (e) {
      console.warn(`Cookie URL capture failed for ${url}:`, e);
    }
  }

  return allCookies;
}

// ============================================================
//  COOKIE CLEAR — remove all Claude-related cookies
// ============================================================
async function clearAllCookies() {
  const cookies = await captureAllCookies();
  const results = [];

  for (const c of cookies) {
    const domain = c.domain.replace(/^\./, "");
    const url = `https://${domain}${c.path}`;
    try {
      await chrome.cookies.remove({ url, name: c.name });
      results.push({ name: c.name, success: true });
    } catch (e) {
      results.push({ name: c.name, success: false, error: e.message });
    }
  }

  return results;
}

// ============================================================
//  COOKIE RESTORE — set all cookies from a saved snapshot
// ============================================================
async function restoreAllCookies(cookieList) {
  let restored = 0;
  let failed = 0;

  for (const c of cookieList) {
    const domain = c.domain.replace(/^\./, "");
    const url = `https://${domain}${c.path}`;

    const details = {
      url,
      name: c.name,
      value: c.value,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite || "unspecified",
    };

    // Set domain only for domain cookies (starting with dot)
    if (c.domain.startsWith(".")) {
      details.domain = c.domain;
    }

    // Set expiration — if expired or missing, set it to 1 year from now
    if (c.expirationDate) {
      const now = Date.now() / 1000;
      if (c.expirationDate > now) {
        details.expirationDate = c.expirationDate;
      } else {
        // Cookie was expired — extend it
        details.expirationDate = now + 365 * 24 * 60 * 60;
      }
    }

    try {
      await chrome.cookies.set(details);
      restored++;
    } catch (e) {
      console.warn(`Failed to restore cookie "${c.name}" for ${domain}:`, e);
      failed++;

      // Retry without domain field (let Chrome figure it out)
      try {
        delete details.domain;
        await chrome.cookies.set(details);
        restored++;
        failed--;
      } catch (e2) {
        console.warn(`Retry also failed for "${c.name}":`, e2);
      }
    }
  }

  console.log(`Cookies restored: ${restored}, failed: ${failed}`);
  return { restored, failed };
}

// ============================================================
//  LOCAL STORAGE CAPTURE — via content script
// ============================================================
async function captureLocalStorage() {
  try {
    const tabs = await chrome.tabs.query({ url: "https://claude.ai/*" });
    if (tabs.length === 0) return null;

    const results = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: () => {
        const data = {};
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          data[key] = localStorage.getItem(key);
        }
        return data;
      }
    });

    return results?.[0]?.result || null;
  } catch (e) {
    console.warn("localStorage capture failed:", e);
    return null;
  }
}

async function restoreLocalStorage(data) {
  if (!data) return;

  try {
    const tabs = await chrome.tabs.query({ url: "https://claude.ai/*" });
    if (tabs.length === 0) return;

    await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: (storageData) => {
        localStorage.clear();
        for (const [key, value] of Object.entries(storageData)) {
          localStorage.setItem(key, value);
        }
      },
      args: [data]
    });
  } catch (e) {
    console.warn("localStorage restore failed:", e);
  }
}

// ============================================================
//  MESSAGE HANDLER
// ============================================================
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch(err => {
    console.error("Message handler error:", err);
    sendResponse({ success: false, error: err.message });
  });
  return true;
});

async function handleMessage(message) {
  switch (message.action) {

    case "getProfiles":
      return await getProfiles();

    // ---- SAVE current session as a new profile ----
    case "saveCurrentAsProfile": {
      const cookies = await captureAllCookies();

      if (cookies.length === 0) {
        return { success: false, error: "No Claude session found. Log into claude.ai first." };
      }

      // Also capture localStorage from any open Claude tab
      const localStorageData = await captureLocalStorage();

      const profiles = await getProfiles();

      // Check for duplicate name
      const exists = profiles.find(p => p.name.toLowerCase() === message.name.toLowerCase());
      if (exists) {
        return { success: false, error: `Profile "${message.name}" already exists. Use a different name.` };
      }

      const newProfile = {
        id: Date.now().toString(),
        name: message.name,
        cookies: cookies,
        localStorage: localStorageData,
        cookieCount: cookies.length,
        savedAt: new Date().toISOString(),
        color: message.color || getRandomColor(),
      };

      profiles.push(newProfile);
      await chrome.storage.local.set({ [STORAGE_KEY]: profiles });
      await chrome.storage.local.set({ [ACTIVE_KEY]: newProfile.id });

      return {
        success: true,
        profile: newProfile,
        cookiesCaptured: cookies.length,
      };
    }

    // ---- SWITCH to a saved profile ----
    case "switchProfile": {
      const profiles = await getProfiles();
      const target = profiles.find(p => p.id === message.profileId);

      if (!target) {
        return { success: false, error: "Profile not found." };
      }

      // Step 1: Clear all Claude cookies
      await clearAllCookies();

      // Step 2: Wait a moment for cookies to clear
      await sleep(100);

      // Step 3: Restore saved cookies
      const result = await restoreAllCookies(target.cookies);

      // Step 4: Set active profile
      await chrome.storage.local.set({ [ACTIVE_KEY]: target.id });

      // Step 5: Wait for cookies to be set
      await sleep(200);

      // Step 6: Open / navigate Claude tab
      const tabs = await chrome.tabs.query({ url: "https://claude.ai/*" });

      if (tabs.length > 0) {
        // Navigate first tab to Claude (fresh load with new cookies)
        for (const tab of tabs) {
          await chrome.tabs.update(tab.id, { url: "https://claude.ai/new" });
        }
        // Focus it
        await chrome.tabs.update(tabs[0].id, { active: true });
        await chrome.windows.update(tabs[0].windowId, { focused: true });

        // Restore localStorage after page starts loading
        if (target.localStorage) {
          setTimeout(() => restoreLocalStorage(target.localStorage), 2000);
        }
      } else {
        // Open brand new tab
        const newTab = await chrome.tabs.create({ url: "https://claude.ai/new", active: true });

        // Restore localStorage after page loads
        if (target.localStorage) {
          setTimeout(() => restoreLocalStorage(target.localStorage), 3000);
        }
      }

      return {
        success: true,
        cookiesRestored: result.restored,
        cookiesFailed: result.failed,
      };
    }

    // ---- UPDATE an existing profile's cookies ----
    case "updateProfile": {
      const profiles = await getProfiles();
      const idx = profiles.findIndex(p => p.id === message.profileId);

      if (idx === -1) {
        return { success: false, error: "Profile not found." };
      }

      const cookies = await captureAllCookies();
      if (cookies.length === 0) {
        return { success: false, error: "No Claude session found. Log in first." };
      }

      const localStorageData = await captureLocalStorage();

      profiles[idx].cookies = cookies;
      profiles[idx].localStorage = localStorageData;
      profiles[idx].cookieCount = cookies.length;
      profiles[idx].savedAt = new Date().toISOString();

      await chrome.storage.local.set({ [STORAGE_KEY]: profiles });
      return { success: true, cookiesCaptured: cookies.length };
    }

    // ---- DELETE a profile ----
    case "deleteProfile": {
      let profiles = await getProfiles();
      profiles = profiles.filter(p => p.id !== message.profileId);
      await chrome.storage.local.set({ [STORAGE_KEY]: profiles });

      const result = await chrome.storage.local.get(ACTIVE_KEY);
      if (result[ACTIVE_KEY] === message.profileId) {
        await chrome.storage.local.remove(ACTIVE_KEY);
      }

      return { success: true };
    }

    // ---- RENAME a profile ----
    case "renameProfile": {
      const profiles = await getProfiles();
      const idx = profiles.findIndex(p => p.id === message.profileId);

      if (idx === -1) {
        return { success: false, error: "Profile not found." };
      }

      profiles[idx].name = message.name;
      if (message.color) profiles[idx].color = message.color;

      await chrome.storage.local.set({ [STORAGE_KEY]: profiles });
      return { success: true };
    }

    // ---- GET active profile ID ----
    case "getActiveProfile": {
      const result = await chrome.storage.local.get(ACTIVE_KEY);
      return { activeId: result[ACTIVE_KEY] || null };
    }

    // ---- LOGOUT — clear session ----
    case "logoutCurrent": {
      await clearAllCookies();
      await chrome.storage.local.remove(ACTIVE_KEY);

      const tabs = await chrome.tabs.query({ url: "https://claude.ai/*" });
      for (const tab of tabs) {
        await chrome.tabs.update(tab.id, { url: "https://claude.ai/login" });
      }

      return { success: true };
    }

    default:
      return { success: false, error: "Unknown action." };
  }
}

// ============================================================
//  HELPERS
// ============================================================

async function getProfiles() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || [];
}

function getRandomColor() {
  const colors = [
    "#6C63FF", "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4",
    "#FFEAA7", "#DDA0DD", "#98D8C8", "#F7DC6F", "#BB8FCE",
    "#85C1E9", "#F0B27A", "#82E0AA", "#F1948A", "#AED6F1"
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
