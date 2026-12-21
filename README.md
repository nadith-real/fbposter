# GroupShare — Facebook Group Publisher

A Chrome Manifest V3 extension for preparing one post and opening a set of selected Facebook groups. It keeps your content and group list in local Chrome storage and gives you a reminder and copy button on each group page.

## Install locally
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select this repository folder.
4. Open the GroupShare extension, enter post content, and add group URLs such as `https://www.facebook.com/groups/your-group`.
5. Choose **Scan** to open Facebook’s joined groups page. GroupShare scrolls through the loaded list, collects group links, and saves any newly found groups to your list. You can also add a group URL manually.
6. Select the groups to visit and choose **Open selected groups**.

The post text is copied to your clipboard and the groups open in background tabs. On each group page, use the GroupShare card or paste into Facebook’s post composer, review the post, and submit it yourself. Scanning depends on Facebook rendering the joined-group links in the page; verify the group list after scanning. This deliberately avoids unattended posting, which can be unreliable and may violate group or platform rules. The extension does not send your content to a third-party service.

## Permissions
- `storage`: save your group list and draft locally.
- `tabs`: open the selected Facebook group pages.
- `clipboardWrite`: copy the draft for manual pasting.
- Facebook group page access: show the on-page reminder and copy button.
