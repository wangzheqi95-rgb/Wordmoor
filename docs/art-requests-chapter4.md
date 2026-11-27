# 冒險第 4 章「四季與天氣」：C 版圖需求（2026-11-28）

> 給協調端用 Google Flow 產圖。規格和前三章一樣（docs/art-requests-chapter1.md～3.md），風格跟 C 版小鎮一致：明亮可愛像素風、光從左上。
> **不要有文字、字母、數字、介面、浮水印、人物。**
> 交檔：用 5299 接收器傳到 `art-source/scenes/`、`art-source/monsters/`、`art-source/furniture/`；每項 -a／-b 兩版，我會逐張看內容再選。
> 圖到之前遊戲已可玩：地圖用畫出來的路線、背景用草地、怪物和頭目暫用石巨人。
> **前幾章的教訓（請務必照做）**：
> 1. 怪物**三個姿勢都面向左**（臉、身體、攻擊方向都朝畫面左邊）。第 2 章有 3 張面向右，只能靠翻轉。
> 2. **不要字母、數字、文字**（翻轉或縮小後會變成鏡像字或雜點）。
> 3. 地圖要有**剛好 7 塊**圓形空地。第 3 章的地圖只有 6 塊，頭目點只好放在月台上。

本章 12 個字：太陽、雨、雪、風、雲、天氣、熱、冷、春、夏、秋、冬。

## 1. 章節地圖（1 張）
| 項目 | 規格 |
|---|---|
| 檔名 | `scenes/chapter4-map.png` |
| 尺寸 | 1376×768（16:9），俯視 3/4 |
| 構圖 | 一條路從左下往右上，**經過四個季節的區域**：左邊是春天（櫻花、花田），中間偏左是夏天（向日葵、小溪），中間偏右是秋天（紅黃落葉、南瓜田），右邊是冬天（雪地、結冰的小湖）。最右上是一座山丘頂，有一座風車和彩虹（頭目）。 |
| 7 個地點（依關卡順序） | 1 春天花田、2 夏天小溪邊、3 向日葵田、4 秋天落葉林、5 冬天雪地、6 結冰小湖邊、7 山丘頂的風車（頭目） |
| 空地 | **剛好 7 塊**圓形泥土空地（直徑約 90 像素，外圍一圈小石頭），每個地點旁一塊，彼此分開 |
| 其他 | 上方 60 像素放天空或樹冠（被標題列蓋住）；手機直式會左右拖曳，所以整張都要好看 |

**提示詞**：
> Top-down 3/4 view pixel art map of a cute bright fantasy valley showing the four seasons side by side from left to right: spring with cherry blossoms and flower fields, summer with sunflowers and a small stream, autumn with red and yellow trees and a pumpkin patch, winter with snow and a small frozen lake, and at the top right a grassy hilltop with a windmill and a small rainbow. A winding dirt path connects seven places in order. Next to each place there is a round empty dirt clearing about 90 pixels wide, ringed with small stones — exactly seven clearings, clearly separated. Bright cheerful colours, thin soft outlines, light from the top left, matching a cozy farming-game style. No text, no letters, no numbers, no UI, no people, no watermark. 1376x768.

## 2. 關卡對戰背景（3 張）
| 檔名 | 場景 | 用在 |
|---|---|---|
| `scenes/battle-hill.png` | 四季山坡：遠處左邊櫻花、右邊紅葉，天上有雲和太陽；下方是平坦的草地 | 4-1 到 4-4 |
| `scenes/battle-snowfield.png` | 冬天雪地：遠處雪山、松樹、結冰小湖、雪人；下方是平坦的雪地 | 4-5、4-6 |
| `scenes/battle-skytop.png` | 山丘頂：大風車、彩虹、雲很近；有一點戲劇感的天空；下方是平坦的草地（頭目） | 頭目 |

- 規格同 `battle-meadow.png`：1200×896（4:3），**下方三分之一是平坦地面**給雙方站位，**左右兩端都要平、不要有東西擋**；重要的東西放在 y 360–650。
- 如果可以，也各產一張寬版 `-wide`（1920×580，上 1/4 遠景、中間場景、下 1/3 地面）。

**提示詞（四季山坡）**：
> Side-view pixel art battle background of a cute bright hillside where the seasons meet: cherry blossom trees on the left, red and gold autumn trees on the right, fluffy clouds and a plain round sun in the sky, and a wide flat grassy ground across the bottom third, completely flat and clear at both the left and right ends where two characters will stand facing each other. Bright cheerful pixel art, thin soft outlines, light from the top left. No text, no letters, no numbers, no UI, no people. 1200x896.

