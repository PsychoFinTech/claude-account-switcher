// Content script for Claude Account Switcher
// Runs on claude.ai pages to help with localStorage capture/restore

// Listen for messages from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "getLocalStorage") {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      data[key] = localStorage.getItem(key);
    }
    sendResponse({ success: true, data });
  }

  if (message.action === "setLocalStorage") {
    try {
      localStorage.clear();
      for (const [key, value] of Object.entries(message.data)) {
        localStorage.setItem(key, value);
      }
      sendResponse({ success: true });
    } catch (e) {
      sendResponse({ success: false, error: e.message });
    }
  }

  return true;
});
