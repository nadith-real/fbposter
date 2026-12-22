# GroupShare — Facebook Group Publisher

A Chrome Manifest V3 extension for preparing one post and opening a set of selected Facebook groups. It keeps your content and group list in local Chrome storage and gives you a card on each group page with a copy button and one-click composer fill.

## Install locally
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select this repository folder.
4. Open the GroupShare extension, enter post content, and add group URLs such as `https://www.facebook.com/groups/your-group`.
5. Choose **Scan** to open Facebook’s joined groups page. GroupShare scrolls through the loaded list, collects group links, and saves any newly found groups to your list — it keeps scrolling until it reaches Facebook’s “All groups you've joined (N)” count, and stops after three scrolls that load nothing new. Facebook’s own pages (`feed`, `discover`, `joins`, …) are never added. You can also add a group URL manually.
6. Select the groups to visit and choose **Open selected groups**. On each group page, use the GroupShare card: **Copy post text**, or **Fill composer** to open Facebook's post composer and insert your draft so you only review and press Post. To have every group tab fill its composer as it opens, enable **Auto-fill composer when a group opens** in the popup (off by default).

The post text is copied to your clipboard and the groups open in background tabs. On each group page, use the GroupShare card to copy the text or fill Facebook's post composer automatically, then review the post and submit it yourself. The extension never presses Post. Scanning depends on Facebook rendering the joined-group links in the page; verify the group list after scanning. This deliberately avoids unattended posting, which can be unreliable and may violate group or platform rules. The extension does not send your content to a third-party service.

## Permissions
- `storage`: save your group list, draft, and auto-fill preference locally.
- `tabs`: open the selected Facebook group pages.
- `clipboardWrite`: copy the draft for manual pasting.
- Facebook group page access: show the on-page reminder and copy button.