**提示詞（雪地）**：
> Side-view pixel art battle background of a cute bright winter field: snowy mountains and pine trees in the distance, a small frozen lake, a friendly snowman, gentle falling snow, and a wide flat snowy ground across the bottom third, flat and clear at both ends where two characters will stand. Bright cheerful pixel art, thin soft outlines. No text, no letters, no numbers, no UI, no people. 1200x896.

**提示詞（山丘頂）**：
> Side-view pixel art battle background of a grassy hilltop with a big wooden windmill and a rainbow, clouds close by, a slightly dramatic bright sky, and a wide flat grassy ground across the bottom third, flat and clear at both ends where two characters will stand. Bright cheerful pixel art, thin soft outlines. No text, no letters, no numbers, no UI, no people. 1200x896.

## 3. 第 4 章怪物（6 隻＋頭目）
| 檔名 | 怪物 | 關卡 |
|---|---|---|
| `monsters/rainCloud.png` | 雨雲寶寶：會下小雨的胖胖小雲朵 | 4-1 |
| `monsters/windKite.png` | 風箏精：有眼睛、尾巴飄動的菱形風箏 | 4-2 |
| `monsters/sunflowerImp.png` | 向日葵小鬼：臉是向日葵花心、葉子當手 | 4-3 |
| `monsters/leafFox.png` | 落葉狐：尾巴由紅黃落葉組成的小狐狸 | 4-4 |
| `monsters/snowBunny.png` | 雪兔：雪做的圓圓兔子，耳朵是冰柱 | 4-5 |
| `monsters/thunderDrum.png` | 雷鼓小怪：背著小鼓、會打出小閃電的可愛小妖怪（不嚇人） | 4-6 |
| `monsters/seasonKeeper.png` | 四季守護者（頭目）：披著四色斗篷（粉、黃、紅、白）的溫和魔法師，手拿頂端是小太陽的法杖，身邊漂浮著花瓣、葉子、雪花，比其他怪物大一號 | 頭目 |

- 每張 1376×768、純洋紅底 `#ff00ff`，身體不能沾到洋紅。
- **一排 3 個姿勢**由左到右：待機、攻擊（往左撲／往左施法）、受傷（往後仰、閉眼）。
- **三個姿勢都面向左**，可愛不嚇人。
- 不要文字、字母、數字。
- 頭目要比一般怪物大，身體佔畫面高度的 70% 左右；**法杖、漂浮物不要伸得太遠**，不然縮放時整隻會變小。

**提示詞（範例：雨雲寶寶）**：
> Pixel art sprite sheet of a cute chubby little rain cloud monster with tiny raindrops falling from it, three poses in one row from left to right: idle, attacking (lunging to the LEFT), hurt (leaning back with closed eyes). The monster FACES LEFT in all three poses — its face, body and attack all point to the left side of the picture. Flat solid magenta background #ff00ff, no shadows on the background, thin dark-brown outline, bright cute colours, not scary. 1376x768. No text, no letters, no numbers.
>
> （其他怪物把第一句換成表格裡的描述即可；保留「FACES LEFT in all three poses」和「No text, no letters, no numbers」。）

## 4. 章節獎勵家具
| 檔名 | 家具 |
|---|---|
| `furniture/weather_vane.png` | 「風向雞」：小木柱上的金屬公雞風向標（1×1 格，**不要 N／S／E／W 字母**，改用四個小箭頭），C 版家具風格，洋紅底 |

## 收圖紀錄（2026-11-28）
協調端傳來 22 張（每項 -a／-b），逐張看過後選用（另一張改名 `-alt` 留作備用，沒有刪檔）：

| 項目 | 選用 | 原因 |
|---|---|---|
| 章節地圖 | a | 剛好 7 塊空地，最後一塊就在風車下方（頭目點）；b 的風車台地上沒有空地 |
| 四季山坡 | a | 地面左右都平、春秋分界清楚 |
| 雪地 | a | 結冰湖與雪人在中間，左右地面平 |
| 山丘頂 | a | 風車在中間、下方草地平 |
| 雨雲寶寶 | a | 攻擊往左、輪廓乾淨 |
| 風箏精 | b | 比 a 大、攻擊往左 |
| 向日葵小鬼 | b | 攻擊的手往左伸 |
| 落葉狐 | a | 三個姿勢都面向左、尺寸緊湊（b 的受傷姿勢尾巴拖很長，縮放後整隻變小） |
| 雪兔 | a | 攻擊往左撲 |
| 雷鼓小怪 | a | 往左打出閃電、配色明亮 |
| 四季守護者（頭目） | b | 往左施法；a 面向右 |

- 這一章的提示詞照前幾章的教訓寫，選用的 11 張都面向左、沒有字母數字，地圖剛好 7 塊空地。
- 四季守護者用較細的縮放，身高 224 像素，比一般怪物大一號。
- **不需要重產。**

