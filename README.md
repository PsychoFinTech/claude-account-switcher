# claude-account-switcher ( chromium browser : chrome ,edge ,brave )

Seamlessly switch between multiple Claude AI accounts with one click.

## Features

- **Multi-Account Management:** Easily store and switch between different Claude AI sessions.
- **One-Click Switch:** Quickly switch your active session from the extension popup.
- **Secure:** Uses native browser storage and cookie management to handle sessions securely.
- **Lightweight & Fast:** Built with modern Chrome Extension Manifest V3.

## Installation

### For Developers

1. Clone this repository:
   ```bash
   git clone https://github.com/PsychoFinTech/claude-account-switcher.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top right corner.
4. Click **Load unpacked** and select the cloned directory.

## Usage

### Adding Multiple Profiles

**Account 1:**
1. Go to `claude.ai` and log in with your first account.
2. Click the extension icon in the toolbar, then click the **+** button.
3. Name it (e.g., "Work"), pick a color, and click **Save Profile**.

**Account 2:**
4. In the extension, click **"Logout Current"** at the bottom (this clears the current session).
5. Claude will show the login page. Log in with your second account.
6. Click the extension icon, click **+**, name it (e.g., "Personal"), and click **Save**.

**Accounts 3, 4, 5, etc.:**
7. Repeat steps 4-6 for each additional account:
   - Click **Logout Current** → log in to the next account → click **+** → save.

### Switching Accounts
After all your profiles are saved, simply click any profile card in the extension. It will automatically swap the cookies and open Claude with that account.

## License

MIT License
