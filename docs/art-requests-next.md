# 下一批 C 版圖需求：家具、更大的房屋、寬版對戰背景、守門人（2026-11-28）

> 給協調端用 Google Flow 產圖。風格一律跟 C 版小鎮和小屋（`art-source/scenes/house-hut.png`）一樣：明亮可愛像素風、細而不黑的描邊、光從左上、白天。
> **所有圖都不要有文字、介面、浮水印、人物。**
> 交檔：用 5299 接收器傳到 `art-source/` 底下指定資料夾（只收 PNG、最大 20 MB、同名不覆蓋）。每項可給 -a／-b 兩版，我會逐張看內容再改名（第 1 章有檔名和內容對不上的情形）。
> 圖到之前遊戲照常能玩：缺圖的家具用舊版圖、大房子先用小屋房間、對戰用 4:3 背景裁切、守門人用鏡像版。所以哪一批先到都可以。
> 第 2 章的圖（地圖、背景、怪物、學校的鐘、豐收籃）另外列在 docs/art-requests-chapter2.md，這份不重複。

建議優先順序：① 守門人（目前最明顯的瑕疵）② 4 件還沒有 C 版的商店家具 ③ 木屋房間 ④ 寬版對戰背景 ⑤ 石屋、莊園房間。

---

## 1. 字原守門人：重畫成「面向左邊」（1 張）
| 項目 | 規格 |
|---|---|
| 檔名 | `monsters/gatekeeper.png`（舊檔會先改名成 `gatekeeper-old.png`，接收器不會覆蓋同名檔） |
| 為什麼 | 現在這張原圖面向右，遊戲把它左右翻轉，結果身邊漂浮的字母也變成鏡像字（看得出來是反的） |
| 尺寸 | 1376×768，純洋紅底 `#ff00ff`，身體不能沾到洋紅 |
| 內容 | **一排 3 個姿勢**由左到右：待機、攻擊（往左撲、舉起鑰匙杖）、受傷（往後仰、閉眼）；**三個姿勢都面向左** |
| 外觀 | 跟現在一樣：藍色連帽長袍、灰色石臉、發光綠眼、金色大鑰匙杖；比一般怪物大一號 |
| 漂浮字母 | 可以保留，但要是**正的字母**（A、B、C、Y 這類左右對稱的最好）；做不到就改成漂浮的發光小石塊或符號 |

**提示詞**：
> Pixel art sprite sheet of a cute but mysterious stone gatekeeper boss in a blue hooded robe with gold trim, grey stone face with glowing green eyes, holding a big golden key staff, with a few glowing floating letters A, B, C, Y around it. Three poses in one row from left to right: idle, attacking (lunging to the LEFT with the key staff raised), hurt (leaning back with eyes closed). The character faces LEFT in all three poses. Flat solid magenta background #ff00ff, no shadows on the background, thin dark-brown outline, bright cute colours, not scary. 1376x768. No other text.

---

## 2. 還沒有 C 版的商店家具（4 件）
目前 C 版家具 24 件，商店 15 件裡有 9 件已對上（稻草床、木板桌、凳子、書架、壁爐、編織地毯、蕨類盆栽、燭台、地圖桌）。缺下面 4 件：

| 檔名 | 家具 | 佔格（寬×深） | 稀有度 |
|---|---|---|---|
| `furniture/knight_armour_stand.png` | 騎士盔甲架：木架上掛一套亮銀色小盔甲和盾 | 1×1 | 稀有 |
| `furniture/crystal_lamp.png` | 水晶燈：木底座上一顆發淡藍光的水晶 | 1×1 | 稀有 |
| `furniture/moon_banner.png` | 月亮旗：深藍布旗上有金色彎月和星星（掛在小木架上） | 1×1 | 限定 |
| `furniture/dragon_egg_display.png` | 龍蛋展示台：小石台上一顆有花紋的綠色龍蛋，旁邊有軟墊 | 1×1 | 限定 |

- 規格跟現有 C 版家具一樣：**一張圖一件**、純洋紅底 `#ff00ff`、俯視 3/4、光從左上、約 300–600 像素見方即可（工具會去背、整數縮小）。
- 「限定」兩件可以多一點亮點（小光點、金邊），但不要太花，放進小屋要和其他家具協調。

**提示詞（範例：水晶燈）**：
> A single piece of cute pixel art furniture for a cozy farming-game house: a small wooden stand holding a softly glowing pale-blue crystal lamp. Top-down 3/4 view, light from the top left, thin soft outline, bright warm colours. Flat solid magenta background #ff00ff, nothing else in the picture. No text.
>
> （其他三件把描述換成表格裡的內容即可。）

