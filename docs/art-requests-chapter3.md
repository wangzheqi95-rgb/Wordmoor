# 冒險第 3 章「城鎮小旅行」：C 版圖需求（2026-11-28）

> 給協調端用 Google Flow 產圖。規格和第 1、2 章一樣（docs/art-requests-chapter1.md、art-requests-chapter2.md），風格跟 C 版小鎮一致：明亮可愛像素風、光從左上、白天晴天。
> **不要有文字、介面、浮水印、人物**（招牌、站牌、車票上也不要寫字，用圖示或色塊）。
> 交檔：用 5299 接收器傳到 `art-source/scenes/`、`art-source/monsters/`、`art-source/furniture/`；每項可給 -a／-b 兩版，我會逐張看內容再選。
> 圖到之前遊戲已可玩：地圖用畫出來的路線、背景用草地、怪物和頭目暫用石巨人。
> 上次第 2 章的經驗：**怪物三個姿勢都要面向左**（鉛筆鳥 a、銅鐘石像 b、鐘樓守衛兩張都面向右，只能靠翻轉）；**頭目身邊不要有字母或數字**。

本章 12 個字：火車、公車、車票、地圖、街道、橋、公園、醫院、商店、錢、城市、機場。

## 1. 章節地圖（1 張）
| 項目 | 規格 |
|---|---|
| 檔名 | `scenes/chapter3-map.png` |
| 尺寸 | 1376×768（16:9），俯視 3/4 |
| 地點（依關卡順序） | 1 小火車站、2 公車站牌旁的街口、3 河上的石橋、4 熱鬧的商店街、5 公園與噴水池、6 白色小醫院、7 大車站的鐘塔月台（頭目） |
| 構圖 | 一條路（可加一段鐵軌）串起 7 個地點；**每個地點旁邊留一塊圓形空地**（直徑約 90 像素，空地外圍一圈小石頭最好認）；7 塊空地彼此分開，不要擠在一起 |
| 其他 | 上方 60 像素放天空或樹冠（被標題列蓋住）；手機直式會左右拖曳，所以整張都要好看 |

**提示詞**：
> Top-down 3/4 view pixel art map of a cute bright fantasy town district, sunny day, light from the top left. A winding road and a short railway line connect seven places in order: a small train station, a street corner with a bus stop, a stone bridge over a river, a busy shopping street with colourful awnings, a park with a fountain, a small white hospital, and a big station with a clock tower and platforms. Next to each place there is a round empty dirt clearing about 90 pixels wide, ringed with small stones, all clearly separated. Bright cheerful colours, thin soft outlines, matching a cozy farming-game style. No text, no letters, no numbers, no signs with writing, no UI, no people, no watermark. 1376x768.

## 2. 關卡對戰背景（2 張）
| 檔名 | 場景 | 用在 |
|---|---|---|
| `scenes/battle-station.png` | 火車站月台：遠處停著一列可愛的小火車、月台屋頂、長椅、盆花；下方是平坦的石磚月台 | 3-1、3-5、頭目 |
| `scenes/battle-street.png` | 商店街：兩旁小店的彩色遮陽棚、路燈、遠處的橋；下方是平坦的石板路 | 3-2、3-3、3-4、3-6 |

- 規格同 `battle-meadow.png`：1200×896（4:3），**下方三分之一是平坦地面**給雙方站位；重要的東西放在 y 360–650。
- 如果可以，也各產一張寬版 `-wide`（1920×580，上 1/4 遠景、中間場景、下 1/3 地面）。

**提示詞（月台）**：
> Side-view pixel art battle background of a cute bright train station platform, sunny day: a small friendly steam-style train waiting in the distance, a platform roof with round lamps, benches and flower pots, and a wide flat stone-tile platform floor across the bottom third where two characters will stand. Bright cheerful pixel art, thin soft outlines. No text, no numbers, no signs with writing, no UI, no people. 1200x896.

**提示詞（商店街）**：
> Side-view pixel art battle background of a cute bright shopping street: little shops with colourful striped awnings, street lamps, flower boxes, a stone bridge in the distance, and a wide flat cobblestone road across the bottom third where two characters will stand. Bright cheerful pixel art, thin soft outlines. No text, no letters on shop signs (use simple icons), no UI, no people. 1200x896.

