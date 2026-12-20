# Gravel — rock-alien engineer desktop buddy

**Gravel** is a five-legged stone alien engineer who lives on your desktop as a pet.
Gravel wanders along the bottom of your screen, idles and hums, and talks in comic speech bubbles.

- **Click Gravel** to open a chat bubble. Your message goes to Claude, and the answer comes back in
  Gravel's voice ("Is good, question?") with music-note "translation".
- **Drag Gravel** anywhere. Let go and Gravel falls back down to the bottom of the screen.
- **⚙ in the chat console** (or the `AUTO · AUTO` tag) picks the **agent** (Claude model: fable, opus, sonnet, haiku) and **level** (effort: low → max). `auto` uses your Claude Code default. Your choice is remembered.
- **Right-click Gravel** (or click 🪨 in the menu bar) for: talk, encouragement, new conversation, sit still, hide, quit.
- Clicks pass through everything around Gravel, so it never blocks your work.

- **Uses your Claude subscription, not the paid API.** Messages go through the
  Claude Code command-line tool (`claude -p`), which runs on your Claude Pro/Max login.
  The app removes `ANTHROPIC_API_KEY` from its environment so you aren't billed for API use.
- **Remembers the conversation** until you press ↺ (new conversation).
- **Words of great encouragement** pop up every 4–9 minutes (or press ✦).
- Say things like *"it's working"*, *"it works"*, *"fixed it"*, *"tests passed"* → **AMAZE AMAZE AMAZE!**

## First-time setup

1. Sign the Claude CLI in to your Claude account (once):
   ```bash
   claude
   ```
   then type `/login` inside it, pick your Claude account, and quit with `/exit`.
2. Install and start:
   ```bash
   npm install
   npm start
   ```

**Sleep.** After 30 minutes without chatting (10 late at night), or when you pick right-click → Sleep, Gravel gets tired and asks you to keep watch. While he sleeps he turns to stone: legs tucked, crystals glowing slowly, low notes drifting up, sometimes a blueprint dream. If you keep watch, 🪨👁 shows in the menu bar; if your Mac goes idle he half-wakes to look for you. Click him (or press Ctrl+Option+G) to wake him. He wakes up happy, even if you stepped away. He only grumbles if you told him "Not now".

Change Gravel's size (small, normal, big, huge) from the ⚙ panel's SIZE row or right-click → Size. Your choice is remembered.

`Ctrl+Option+G` opens the chat from anywhere (press again to hide Gravel). Gravel has no Dock icon; quit from the right-click menu or the 🪨 menu-bar icon.

## Tweaking

- Gravel's personality: `PERSONA` in `main.js`
- Encouragement lines, timing, and the "amaze" trigger words: top of `renderer/app.js`
- Walking speed and window size: top of `main.js`
- Looks: `renderer/style.css`; the character is the SVG in `renderer/index.html`

Note: Claude subscription plans have usage limits, and Gravel's chats count toward them.
