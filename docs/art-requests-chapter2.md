# 冒險第 2 章「上學去」：C 版圖需求（2026-11-28）

> 給協調端用 Google Flow 產圖。規格和第 1 章一樣（docs/art-requests-chapter1.md），風格跟 C 版小鎮一致：明亮可愛像素風、光從左上、白天晴天。
> **不要有文字、介面、浮水印、人物**（招牌上也不要寫字，用圖示就好）。
> 交檔：用 5299 接收器傳到 `art-source/scenes/`、`art-source/monsters/`；每項可給 -a／-b 兩版，我會逐張看內容再改名（第 1 章有檔名和內容對不上的情形，所以一定會逐張檢查）。
> 圖到之前遊戲已可玩：地圖用畫出來的路線、怪物用第 1 章的、頭目暫用石巨人。

## 1. 章節地圖（1 張）
| 項目 | 規格 |
|---|---|
| 檔名 | `scenes/chapter2-map.png` |
| 尺寸 | 1376×768（16:9），俯視 3/4 |
| 地點（依關卡順序） | 1 校門口、2 教室外走廊、3 圖書館、4 音樂教室、5 操場、6 校園花圃、7 鐘樓（頭目） |
| 構圖 | 一條路串起 7 個地點；**每個地點旁邊留一塊圓形空地**（直徑約 90 像素，和第 1 章地圖一樣），遊戲會把關卡圓圈放在空地上 |
| 其他 | 上方 60 像素放天空或樹冠（被標題列蓋住）；手機直式會左右拖曳，所以整張都要好看 |

**提示詞**：
> Top-down 3/4 view pixel art map of a cute bright fantasy village school campus, sunny day, light from the top left. A winding dirt path connects seven places in order: school gate, a corridor outside classrooms, a library, a music room, a sports field, a flower garden, and a tall clock tower. Next to each place there is a round empty dirt clearing about 90 pixels wide. Bright cheerful colours, thin soft outlines, matching a cozy farming-game style. No text, no letters, no UI, no people, no watermark. 1376x768.

## 2. 關卡對戰背景（2 張）
| 檔名 | 場景 | 用在 |
|---|---|---|
| `scenes/battle-schoolyard.png` | 校園操場：遠處教室大樓、樹、跑道，前方是平坦的泥土地 | 2-1、2-5、2-6 |
| `scenes/battle-library.png` | 圖書館裡：高書架、窗光、木地板 | 2-3、2-4 |
| `scenes/battle-clocktower.png` | 鐘樓前廣場：大鐘、石磚地（頭目） | 頭目 |

- 規格同 `battle-meadow.png`：1200×896（4:3），**下方三分之一是平坦地面**給雙方站位；重要的東西放在 y 360–650。
- 可以加產寬版 `-wide`（1920×580，上 1/4 遠景、中間場景、下 1/3 地面）。

**提示詞（操場）**：
> Side-view pixel art battle background of a cute bright school sports field, sunny day: a school building with big windows in the distance, trees, a running track, and a wide flat dirt ground across the bottom third where two characters will stand. Bright cheerful pixel art, thin soft outlines. No text, no UI, no people. 1200x896.

**提示詞（圖書館）**：
> Side-view pixel art battle background inside a cozy fantasy library: tall wooden bookshelves full of colourful books, sunlight through tall windows, a wide flat wooden floor across the bottom third where two characters will stand. Bright warm pixel art, thin soft outlines. No text, no UI, no people. 1200x896.

**提示詞（鐘樓）**：
> Side-view pixel art battle background in front of a tall stone clock tower with a big round clock face (no numbers), a plaza of stone tiles across the bottom third where two characters will stand, flags and flower pots. Bright pixel art, thin soft outlines, slightly dramatic sky. No text, no UI, no people. 1200x896.

## 3. 第 2 章怪物（6 隻＋頭目）
目前用第 1 章的怪物頂替；這一章的主題怪物：