---

## 3. 更大的房屋房間（3 張）
房屋有 4 級，目前只有第 1 級「小屋」有 C 版房間。另外三級：

| 檔名 | 房屋 | 地板格數（寬×深） | 建議尺寸 | 感覺 |
|---|---|---|---|---|
| `scenes/house-wooden.png` | 木屋（第 2 級） | 12×8 | 1376×1024 | 比小屋大、溫暖的木牆木地板、兩扇窗、一個門 |
| `scenes/house-stone.png` | 石屋（第 3 級） | 16×10 | 1600×1120 | 石牆加木樑、石磚或木地板、大窗、一個拱門 |
| `scenes/house-manor.png` | 莊園（第 4 級） | 22×14 | 1920×1344 | 寬敞、淺色牆、高窗、拼花木地板、牆上有柱子，像小貴族的客廳 |

共同規格（看 `house-hut.png` 當範例）：
- 俯視 3/4，看到**後牆和左右兩面牆的上緣**，前方開放（沒有前牆）。
- **地板是一塊空的長方形**，上面**不要放任何家具**（家具是玩家自己擺的）；地板的格子數照表格（每格大約寬 4：深 3），格線不用畫，但地板紋路（木板、石磚）要整齊，方便對格。
- 牆上可以有窗、門、壁燈這類**固定裝飾**，但不要擋到地板。
- 門在後牆或前方中間都可以，請在回傳時說一下門在哪裡（我會設定成不能擺家具）。

**提示詞（範例：木屋）**：
> Top-down 3/4 view pixel art of an empty cozy wooden house interior, seen from the front with no front wall: warm log walls on the back, left and right, two windows with sunlight, a wooden door in the back wall, and a large EMPTY rectangular wooden plank floor with no furniture at all. Bright cheerful farming-game pixel art, light from the top left, thin soft outlines. No people, no text, no UI. 1376x1024.
>
> （石屋、莊園把牆和地板的描述換成表格裡的內容、尺寸換成表格的尺寸。）

---

## 4. 寬版對戰背景（每張關卡背景各一張寬版）
橫式畫面很寬，現在用 4:3 的背景裁中間一條，左右會被切掉、上下也不夠高。寬版可以讓戰場完整。

| 檔名 | 對應的現有背景 |
|---|---|
| `scenes/battle-meadow-wide.png` | 草地（第 1 章 1-1 到 1-4、一般對戰） |
| `scenes/battle-market-wide.png` | 早市（1-5、1-6） |
| `scenes/battle-gate-wide.png` | 鎮門口（第 1 章頭目） |
| `scenes/battle-schoolyard-wide.png` | 操場（第 2 章；原圖還沒產，可一起做） |
| `scenes/battle-library-wide.png` | 圖書館（第 2 章） |
| `scenes/battle-clocktower-wide.png` | 鐘樓（第 2 章頭目） |

- 尺寸 **1920×580**，側面視角。
- 分層：**上面 1/4 遠景**（天空、山、遠處建築）、**中間是場景主體**、**下面 1/3 是平坦地面**（雙方角色站在這裡，左右兩邊各站一個，所以地面左右兩端都要平、不要有東西擋）。
- 下面 1/3 的上緣附近會放題目框，所以重要的東西（招牌、大門、鐘）放在**高度 150–380 之間**。
- 最好跟同名的 4:3 版是同一個地方（同樣的建築、配色），寬版只是視野更寬。

**提示詞（範例：草地）**：
> Wide side-view pixel art battle background, 1920x580: a sunny cute meadow with rolling hills and fluffy clouds in the top quarter, trees, flowers and a little fence in the middle, and a wide flat grassy dirt ground across the bottom third, completely flat and clear at both the left and right ends where two characters will stand facing each other. Bright cheerful pixel art, thin soft outlines, light from the top left. No text, no UI, no people.
>
> （其他背景把場景描述換成上表對應的地方即可。）

---

## 5. 交檔後我這邊會做
- 守門人：放進 `art-source/monsters/` 後跑 `npm run art:monsters-c`，把它從「需要翻轉」名單拿掉，字母就是正的。
- 家具：跑 C 版家具匯入，對上商店的 4 件；商店和小屋立刻用新圖。
- 房間：每間量地板格位、畫不能擺的位置（門口），設定成對應等級的房屋；房屋升級時換房間。
- 寬版背景：橫式畫面改用寬版（直式仍用 4:3 版）。
