// Claude Account Switcher - Popup Logic

document.addEventListener("DOMContentLoaded", init);

let selectedColor = "#D4A574";

async function init() {
  bindEvents();
  await loadProfiles();
}

// ---- Event Bindings ----

function bindEvents() {
  // Add button
  document.getElementById("btn-add").addEventListener("click", () => {
    document.getElementById("modal-add").classList.remove("hidden");
    const input = document.getElementById("profile-name");
    input.value = "";
    input.focus();
  });

  // Modal cancel
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.querySelector(".modal-backdrop").addEventListener("click", closeModal);

  // Modal save
  document.getElementById("btn-save").addEventListener("click", saveProfile);

  // Enter key in input
  document.getElementById("profile-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") saveProfile();
    if (e.key === "Escape") closeModal();
  });

  // Color picker
  document.getElementById("color-options").addEventListener("click", (e) => {
    const dot = e.target.closest(".color-dot");
    if (!dot) return;
    document.querySelectorAll(".color-dot").forEach(d => d.classList.remove("active"));
    dot.classList.add("active");
    selectedColor = dot.dataset.color;
  });

  // Logout button
  document.getElementById("btn-logout").addEventListener("click", async () => {
    const resp = await sendMessage({ action: "logoutCurrent" });
    if (resp.success) {
      showToast("Logged out successfully", "success");
      await loadProfiles();
    }
  });
}

function closeModal() {
  document.getElementById("modal-add").classList.add("hidden");
}

// ---- Profile Management ----

async function saveProfile() {
  const nameInput = document.getElementById("profile-name");
  const name = nameInput.value.trim();

  if (!name) {
    nameInput.focus();
    nameInput.style.borderColor = "var(--danger)";
    setTimeout(() => nameInput.style.borderColor = "", 1500);
    return;
  }

  const btn = document.getElementById("btn-save");
  btn.disabled = true;
  btn.textContent = "Capturing session...";

  const resp = await sendMessage({
    action: "saveCurrentAsProfile",
    name: name,
    color: selectedColor
  });

  btn.disabled = false;
  btn.textContent = "Save Profile";

  if (resp.success) {
    closeModal();
    const count = resp.cookiesCaptured || 0;
    showToast(`✓ "${name}" saved (${count} cookies captured)`, "success");
    await loadProfiles();
  } else {
    showToast(resp.error || "Failed to save", "error");
  }
}

async function loadProfiles() {
  const [profilesResp, activeResp] = await Promise.all([
    sendMessage({ action: "getProfiles" }),
    sendMessage({ action: "getActiveProfile" })
  ]);

  const profiles = profilesResp || [];
  const activeId = activeResp?.activeId;

  const listEl = document.getElementById("profiles-list");
  const emptyEl = document.getElementById("empty-state");
  const sectionEl = document.getElementById("profiles-section");

  if (profiles.length === 0) {
    sectionEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
    return;
  }

  sectionEl.classList.remove("hidden");
  emptyEl.classList.add("hidden");

  listEl.innerHTML = profiles.map(p => renderProfileCard(p, p.id === activeId)).join("");

  // Bind card events
  listEl.querySelectorAll(".profile-card").forEach(card => {
    const id = card.dataset.id;

    // Click to switch
    card.addEventListener("click", async (e) => {
      if (e.target.closest(".btn-action")) return;
      
      // If already active, just open Claude
      if (card.classList.contains("active")) {
        chrome.tabs.create({ url: "https://claude.ai/new", active: true });
        setTimeout(() => window.close(), 200);
        return;
      }

      // Show switching state
      card.classList.add("switching");
      
      // Disable all other cards
      listEl.querySelectorAll(".profile-card").forEach(c => {
        c.style.pointerEvents = "none";
        c.style.opacity = c === card ? "1" : "0.4";
      });

      showToast("Switching account...", "success");

      const resp = await sendMessage({ action: "switchProfile", profileId: id });

      if (resp.success) {
        // Close popup so user sees Claude opening
        setTimeout(() => window.close(), 400);
      } else {
        card.classList.remove("switching");
        listEl.querySelectorAll(".profile-card").forEach(c => {
          c.style.pointerEvents = "";
          c.style.opacity = "";
        });
        showToast(resp.error || "Failed to switch", "error");
      }
    });

    // Update session button
    card.querySelector(".btn-update")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const btn = e.target.closest(".btn-action");
      btn.style.animation = "spin-icon 600ms ease-in-out";
      
      const resp = await sendMessage({ action: "updateProfile", profileId: id });
      
      setTimeout(() => btn.style.animation = "", 600);
      
      if (resp.success) {
        const count = resp.cookiesCaptured || 0;
        showToast(`✓ Session refreshed (${count} cookies)`, "success");
        await loadProfiles();
      } else {
        showToast(resp.error || "Update failed", "error");
      }
    });

    // Delete button
    card.querySelector(".btn-delete")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const profile = profiles.find(p => p.id === id);
      showConfirm(`Delete <strong>${escapeHtml(profile.name)}</strong>?`, async () => {
        const resp = await sendMessage({ action: "deleteProfile", profileId: id });
        if (resp.success) {
          showToast("Profile deleted", "success");
          await loadProfiles();
        }
      });
    });
  });
}