| 檔名 | 怪物 | 關卡 |
|---|---|---|
| `monsters/chalkSprite.png` | 粉筆精靈：會飄的白色粉筆小精靈，灑出粉筆灰 | 2-1 |
| `monsters/eraserSlime.png` | 橡皮擦史萊姆：粉紅色橡皮擦做的史萊姆 | 2-2 |
| `monsters/pencilBird.png` | 鉛筆鳥：嘴巴是鉛筆尖的小鳥 | 2-3 |
| `monsters/schoolbagMimic.png` | 書包怪：會張嘴的書包，裡面是課本牙齒 | 2-4 |
| `monsters/abacusCrab.png` | 算盤蟹：殼是算盤的螃蟹 | 2-5 |
| `monsters/bellGolem.png` | 銅鐘石像：頭是小銅鐘的石像 | 2-6 |
| `monsters/clockkeeper.png` | 鐘樓守衛（頭目）：抱著大懷錶、披斗篷的鐘樓守衛，身邊漂浮著齒輪，比其他怪物大一號 | 頭目 |

- 規格同第 1 章：每張 1376×768、洋紅底 `#ff00ff`，**一排 3 個姿勢**（待機、攻擊、受傷），**面向左**，身體不能沾到洋紅；可愛不嚇人。
- 頭目身邊的齒輪不要用文字或數字（翻轉後會變鏡像）。

**提示詞（範例：粉筆精靈）**：
> Pixel art sprite sheet of a cute floating chalk sprite monster made of white chalk, with little chalk-dust sparkles, three poses in one row from left to right: idle, attacking (lunging to the left), hurt (leaning back with closed eyes). The monster faces LEFT in all poses. Flat solid magenta background #ff00ff, no shadows on the background, thin dark-brown outline, bright cute colours. 1376x768. No text.
>
> （其他怪物把第一句換成表格裡的描述即可。）

## 4. 章節獎勵家具
| 檔名 | 家具 |
|---|---|
| `furniture/school_bell.png` | 「學校的鐘」：小木架上掛著一個銅鐘（1×1 格），C 版家具風格，洋紅底 |
| `furniture/harvest_basket.png` | 第 1 章的「豐收籃」：裝滿蔬果的竹籃（1×1 格），C 版家具風格，洋紅底 |

## 收圖紀錄（2026-11-28）
協調端傳來 24 張（每項 -a／-b），逐張看過後選用（另一張改名 `-alt` 留作備用，沒有刪檔）：

| 項目 | 選用 | 原因 |
|---|---|---|
| 章節地圖 | b | 7 塊圓形空地清楚、路線好認；a 的空地不夠圓 |
| 操場 | a | 顏色較明亮、地面平坦，和 C 版小鎮一致 |
| 圖書館 | a | 窗光比 b 亮，戰鬥時看得清楚 |
| 鐘樓 | a | 廣場地面寬、天空明亮 |
| 粉筆精靈 | a | 表情和光點較生動 |
| 橡皮擦史萊姆 | a | 輪廓乾淨，攻擊姿勢明確往左 |
| 鉛筆鳥 | b | a 面向右；b 三個姿勢都面向左 |
| 書包怪 | a | 較可愛、顏色和其他怪物協調 |
| 算盤蟹 | a | 攻擊的鉗子往左伸 |
| 銅鐘石像 | a | b 的攻擊往右打 |
| 鐘樓守衛（頭目） | b | 兩張其實都面向右（工具翻成面向左；錶面沒有數字，翻轉沒問題）；b 比較大、有頭目感 |
| 字原守門人（新版） | a | 面向左、身邊是光點不是字母；b 的攻擊往右而且有像字母的符號。新版取代舊版（舊版留作 `gatekeeper-old-alt.png`） |

**建議重產**（不急，現在都能用）：
- 鐘樓守衛：兩張都面向右，目前靠工具翻轉；若要完全照規格，可重產一張面向左的。
- 字原守門人新版：連同鑰匙杖比較寬，縮放後身高 144 像素，比鐘樓守衛（166）小，頭目感弱一點；可重產一張身體更大、鑰匙杖貼近身體的版本。