## 3. 第 3 章怪物（6 隻＋頭目）
| 檔名 | 怪物 | 關卡 |
|---|---|---|
| `monsters/ticketMoth.png` | 車票蛾：翅膀是兩張打了洞的小車票的蛾 | 3-1 |
| `monsters/mapScroll.png` | 地圖捲軸怪：會走路的捲軸地圖，展開的地方有彎彎的路線（沒有字） | 3-2 |
| `monsters/busSnail.png` | 公車蝸牛：殼是一台小公車的蝸牛 | 3-3 |
| `monsters/coinPurse.png` | 錢包怪：會張嘴的圓錢包，嘴裡露出金幣（金幣上沒有數字） | 3-4 |
| `monsters/lampSprite.png` | 路燈精靈：小路燈變成的精靈，頭上的燈會發光 | 3-5 |
| `monsters/bridgeTurtle.png` | 石橋龜：背上是一座小石拱橋的烏龜 | 3-6 |
| `monsters/stationmaster.png` | 車站站長（頭目）：戴站長帽、拿著信號燈和哨子的圓滾滾站長，身邊漂浮著小車票，比其他怪物大一號 | 頭目 |

- 規格同第 1、2 章：每張 1376×768、洋紅底 `#ff00ff`，**一排 3 個姿勢**（待機、攻擊、受傷），**三個姿勢都面向左**，身體不能沾到洋紅；可愛不嚇人。
- 不要文字、字母、數字（翻轉或縮小後會很怪）。

**提示詞（範例：車票蛾）**：
> Pixel art sprite sheet of a cute moth monster whose wings are two small punched paper tickets, three poses in one row from left to right: idle, attacking (lunging to the LEFT), hurt (leaning back with closed eyes). The monster faces LEFT in all three poses. Flat solid magenta background #ff00ff, no shadows on the background, thin dark-brown outline, bright cute colours, not scary. 1376x768. No text, no numbers.
>
> （其他怪物把第一句換成表格裡的描述即可。）

## 4. 章節獎勵家具
| 檔名 | 家具 |
|---|---|
| `furniture/travel_trunk.png` | 「旅行箱」：皮帶扣起來的復古小旅行箱，上面貼著幾張彩色貼紙（貼紙上沒有字）（1×1 格），C 版家具風格，洋紅底 |

## 收圖紀錄（2026-11-28）
協調端傳來 20 張（每項 -a／-b），逐張看過後選用（另一張改名 `-alt` 留作備用，沒有刪檔）：

| 項目 | 選用 | 原因 |
|---|---|---|
| 章節地圖 | b | 空地清楚、彼此分開，河、橋、鐵路、商店街、公園、醫院、大車站都在；a 空地太多、分不出順序 |
| 月台 | a | 火車在正中、左右對稱，兩邊都有站的地方 |
| 商店街 | a | 路面平、左右對稱；b 的路斜向遠方，角色站位會歪 |
| 車票蛾 | a | 面向左、顏色比 b 鮮明 |
| 地圖捲軸怪 | b | 表情清楚，攻擊姿勢明顯 |
| 公車蝸牛 | b | 比 a 大、公車畫得清楚 |
| 錢包怪 | a | 攻擊往左張嘴；b 三個姿勢都朝正面 |
| 路燈精靈 | b | 攻擊往左；a 的攻擊往右走 |
| 石橋龜 | a | 三個姿勢都面向左、表情可愛 |
| 車站站長（頭目） | b | 圓滾滾的站長，攻擊往左；a 比較像恐龍 |

- 這一章所有選用的怪物都面向左，不需要翻轉。
- 頭目放大：車站站長與字原守門人改用較細的縮放（每 2 格原圖取 1 格），身高 204／216 像素，比一般怪物大一號。

**地圖只有 6 塊空地**：第 7 個點（頭目）放在大車站前的月台上，看起來可以；若要完全照規格，可重產一張有 7 塊空地的地圖。