function renderProfileCard(profile, isActive) {
  const initials = getInitials(profile.name);
  const savedDate = formatDate(profile.savedAt);
  const color = profile.color || "#D4A574";
  const cookieCount = profile.cookieCount || "?";

  return `
    <div class="profile-card ${isActive ? 'active' : ''}" data-id="${profile.id}" style="--card-accent: ${color}">
      <div class="profile-avatar" style="--avatar-bg: ${color}">${initials}</div>
      <div class="profile-info">
        <div class="profile-name">${escapeHtml(profile.name)}</div>
        <div class="profile-meta">${cookieCount} cookies · ${savedDate}</div>
      </div>
      ${isActive ? '<span class="profile-status">Active</span>' : ''}
      <div class="profile-actions">
        <button class="btn-action btn-update" title="Refresh session cookies">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <polyline points="23 4 23 10 17 10"/>
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
          </svg>
        </button>
        <button class="btn-action btn-delete" title="Delete profile">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    </div>
  `;
}

// ---- Confirm Dialog ----

function showConfirm(message, onConfirm) {
  const existing = document.querySelector(".confirm-overlay");
  if (existing) existing.remove();

  const overlay = document.createElement("div");
  overlay.className = "confirm-overlay";
  overlay.innerHTML = `
    <div class="confirm-box">
      <p>${message}</p>
      <div class="confirm-actions">
        <button class="btn btn-secondary btn-confirm-cancel">Cancel</button>
        <button class="btn-confirm-delete">Delete</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  overlay.querySelector(".btn-confirm-cancel").addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
  overlay.querySelector(".btn-confirm-delete").addEventListener("click", () => {
    overlay.remove();
    onConfirm();
  });
}

// ---- Toast ----

let toastTimer;
function showToast(msg, type = "success") {
  const toast = document.getElementById("toast");
  const msgEl = document.getElementById("toast-msg");

  clearTimeout(toastTimer);

  msgEl.textContent = msg;
  toast.className = `toast ${type}`;

  // Force reflow for animation
  toast.offsetHeight;
  toast.classList.add("visible");

  toastTimer = setTimeout(() => {
    toast.classList.remove("visible");
    setTimeout(() => toast.classList.add("hidden"), 300);
  }, 2500);
}

// ---- Helpers ----

function getInitials(name) {
  return name
    .split(/\s+/)
    .map(w => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatDate(isoString) {
  if (!isoString) return "unknown";
  const d = new Date(isoString);
  const now = new Date();
  const diff = now - d;

  if (diff < 60000) return "just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;

  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function sendMessage(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (response) => {
      resolve(response || {});
    });
  });
}
