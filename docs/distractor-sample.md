# 干擾選項抽樣（200 題）

> 由 `npx tsx packages/content/scripts/distractor-sample.ts` 產生（固定亂數種子，可重現）。每種學習語言 50 題，A1／A2／B1／B2 輪流；
> 英日西用繁中選項、中文用英文選項。粗體是正解；小字是「詞性·等級·主題」。

- 干擾項共 600 個：**同詞性 100.0%**、**等級差一級以內 100.0%**、**同主題 96.7%**（正解有主題標籤時）。
- 規則（packages/shared/src/quiz.ts `pickDistractors`）：冒險章節的字優先 → 同詞性＋同主題＋等級差一級內 → 同詞性＋相近主題 → 同詞性＋同等級 → …；意思和正解重疊的字、同字根的字一律不出；同一層裡翻譯長度相近的優先。

## en

| # | 題目 | 選項 |
|---|---|---|
| 1 | dance <sub>verb·A1·daily</sub> | 洗 <sub>verb·A1·daily</sub> ／ 來 <sub>verb·A1·daily</sub> ／ 付錢 <sub>verb·A1·daily</sub> ／ **跳舞** <sub>verb·A1·daily</sub> |
| 2 | history <sub>noun·A2·school</sub> | 學校 <sub>noun·A1·school</sub> ／ 專案 <sub>noun·B1·school</sub> ／ 話題 <sub>noun·B1·school</sub> ／ **歷史** <sub>noun·A2·school</sub> |
| 3 | profit <sub>noun·B1·money</sub> | 寶藏 <sub>noun·B1·money</sub> ／ 開銷 <sub>noun·B1·money</sub> ／ **利潤** <sub>noun·B1·money</sub> ／ 訂金 <sub>noun·B1·money</sub> |
| 4 | elect <sub>verb·B2·politics</sub> | 提名 <sub>verb·B2·politics</sub> ／ 實施 <sub>verb·B2·politics</sub> ／ 監管 <sub>verb·B2·politics</sub> ／ **選出** <sub>verb·B2·politics</sub> |
| 5 | baby <sub>noun·A1·family</sub> | 叔叔 <sub>noun·A2·family</sub> ／ 男人 <sub>noun·A1·family</sub> ／ 孩子 <sub>noun·A1·family</sub> ／ **嬰兒** <sub>noun·A1·family</sub> |
| 6 | kick <sub>verb·A2·sport</sub> | **踢** <sub>verb·A2·sport</sub> ／ 打敗 <sub>verb·B1·sport</sub> ／ 接住 <sub>verb·A2·sport</sub> ／ 競爭 <sub>verb·B1·sport</sub> |
| 7 | in advance <sub>phrase·B1·time</sub> | **提前** <sub>phrase·B1·time</sub> ／ 馬上 <sub>phrase·B1·time</sub> ／ 報名 <sub>phrase·B1·hobby</sub> ／ 露面 <sub>phrase·B1·daily</sub> |
| 8 | look up to <sub>phrase·B2·relationships</sub> | **敬仰** <sub>phrase·B2·relationships</sub> ／ 吵翻 <sub>phrase·B2·relationships</sub> ／ 提起 <sub>phrase·B2·relationships</sub> ／ 和…相處 <sub>phrase·B2·relationships</sub> |
| 9 | right <sub>adj·A1·school</sub> | **正確** <sub>adj·A1·school</sub> ／ 優秀的 <sub>adj·A2·school</sub> ／ 錯誤 <sub>adj·A1·school</sub> ／ 困難 <sub>adj·A1·school</sub> |
| 10 | than <sub>conj·A2·daily</sub> | 如果 <sub>conj·A2·daily</sub> ／ **比** <sub>conj·A2·daily</sub> ／ 但是 <sub>conj·A1·daily</sub> ／ 和 <sub>conj·A1·daily</sub> |
| 11 | increase <sub>verb·B1·money</sub> | 收費 <sub>verb·B2·money</sub> ／ 賺錢 <sub>verb·B1·money</sub> ／ **增加** <sub>verb·B1·money</sub> ／ 投資 <sub>verb·B1·money</sub> |
| 12 | bacteria <sub>noun·B2·science</sub> | 過程 <sub>noun·B1·science</sub> ／ 速度 <sub>noun·B1·science</sub> ／ 摩擦 <sub>noun·B2·science</sub> ／ **細菌** <sub>noun·B2·science</sub> |
| 13 | year <sub>noun·A1·time</sub> | 下午 <sub>noun·A1·time</sub> ／ 星期 <sub>noun·A1·time</sub> ／ **年** <sub>noun·A1·time</sub> ／ 天 <sub>noun·A1·time</sub> |
| 14 | cough <sub>verb·A2·body</sub> | 打哈欠 <sub>verb·A2·body</sub> ／ 顫抖 <sub>verb·B1·body</sub> ／ **咳嗽** <sub>verb·A2·body</sub> ／ 弄傷 <sub>verb·A2·health</sub> |
| 15 | ribbon <sub>noun·B1·fashion</sub> | 服裝搭配 <sub>noun·B1·fashion</sub> ／ 走廊 <sub>noun·A2·home</sub> ／ 珠寶 <sub>noun·B1·fashion</sub> ／ **緞帶** <sub>noun·B1·fashion</sub> |
| 16 | radiation <sub>noun·B2·science</sub> | 基因 <sub>noun·B2·science</sub> ／ **輻射** <sub>noun·B2·science</sub> ／ 分析 <sub>noun·B2·science</sub> ／ 電路 <sub>noun·B2·science</sub> |
| 17 | slow <sub>adj·A1·daily</sub> | 好 <sub>adj·A1·daily</sub> ／ 明亮的 <sub>adj·A2·daily</sub> ／ **慢** <sub>adj·A1·daily</sub> ／ 快 <sub>adj·A1·daily</sub> |
| 18 | rose <sub>noun·A2·nature</sub> | 植物 <sub>noun·A2·nature</sub> ／ 長頸鹿 <sub>noun·A2·nature</sub> ／ 螃蟹 <sub>noun·A2·nature</sub> ／ **玫瑰** <sub>noun·A2·nature</sub> |
| 19 | capture <sub>verb·B1·action</sub> | 滑倒 <sub>verb·B1·action</sub> ／ 瞥一眼 <sub>verb·A2·action</sub> ／ **捕捉** <sub>verb·B1·action</sub> ／ 擺盪 <sub>verb·A2·action</sub> |
| 20 | velocity <sub>noun·B2·science</sub> | 生物體 <sub>noun·B2·science</sub> ／ **速度** <sub>noun·B2·science</sub> ／ 實驗室 <sub>noun·B2·science</sub> ／ 結構 <sub>noun·B1·science</sub> |
| 21 | after <sub>prep·A1·time</sub> | **之後** <sub>prep·A1·time</sub> ／ 之前 <sub>prep·A1·time</sub> ／ 在裡面 <sub>prep·A1·place</sub> ／ 跟 <sub>prep·A1·daily</sub> |
| 22 | purse <sub>noun·A2·clothes</sub> | 長褲 <sub>noun·A2·clothes</sub> ／ **錢包；手提包** <sub>noun·A2·clothes</sub> ／ 圍巾 <sub>noun·A2·clothes</sub> ／ 條紋 <sub>noun·A2·clothes</sub> |
| 23 | describe <sub>verb·B1·daily</sub> | 穿著 <sub>verb·A2·daily</sub> ／ 撕 <sub>verb·B1·daily</sub> ／ 低語 <sub>verb·B1·daily</sub> ／ **描述** <sub>verb·B1·daily</sub> |
| 24 | equipment <sub>noun·B2·work</sub> | 申請人 <sub>noun·B2·work</sub> ／ **裝備** <sub>noun·B2·work</sub> ／ 角色 <sub>noun·B1·work</sub> ／ 職業生涯 <sub>noun·B1·work</sub> |
| 25 | station <sub>noun·A1·travel</sub> | **車站** <sub>noun·A1·travel</sub> ／ 卡車 <sub>noun·A2·travel</sub> ／ 引擎 <sub>noun·A2·travel</sub> ／ 機場 <sub>noun·A2·travel</sub> |
| 26 | frog <sub>noun·A2·animals</sub> | 牽繩 <sub>noun·B1·animals</sub> ／ **青蛙** <sub>noun·A2·animals</sub> ／ 綿羊 <sub>noun·A2·animals</sub> ／ 鯨魚 <sub>noun·A2·animals</sub> |
| 27 | ski <sub>verb·B1·sport</sub> | **滑雪** <sub>verb·B1·sport</sub> ／ 跳水 <sub>verb·B1·sport</sub> ／ 贏 <sub>verb·A2·sport</sub> ／ 打敗 <sub>verb·B1·sport</sub> |
| 28 | rugged <sub>adj·B2·nature</sub> | 貧瘠的 <sub>adj·B2·nature</sub> ／ 肥沃的 <sub>adj·B2·nature</sub> ／ 泥濘的 <sub>adj·B1·nature</sub> ／ **崎嶇的** <sub>adj·B2·nature</sub> |
| 29 | bed <sub>noun·A1·home</sub> | 瓶子 <sub>noun·A2·home</sub> ／ 椅子 <sub>noun·A1·home</sub> ／ 圍籬 <sub>noun·A2·home</sub> ／ **床** <sub>noun·A1·home</sub> |
| 30 | idea <sub>noun·A2·daily</sub> | **主意** <sub>noun·A2·daily</sub> ／ 意外 <sub>noun·A2·daily</sub> ／ 鬧鐘 <sub>noun·B1·daily</sub> ／ 球 <sub>noun·A1·daily</sub> |
| 31 | guard <sub>noun·B1·work</sub> | **守衛** <sub>noun·B1·work</sub> ／ 機械工 <sub>noun·B2·work</sub> ／ 資格 <sub>noun·B1·work</sub> ／ 廚師 <sub>noun·A2·work</sub> |
| 32 | remarkable <sub>adj·B2·abstract</sub> | 可比較的 <sub>adj·B2·abstract</sub> ／ 瑣碎的 <sub>adj·B2·abstract</sub> ／ 極端的 <sub>adj·B2·abstract</sub> ／ **非凡的** <sub>adj·B2·abstract</sub> |
| 33 | orange <sub>noun·A1·food</sub> | **柳橙** <sub>noun·A1·food</sub> ／ 葡萄 <sub>noun·A2·food</sub> ／ 桃子 <sub>noun·A2·food</sub> ／ 麵條 <sub>noun·A2·food</sub> |
| 34 | bedroom <sub>noun·A2·home</sub> | **臥室** <sub>noun·A2·home</sub> ／ 圓形把手 <sub>noun·B1·home</sub> ／ 地毯 <sub>noun·A2·home</sub> ／ 閣樓 <sub>noun·A2·home</sub> |
| 35 | loan <sub>noun·B1·money</sub> | **貸款** <sub>noun·B1·money</sub> ／ 預算 <sub>noun·B1·money</sub> ／ 債務 <sub>noun·B1·money</sub> ／ 訂金 <sub>noun·B1·money</sub> |
| 36 | human rights <sub>phrase·B2·politics</sub> | **人權** <sub>phrase·B2·politics</sub> ／ 記者會 <sub>phrase·B2·politics</sub> ／ 參加 <sub>phrase·B1·society</sub> ／ 提起 <sub>phrase·B2·relationships</sub> |
| 37 | garden <sub>noun·A1·home</sub> | 瓶子 <sub>noun·A2·home</sub> ／ 水龍頭 <sub>noun·A2·home</sub> ／ **花園** <sub>noun·A1·home</sub> ／ 椅子 <sub>noun·A1·home</sub> |
| 38 | oil <sub>noun·A2·food</sub> | 托盤 <sub>noun·A2·food</sub> ／ **油** <sub>noun·A2·food</sub> ／ 優格 <sub>noun·A2·food</sub> ／ 草莓 <sub>noun·A2·food</sub> |
| 39 | breathe <sub>verb·B1·health</sub> | 摩擦 <sub>verb·B1·health</sub> ／ 弄傷 <sub>verb·A2·health</sub> ／ 傳染 <sub>verb·B2·health</sub> ／ **呼吸** <sub>verb·B1·health</sub> |
| 40 | glimpse <sub>noun·B2·abstract</sub> | 障礙 <sub>noun·B2·abstract</sub> ／ 線索 <sub>noun·B2·abstract</sub> ／ 順序 <sub>noun·B2·abstract</sub> ／ **一瞥** <sub>noun·B2·abstract</sub> |
| 41 | want <sub>verb·A1·feeling</sub> | **想要** <sub>verb·A1·feeling</sub> ／ 希望 <sub>verb·A2·feeling</sub> ／ 感覺 <sub>verb·A2·feeling</sub> ／ 笑 <sub>verb·A1·feeling</sub> |
| 42 | fluffy <sub>adj·A2·description</sub> | 潮濕的 <sub>adj·A2·description</sub> ／ **毛茸茸的** <sub>adj·A2·description</sub> ／ 穩定的 <sub>adj·B1·description</sub> ／ 小巧的 <sub>adj·B1·description</sub> |
| 43 | eventually <sub>adv·B1·time</sub> | 也許 <sub>adv·B1·time</sub> ／ **最後** <sub>adv·B1·time</sub> ／ 意外地 <sub>adv·B1·time</sub> ／ 一次 <sub>adv·A2·time</sub> |
| 44 | screenshot <sub>noun·B2·technology</sub> | **螢幕截圖** <sub>noun·B2·technology</sub> ／ 連結 <sub>noun·B1·technology</sub> ／ 信號 <sub>noun·B1·technology</sub> ／ 發明 <sub>noun·B2·technology</sub> |
| 45 | pay <sub>verb·A1·daily</sub> | 聞 <sub>verb·A2·daily</sub> ／ 拿 <sub>verb·A1·daily</sub> ／ 分享 <sub>verb·A2·daily</sub> ／ **付錢** <sub>verb·A1·daily</sub> |
| 46 | win <sub>verb·A2·sport</sub> | 歡呼 <sub>verb·B1·sport</sub> ／ 伸展 <sub>verb·B1·sport</sub> ／ 輸 <sub>verb·A2·sport</sub> ／ **贏** <sub>verb·A2·sport</sub> |
| 47 | exchange <sub>verb·B1·communication</sub> | 召喚 <sub>verb·B2·communication</sub> ／ 誇大 <sub>verb·B2·communication</sub> ／ 承認 <sub>verb·B2·communication</sub> ／ **交換** <sub>verb·B1·communication</sub> |
| 48 | invoice <sub>noun·B2·business</sub> | 競爭對手 <sub>noun·B2·business</sub> ／ 策略 <sub>noun·B2·business</sub> ／ 創業家 <sub>noun·B2·business</sub> ／ **發票** <sub>noun·B2·business</sub> |
| 49 | now <sub>adv·A1·time</sub> | 昨天 <sub>adv·A1·time</sub> ／ 總是 <sub>adv·A2·time</sub> ／ 一次 <sub>adv·A2·time</sub> ／ **現在** <sub>adv·A1·time</sub> |
| 50 | pie <sub>noun·A2·food</sub> | 鹽 <sub>noun·A2·food</sub> ／ 口味 <sub>noun·B1·food</sub> ／ 麵包 <sub>noun·A1·food</sub> ／ **派** <sub>noun·A2·food</sub> |

## ja

| # | 題目 | 選項 |
|---|---|---|
| 1 | 明るい (あかるい) <sub>adj·A1·quality</sub> | 方便 <sub>adj·A1·quality</sub> ／ 舊 <sub>adj·A1·quality</sub> ／ 重要 <sub>adj·A1·quality</sub> ／ **明亮** <sub>adj·A1·quality</sub> |
| 2 | バター <sub>noun·A2·food</sub> | 刨冰 <sub>noun·A2·food</sub> ／ 長崎蛋糕 <sub>noun·A2·food</sub> ／ **奶油** <sub>noun·A2·food</sub> ／ 炒麵 <sub>noun·A2·food</sub> |
| 3 | 弱音 (よわね) <sub>noun·B1·feelings</sub> | **洩氣話** <sub>noun·B1·feelings</sub> ／ 自信 <sub>noun·B1·feelings</sub> ／ 期待 <sub>noun·B1·feelings</sub> ／ 耐心；毅力 <sub>noun·B2·feelings</sub> |
| 4 | 基準 (きじゅん) <sub>noun·B2·ideas</sub> | 原因 <sub>noun·B1·ideas</sub> ／ 立場 <sub>noun·B2·ideas</sub> ／ 本質 <sub>noun·B2·ideas</sub> ／ **基準** <sub>noun·B2·ideas</sub> |
| 5 | 楽しい (たのしい) <sub>adj·A1·feeling</sub> | 幸福 <sub>adj·A2·feeling</sub> ／ 可惜 <sub>adj·A2·feeling</sub> ／ **愉快；好玩** <sub>adj·A1·feeling</sub> ／ 可怕 <sub>adj·A1·feeling</sub> |
| 6 | 初めて (はじめて) <sub>adv·A2·daily</sub> | 一直 <sub>adv·A2·daily</sub> ／ 必定 <sub>adv·B1·daily</sub> ／ **第一次** <sub>adv·A2·daily</sub> ／ 平時 <sub>adv·A2·daily</sub> |
| 7 | 当てる (あてる) <sub>verb·B1·school</sub> | **使碰上；猜中** <sub>verb·B1·school</sub> ／ 回答 <sub>verb·A2·school</sub> ／ 翻譯 <sub>verb·B2·school</sub> ／ 逼近 <sub>verb·B1·school</sub> |
| 8 | 切ない (せつない) <sub>adj·B2·psychology</sub> | 愚蠢 <sub>adj·B2·psychology</sub> ／ **心酸** <sub>adj·B2·psychology</sub> ／ 情緒化 <sub>adj·B2·psychology</sub> ／ 心裡沒底 <sub>adj·B2·psychology</sub> |
| 9 | 笑う (わらう) <sub>verb·A1·feeling</sub> | 擔心 <sub>verb·A2·feeling</sub> ／ 欣喜 <sub>verb·A2·feeling</sub> ／ **笑** <sub>verb·A1·feeling</sub> ／ 為難 <sub>verb·A2·feeling</sub> |
| 10 | 風船 (ふうせん) <sub>noun·A2·play</sub> | 比賽；勝負 <sub>noun·A2·play</sub> ／ 煙火 <sub>noun·A2·play</sub> ／ **氣球** <sub>noun·A2·play</sub> ／ 人偶；娃娃 <sub>noun·A2·play</sub> |
| 11 | 桜並木 (さくらなみき) <sub>noun·B1·nature</sub> | 煙 <sub>noun·A2·nature</sub> ／ **櫻花道** <sub>noun·B1·nature</sub> ／ 島 <sub>noun·A2·nature</sub> ／ 溪谷 <sub>noun·B2·nature</sub> |
| 12 | 緻密 (ちみつ) <sub>adj·B2·ideas</sub> | 徒勞 <sub>adj·B2·ideas</sub> ／ **縝密** <sub>adj·B2·ideas</sub> ／ 出乎意料 <sub>adj·B1·ideas</sub> ／ 抽象的 <sub>adj·B2·ideas</sub> |
| 13 | 取る (とる) <sub>verb·A1·daily</sub> | **拿取** <sub>verb·A1·daily</sub> ／ 放置 <sub>verb·A1·daily</sub> ／ 趕快 <sub>verb·A2·daily</sub> ／ 追趕 <sub>verb·A2·daily</sub> |
| 14 | 先に (さきに) <sub>adv·A2·daily</sub> | **先；在前** <sub>adv·A2·daily</sub> ／ 一直 <sub>adv·A2·daily</sub> ／ 務必 <sub>adv·B1·daily</sub> ／ 全部 <sub>adv·A2·daily</sub> |
| 15 | 絞る (しぼる) <sub>verb·B1·home</sub> | 綁 <sub>verb·B2·home</sub> ／ **擰；擠** <sub>verb·B1·home</sub> ／ 燃燒 <sub>verb·B1·home</sub> ／ 關掉；擦掉 <sub>verb·A2·home</sub> |
| 16 | 恐竜 (きょうりゅう) <sub>noun·B2·science</sub> | 行星 <sub>noun·B1·science</sub> ／ **恐龍** <sub>noun·B2·science</sub> ／ 亮度 <sub>noun·B1·science</sub> ／ 星座 <sub>noun·B2·science</sub> |
| 17 | 晩ご飯 (ばんごはん) <sub>noun·A1·food</sub> | 米 <sub>noun·A2·food</sub> ／ 優格 <sub>noun·A2·food</sub> ／ 哈密瓜 <sub>noun·A2·food</sub> ／ **晚餐** <sub>noun·A1·food</sub> |
| 18 | 新幹線 (しんかんせん) <sub>noun·A2·travel</sub> | **新幹線** <sub>noun·A2·travel</sub> ／ 旅行 <sub>noun·A2·travel</sub> ／ 外國 <sub>noun·A2·travel</sub> ／ 護照 <sub>noun·A2·travel</sub> |
| 19 | 記事 (きじ) <sub>noun·B1·media</sub> | **新聞報導** <sub>noun·B1·media</sub> ／ 媒體報導 <sub>noun·B2·media</sub> ／ 出版 <sub>noun·B2·media</sub> ／ 廣告 <sub>noun·B2·media</sub> |
| 20 | 義務教育 (ぎむきょういく) <sub>noun·B2·education</sub> | 學力 <sub>noun·B2·education</sub> ／ **義務教育** <sub>noun·B2·education</sub> ／ 研究 <sub>noun·B2·education</sub> ／ 知識 <sub>noun·B2·education</sub> |
| 21 | 話す (はなす) <sub>verb·A1·language</sub> | **說話** <sub>verb·A1·language</sub> ／ 畢業 <sub>verb·A2·school</sub> ／ 讀 <sub>verb·A1·language</sub> ／ 寫 <sub>verb·A1·language</sub> |
| 22 | ボタン <sub>noun·A2·clothes</sub> | 襯衫 <sub>noun·A1·clothes</sub> ／ 運動鞋 <sub>noun·A2·clothes</sub> ／ 手帕 <sub>noun·A2·clothes</sub> ／ **鈕釦** <sub>noun·A2·clothes</sub> |
| 23 | 安心 (あんしん) <sub>noun·B1·feelings</sub> | 自信 <sub>noun·B1·feelings</sub> ／ 興奮 <sub>noun·B1·feelings</sub> ／ **放心；安心** <sub>noun·B1·feelings</sub> ／ 期待 <sub>noun·B1·feelings</sub> |
| 24 | 無効 (むこう) <sub>adj·B2·law</sub> | 嚴格 <sub>adj·B2·law</sub> ／ 強制性 <sub>adj·B2·law</sub> ／ **無效** <sub>adj·B2·law</sub> ／ 具效力 <sub>adj·B2·law</sub> |
| 25 | 妹 (いもうと) <sub>noun·A1·family</sub> | 叔父；舅舅 <sub>noun·A2·family</sub> ／ 孩子 <sub>noun·A2·family</sub> ／ **妹妹** <sub>noun·A1·family</sub> ／ 小孩 <sub>noun·A1·family</sub> |
| 26 | 勝つ (かつ) <sub>verb·A2·sport</sub> | 跳 <sub>verb·B1·sport</sub> ／ **贏** <sub>verb·A2·sport</sub> ／ 打 <sub>verb·B1·sport</sub> ／ 投擲 <sub>verb·A2·sport</sub> |
| 27 | 提出 (ていしゅつ) <sub>noun·B1·work</sub> | 手段 <sub>noun·B2·work</sub> ／ 方針 <sub>noun·B1·work</sub> ／ **提交** <sub>noun·B1·work</sub> ／ 消防員 <sub>noun·A2·work</sub> |
| 28 | 乗車 (じょうしゃ) <sub>noun·B2·city</sub> | 設施 <sub>noun·B1·city</sub> ／ 都市 <sub>noun·B2·city</sub> ／ **上車** <sub>noun·B2·city</sub> ／ 鐵軌 <sub>noun·B1·city</sub> |
| 29 | 若い (わかい) <sub>adj·A1·people</sub> | 正經 <sub>adj·A2·people</sub> ／ **年輕** <sub>adj·A1·people</sub> ／ 有禮貌 <sub>adj·A2·people</sub> ／ 熱心 <sub>adj·A2·people</sub> |
| 30 | 箸 (はし) <sub>noun·A2·food</sub> | **筷子** <sub>noun·A2·food</sub> ／ 茶 <sub>noun·A1·food</sub> ／ 調味料 <sub>noun·B1·food</sub> ／ 荷包蛋 <sub>noun·A2·food</sub> |
| 31 | 迷う (まよう) <sub>verb·B1·travel</sub> | 過夜 <sub>verb·A2·travel</sub> ／ 寄放 <sub>verb·B1·travel</sub> ／ 口譯 <sub>verb·B2·travel</sub> ／ **迷路** <sub>verb·B1·travel</sub> |
| 32 | 公式 (こうしき) <sub>noun·B2·school</sub> | 作者 <sub>noun·B1·school</sub> ／ 志願 <sub>noun·B2·school</sub> ／ **公式** <sub>noun·B2·school</sub> ／ 結果 <sub>noun·B1·school</sub> |
| 33 | ドア <sub>noun·A1·home</sub> | **門** <sub>noun·A1·home</sub> ／ 電話 <sub>noun·A1·home</sub> ／ 垃圾 <sub>noun·A2·home</sub> ／ 掃帚 <sub>noun·A2·home</sub> |
| 34 | 手前 (てまえ) <sub>noun·A2·city</sub> | 銅像 <sub>noun·B1·city</sub> ／ 對面 <sub>noun·B1·city</sub> ／ **跟前** <sub>noun·A2·city</sub> ／ 神社 <sub>noun·A2·city</sub> |
| 35 | 釣る (つる) <sub>verb·B1·hobby</sub> | 拍照 <sub>verb·A2·hobby</sub> ／ 編織 <sub>verb·B1·hobby</sub> ／ 享受 <sub>verb·A2·hobby</sub> ／ **釣** <sub>verb·B1·hobby</sub> |
| 36 | 弾む (はずむ) <sub>verb·B2·feelings</sub> | 堅持；黏 <sub>verb·B2·feelings</sub> ／ 放心 <sub>verb·B1·feelings</sub> ／ **彈跳；興高采烈** <sub>verb·B2·feelings</sub> ／ 懊悔 <sub>verb·B2·feelings</sub> |
| 37 | 教室 (きょうしつ) <sub>noun·A1·school</sub> | **教室** <sub>noun·A1·school</sub> ／ 筆記本 <sub>noun·A1·school</sub> ／ 學生 <sub>noun·A2·school</sub> ／ 教學參觀日 <sub>noun·A2·school</sub> |
| 38 | 暖房 (だんぼう) <sub>noun·A2·home</sub> | 風鈴 <sub>noun·A2·home</sub> ／ 停電 <sub>noun·B1·home</sub> ／ **暖氣** <sub>noun·A2·home</sub> ／ 縫隙 <sub>noun·B1·home</sub> |
| 39 | 蒸す (むす) <sub>verb·B1·food</sub> | **蒸** <sub>verb·B1·food</sub> ／ 削皮 <sub>verb·B1·food</sub> ／ 炒 <sub>verb·B1·food</sub> ／ 燒開 <sub>verb·B1·food</sub> |
| 40 | 勤勉 (きんべん) <sub>adj·B2·work</sub> | 重大 <sub>adj·B2·work</sub> ／ 明確 <sub>adj·B2·work</sub> ／ 踏實 <sub>adj·B2·work</sub> ／ **勤奮** <sub>adj·B2·work</sub> |
| 41 | 持つ (もつ) <sub>verb·A1·daily</sub> | **拿；持有** <sub>verb·A1·daily</sub> ／ 撿起 <sub>verb·A2·daily</sub> ／ 說 <sub>verb·A1·daily</sub> ／ 攤開 <sub>verb·A2·daily</sub> |
| 42 | 制服 (せいふく) <sub>noun·A2·school</sub> | 敬語 <sub>noun·B1·school</sub> ／ 留學 <sub>noun·B1·school</sub> ／ **制服** <sub>noun·A2·school</sub> ／ 營養午餐 <sub>noun·A2·school</sub> |
| 43 | 診察 (しんさつ) <sub>noun·B1·health</sub> | 體重 <sub>noun·A2·health</sub> ／ 膝蓋 <sub>noun·A2·health</sub> ／ **看診** <sub>noun·B1·health</sub> ／ 睡眠 <sub>noun·B2·health</sub> |
| 44 | 競争 (きょうそう) <sub>noun·B2·work</sub> | 交易對象 <sub>noun·B1·work</sub> ／ 通勤 <sub>noun·B1·work</sub> ／ **競爭** <sub>noun·B2·work</sub> ／ 保證；保固 <sub>noun·B1·work</sub> |
| 45 | 水 (みず) <sub>noun·A1·food</sub> | 橘子 <sub>noun·A2·food</sub> ／ 口香糖 <sub>noun·A2·food</sub> ／ 食物 <sub>noun·A1·food</sub> ／ **水** <sub>noun·A1·food</sub> |
| 46 | バナナ <sub>noun·A2·food</sub> | **香蕉** <sub>noun·A2·food</sub> ／ 馬鈴薯 <sub>noun·A2·food</sub> ／ 蘋果 <sub>noun·A1·food</sub> ／ 壽司 <sub>noun·B1·food</sub> |
| 47 | 単調 (たんちょう) <sub>adj·B1·work</sub> | 高效率 <sub>adj·B2·work</sub> ／ 不可能 <sub>adj·B2·work</sub> ／ **單調** <sub>adj·B1·work</sub> ／ 踏實 <sub>adj·B2·work</sub> |
| 48 | 普遍的 (ふへんてき) <sub>adj·B2·ideas</sub> | 不可或缺 <sub>adj·B2·ideas</sub> ／ **普遍的** <sub>adj·B2·ideas</sub> ／ 縝密 <sub>adj·B2·ideas</sub> ／ 有邏輯 <sub>adj·B2·ideas</sub> |
| 49 | 時計 (とけい) <sub>noun·A1·home</sub> | 看家 <sub>noun·A2·home</sub> ／ **時鐘；手錶** <sub>noun·A1·home</sub> ／ 白蘿蔔 <sub>noun·A2·home</sub> ／ 浴室；洗澡 <sub>noun·A2·home</sub> |
| 50 | 真夜中 (まよなか) <sub>noun·A2·time</sub> | 將來 <sub>noun·A2·time</sub> ／ **半夜** <sub>noun·A2·time</sub> ／ 今天早上 <sub>noun·A2·time</sub> ／ 七夕 <sub>noun·A2·time</sub> |

## es

| # | 題目 | 選項 |
|---|---|---|
| 1 | música <sub>noun·A1·hobby</sub> | 劇場 <sub>noun·A2·hobby</sub> ／ **音樂** <sub>noun·A1·hobby</sub> ／ 嗜好 <sub>noun·A2·hobby</sub> ／ 吉他 <sub>noun·A2·hobby</sub> |
| 2 | cuidado <sub>interj·A2·daily</sub> | 恭喜 <sub>interj·A2·daily</sub> ／ 喂 <sub>interj·A2·daily</sub> ／ **小心** <sub>interj·A2·daily</sub> ／ 救命 <sub>interj·A2·daily</sub> |
| 3 | influir <sub>verb·B1·ideas</sub> | 減少 <sub>verb·B1·ideas</sub> ／ **影響** <sub>verb·B1·ideas</sub> ／ 建議 <sub>verb·B1·ideas</sub> ／ 落敗 <sub>verb·B1·ideas</sub> |
| 4 | acusado <sub>noun·B2·law</sub> | 安保 <sub>noun·B2·law</sub> ／ 監獄 <sub>noun·B2·law</sub> ／ **被告** <sub>noun·B2·law</sub> ／ 詐欺 <sub>noun·B2·law</sub> |
| 5 | estudiar <sub>verb·A1·action</sub> | 聽 <sub>verb·A1·action</sub> ／ 休息 <sub>verb·A1·action</sub> ／ 在 <sub>verb·A1·action</sub> ／ **讀書** <sub>verb·A1·action</sub> |
| 6 | cancelar <sub>verb·A2·travel</sub> | 攀登 <sub>verb·A2·travel</sub> ／ 遊歷 <sub>verb·B1·travel</sub> ／ 迷路 <sub>verb·A2·travel</sub> ／ **取消** <sub>verb·A2·travel</sub> |
| 7 | actitud <sub>noun·B1·ideas</sub> | **態度** <sub>noun·B1·ideas</sub> ／ 意圖 <sub>noun·B1·ideas</sub> ／ 細微差別 <sub>noun·B2·ideas</sub> ／ 經驗 <sub>noun·B1·ideas</sub> |
| 8 | condimento <sub>noun·B2·food</sub> | 燉菜 <sub>noun·B2·food</sub> ／ 鮪魚 <sub>noun·B1·food</sub> ／ **調味料** <sub>noun·B2·food</sub> ／ 砂鍋 <sub>noun·B2·food</sub> |
| 9 | quién <sub>pron·A1·question</sub> | 某事 <sub>pron·A2·grammar</sub> ／ **誰** <sub>pron·A1·question</sub> ／ 這個 <sub>pron·A2·grammar</sub> ／ 什麼 <sub>pron·A1·question</sub> |
| 10 | empujar <sub>verb·A2·daily</sub> | **推** <sub>verb·A2·daily</sub> ／ 花時間 <sub>verb·B1·daily</sub> ／ 推薦 <sub>verb·B1·daily</sub> ／ 剩下 <sub>verb·B1·daily</sub> |
| 11 | salsa <sub>noun·B1·food</sub> | **醬汁** <sub>noun·B1·food</sub> ／ 瓶子 <sub>noun·A2·food</sub> ／ 調味料 <sub>noun·B2·food</sub> ／ 薄片 <sub>noun·B1·food</sub> |
| 12 | escalón <sub>noun·B2·home</sub> | 針 <sub>noun·B1·home</sub> ／ 信箱 <sub>noun·B1·home</sub> ／ **台階** <sub>noun·B2·home</sub> ／ 清潔 <sub>noun·B1·home</sub> |
| 13 | pierna <sub>noun·A1·body</sub> | 膝蓋 <sub>noun·A2·body</sub> ／ 身體 <sub>noun·A1·body</sub> ／ 拇指 <sub>noun·A2·body</sub> ／ **腿** <sub>noun·A1·body</sub> |
| 14 | turista <sub>noun·A2·travel</sub> | 小冊子 <sub>noun·B1·travel</sub> ／ 行程 <sub>noun·B1·travel</sub> ／ 船槳 <sub>noun·B1·travel</sub> ／ **遊客** <sub>noun·A2·travel</sub> |
| 15 | desempleo <sub>noun·B1·work</sub> | 太空人 <sub>noun·A2·work</sub> ／ **失業** <sub>noun·B1·work</sub> ／ 同事 <sub>noun·B1·work</sub> ／ 技能 <sub>noun·B1·work</sub> |
| 16 | posteriormente <sub>adv·B2·grammar</sub> | 很少 <sub>adv·B2·grammar</sub> ／ 僅僅 <sub>adv·B2·grammar</sub> ／ 剛好 <sub>adv·B1·grammar</sub> ／ **之後** <sub>adv·B2·grammar</sub> |
| 17 | correr <sub>verb·A1·daily</sub> | 上去；上升 <sub>verb·A2·daily</sub> ／ 住 <sub>verb·A1·daily</sub> ／ **跑** <sub>verb·A1·daily</sub> ／ 睡覺 <sub>verb·A1·daily</sub> |
| 18 | claro <sub>adj·A2·describe</sub> | 巨大 <sub>adj·A2·describe</sub> ／ 不同 <sub>adj·A2·describe</sub> ／ **明亮；清楚** <sub>adj·A2·describe</sub> ／ 下一個 <sub>adj·A2·describe</sub> |
| 19 | mancha <sub>noun·B1·home</sub> | 洞 <sub>noun·B1·home</sub> ／ **污漬** <sub>noun·B1·home</sub> ／ 電視 <sub>noun·A2·home</sub> ／ 書架 <sub>noun·B1·home</sub> |
| 20 | resistencia <sub>noun·B2·sports</sub> | 攀岩 <sub>noun·B2·sports</sub> ／ 賽事 <sub>noun·B2·sports</sub> ／ 網；網路 <sub>noun·B1·sports</sub> ／ **耐力** <sub>noun·B2·sports</sub> |
| 21 | leche <sub>noun·A1·food</sub> | **牛奶** <sub>noun·A1·food</sub> ／ 蛋糕；派 <sub>noun·A2·food</sub> ／ 水 <sub>noun·A1·food</sub> ／ 水果 <sub>noun·A1·food</sub> |
| 22 | tigre <sub>noun·A2·animals</sub> | 獅子 <sub>noun·A2·animals</sub> ／ **老虎** <sub>noun·A2·animals</sub> ／ 鳥 <sub>noun·A1·animals</sub> ／ 大象 <sub>noun·A2·animals</sub> |
| 23 | timidez <sub>noun·B1·feelings</sub> | 鄉愁 <sub>noun·B1·feelings</sub> ／ 精神 <sub>noun·B1·feelings</sub> ／ **害羞** <sub>noun·B1·feelings</sub> ／ 笑容 <sub>noun·B1·feelings</sub> |
| 24 | inventar <sub>verb·B2·science</sub> | 做實驗 <sub>verb·B2·science</sub> ／ 按壓 <sub>verb·B1·science</sub> ／ 測量 <sub>verb·B2·science</sub> ／ **發明** <sub>verb·B2·science</sub> |
| 25 | vaca <sub>noun·A1·animals</sub> | 長頸鹿 <sub>noun·A2·animals</sub> ／ **母牛** <sub>noun·A1·animals</sub> ／ 貓 <sub>noun·A1·animals</sub> ／ 老鼠 <sub>noun·A2·animals</sub> |
| 26 | gafas <sub>noun·A2·clothes</sub> | **眼鏡** <sub>noun·A2·clothes</sub> ／ 雨傘 <sub>noun·A2·clothes</sub> ／ 布料 <sub>noun·B1·clothes</sub> ／ 裙子 <sub>noun·A2·clothes</sub> |
| 27 | aplaudir <sub>verb·B1·hobby</sub> | 收集 <sub>verb·B1·hobby</sub> ／ 排練 <sub>verb·B1·hobby</sub> ／ **鼓掌** <sub>verb·B1·hobby</sub> ／ 釣魚 <sub>verb·A2·hobby</sub> |
| 28 | estabilizar <sub>verb·B2·abstract</sub> | 縮短 <sub>verb·B2·abstract</sub> ／ 預先 <sub>verb·B2·abstract</sub> ／ 波動 <sub>verb·B2·abstract</sub> ／ **穩定** <sub>verb·B2·abstract</sub> |
| 29 | palabra <sub>noun·A1·school</sub> | **單字** <sub>noun·A1·school</sub> ／ 尺 <sub>noun·A2·school</sub> ／ 紙 <sub>noun·A2·school</sub> ／ 橡皮擦 <sub>noun·A2·school</sub> |
| 30 | dormitorio <sub>noun·A2·home</sub> | **臥室** <sub>noun·A2·home</sub> ／ 電視 <sub>noun·A2·home</sub> ／ 床單 <sub>noun·A2·home</sub> ／ 燈 <sub>noun·A2·home</sub> |
| 31 | titular <sub>noun·B1·society</sub> | 自由 <sub>noun·B1·society</sub> ／ 共處 <sub>noun·B2·society</sub> ／ **頭條** <sub>noun·B1·society</sub> ／ 刻板印象 <sub>noun·B2·society</sub> |
| 32 | culpa <sub>noun·B2·psychology</sub> | 心理創傷 <sub>noun·B2·psychology</sub> ／ 感受 <sub>noun·B2·psychology</sub> ／ 自尊心 <sub>noun·B2·psychology</sub> ／ **罪惡感** <sub>noun·B2·psychology</sub> |
| 33 | teléfono <sub>noun·A1·home</sub> | **電話** <sub>noun·A1·home</sub> ／ 微波爐 <sub>noun·A2·home</sub> ／ 毛巾 <sub>noun·A2·home</sub> ／ 天花板；屋頂 <sub>noun·A2·home</sub> |
| 34 | entrenar <sub>verb·A2·sport</sub> | 放棄 <sub>verb·B1·sport</sub> ／ 伸展 <sub>verb·B1·sport</sub> ／ **訓練** <sub>verb·A2·sport</sub> ／ 輸 <sub>verb·A2·sport</sub> |
| 35 | despierto <sub>adj·B1·health</sub> | 健康的 <sub>adj·B1·health</sub> ／ 有益健康 <sub>adj·B2·health</sub> ／ **醒著的** <sub>adj·B1·health</sub> ／ 有效的 <sub>adj·B1·health</sub> |
| 36 | mantel <sub>noun·B2·food</sub> | **桌布** <sub>noun·B2·food</sub> ／ 托盤 <sub>noun·B2·food</sub> ／ 蝦 <sub>noun·B2·food</sub> ／ 一塊 <sub>noun·B1·food</sub> |
| 37 | qué <sub>pron·A1·question</sub> | 誰 <sub>pron·A1·question</sub> ／ **什麼** <sub>pron·A1·question</sub> ／ 這個 <sub>pron·A2·grammar</sub> ／ 我們 <sub>pron·A2·grammar</sub> |
| 38 | cómodo <sub>adj·A2·describe</sub> | 空閒；自由的 <sub>adj·A2·describe</sub> ／ 容易 <sub>adj·A1·describe</sub> ／ 深 <sub>adj·A2·describe</sub> ／ **舒適** <sub>adj·A2·describe</sub> |
| 39 | grifo <sub>noun·B1·home</sub> | **水龍頭** <sub>noun·B1·home</sub> ／ 電視 <sub>noun·A2·home</sub> ／ 牆壁 <sub>noun·A2·home</sub> ／ 抹布 <sub>noun·B2·home</sub> |
| 40 | aparentemente <sub>adv·B2·opinion</sub> | 無疑 <sub>adv·B2·opinion</sub> ／ **表面上** <sub>adv·B2·opinion</sub> ／ 極其 <sub>adv·B2·opinion</sub> ／ 絕對 <sub>adv·B2·opinion</sub> |
| 41 | llover <sub>verb·A1·weather</sub> | 吠叫 <sub>verb·A2·animals</sub> ／ **下雨** <sub>verb·A1·weather</sub> ／ 下雪 <sub>verb·A2·weather</sub> ／ 掉落 <sub>verb·A2·nature</sub> |
| 42 | teatro <sub>noun·A2·hobby</sub> | 音樂 <sub>noun·A1·hobby</sub> ／ **劇場** <sub>noun·A2·hobby</sub> ／ 健行 <sub>noun·B1·hobby</sub> ／ 西洋棋 <sub>noun·B1·hobby</sub> |
| 43 | ambicioso <sub>adj·B1·character</sub> | 靈巧 <sub>adj·B1·character</sub> ／ **有野心** <sub>adj·B1·character</sub> ／ 膽小 <sub>adj·B1·character</sub> ／ 粗魯 <sub>adj·B1·character</sub> |
| 44 | arcilla <sub>noun·B2·hobbies</sub> | 自己動手做 <sub>noun·B2·hobbies</sub> ／ 消遣 <sub>noun·B2·hobbies</sub> ／ **黏土** <sub>noun·B2·hobbies</sub> ／ 收藏家 <sub>noun·B2·hobbies</sub> |
| 45 | necesitar <sub>verb·A1·action</sub> | **需要** <sub>verb·A1·action</sub> ／ 結束 <sub>verb·A1·action</sub> ／ 等 <sub>verb·A1·action</sub> ／ 做 <sub>verb·A1·action</sub> |
| 46 | levantar <sub>verb·A2·daily</sub> | 拿走；脫掉 <sub>verb·A2·daily</sub> ／ **舉起；抬高** <sub>verb·A2·daily</sub> ／ 接受 <sub>verb·A2·daily</sub> ／ 利用 <sub>verb·B1·daily</sub> |
| 47 | inversión <sub>noun·B1·money</sub> | 收銀員 <sub>noun·B2·money</sub> ／ **投資** <sub>noun·B1·money</sub> ／ 退款 <sub>noun·B2·money</sub> ／ 分期款 <sub>noun·B2·money</sub> |
| 48 | no obstante <sub>phrase·B2·opinion</sub> | **儘管如此** <sub>phrase·B2·opinion</sub> ／ 也就是說 <sub>phrase·B2·opinion</sub> ／ 一方面 <sub>phrase·B2·opinion</sub> ／ 依我看 <sub>phrase·B2·opinion</sub> |
| 49 | mujer <sub>noun·A1·family</sub> | 嬰兒 <sub>noun·A1·family</sub> ／ **女人** <sub>noun·A1·family</sub> ／ 兄弟 <sub>noun·A1·family</sub> ／ 姐妹 <sub>noun·A1·family</sub> |
| 50 | cuándo <sub>adv·A2·daily</sub> | **何時** <sub>adv·A2·daily</sub> ／ 只 <sub>adv·B1·daily</sub> ／ 想必 <sub>adv·B1·daily</sub> ／ 不好地 <sub>adv·A2·daily</sub> |

## zh

| # | 題目 | 選項 |
|---|---|---|
| 1 | 冷 (lěng) <sub>adj·A1·weather</sub> | warm <sub>adj·A1·weather</sub> ／ cloudy <sub>adj·A2·nature</sub> ／ hot <sub>adj·A1·weather</sub> ／ **cold** <sub>adj·A1·weather</sub> |
| 2 | 门票 (ménpiào) <sub>noun·A2·travel</sub> | parking lot <sub>noun·B1·travel</sub> ／ direction <sub>noun·B1·travel</sub> ／ **admission ticket** <sub>noun·A2·travel</sub> ／ steamship <sub>noun·A2·travel</sub> |
| 3 | 感动 (gǎndòng) <sub>adj·B1·relationships</sub> | mature <sub>adj·B1·relationships</sub> ／ **moved** <sub>adj·B1·relationships</sub> ／ satisfied <sub>adj·B1·relationships</sub> ／ gentle <sub>adj·B1·relationships</sub> |
| 4 | 陆续 (lùxù) <sub>adv·B2·daily</sub> | not necessarily <sub>adv·B2·daily</sub> ／ repeatedly <sub>adv·B2·daily</sub> ／ consecutively <sub>adv·B1·daily</sub> ／ **one after another** <sub>adv·B2·daily</sub> |
| 5 | 看 (kàn) <sub>verb·A1·daily</sub> | **look** <sub>verb·A1·daily</sub> ／ phone <sub>verb·A1·daily</sub> ／ peek；sneak a look <sub>verb·A2·daily</sub> ／ carry <sub>verb·A2·daily</sub> |
| 6 | 明年 (míngnián) <sub>noun·A2·time</sub> | yesterday <sub>noun·A1·time</sub> ／ calendar <sub>noun·B1·time</sub> ／ afternoon <sub>noun·A2·time</sub> ／ **next year** <sub>noun·A2·time</sub> |
| 7 | 随时 (suíshí) <sub>adv·B1·ideas</sub> | unexpectedly <sub>adv·B1·ideas</sub> ／ **at any time** <sub>adv·B1·ideas</sub> ／ originally <sub>adv·B1·ideas</sub> ／ more and more <sub>adv·B1·ideas</sub> |
| 8 | 行业 (hángyè) <sub>noun·B2·business</sub> | enterprise <sub>noun·B2·business</sub> ／ commerce <sub>noun·B2·business</sub> ／ **line of business** <sub>noun·B2·business</sub> ／ production cost <sub>noun·B2·business</sub> |
| 9 | 哭 (kū) <sub>verb·A1·feeling</sub> | love <sub>verb·A1·feeling</sub> ／ laugh；smile <sub>verb·A1·feeling</sub> ／ like <sub>verb·A1·feeling</sub> ／ **cry** <sub>verb·A1·feeling</sub> |
| 10 | 马路 (mǎlù) <sub>noun·A2·city</sub> | **road** <sub>noun·A2·city</sub> ／ beside；next to <sub>noun·A2·city</sub> ／ street <sub>noun·A2·city</sub> ／ building <sub>noun·A2·city</sub> |
| 11 | 油 (yóu) <sub>noun·B1·food</sub> | cake <sub>noun·A2·food</sub> ／ **oil** <sub>noun·B1·food</sub> ／ napkin <sub>noun·B1·food</sub> ／ dessert <sub>noun·B2·food</sub> |
| 12 | 桥梁 (qiáoliáng) <sub>noun·B2·city</sub> | expressway <sub>noun·B2·city</sub> ／ food market <sub>noun·B1·city</sub> ／ driver's license <sub>noun·B1·city</sub> ／ **bridge structure** <sub>noun·B2·city</sub> |
| 13 | 书 (shū) <sub>noun·A1·school</sub> | school <sub>noun·A1·school</sub> ／ **book** <sub>noun·A1·school</sub> ／ pinyin <sub>noun·A2·school</sub> ／ paragraph <sub>noun·A2·school</sub> |
| 14 | 阳光 (yángguāng) <sub>noun·A2·nature</sub> | star <sub>noun·A2·nature</sub> ／ **sunshine** <sub>noun·A2·nature</sub> ／ eagle；hawk <sub>noun·A2·nature</sub> ／ heavy snow <sub>noun·A2·nature</sub> |
| 15 | 辞职 (cízhí) <sub>verb·B1·work</sub> | **resign** <sub>verb·B1·work</sub> ／ estimate <sub>verb·B2·work</sub> ／ strive for <sub>verb·B2·work</sub> ／ submit <sub>verb·B1·work</sub> |
| 16 | 模式 (móshì) <sub>noun·B2·ideas</sub> | challenge <sub>noun·B2·ideas</sub> ／ **pattern** <sub>noun·B2·ideas</sub> ／ principle <sub>noun·B2·ideas</sub> ／ background <sub>noun·B1·ideas</sub> |
| 17 | 红 (hóng) <sub>adj·A1·color</sub> | yellow <sub>adj·A1·colour</sub> ／ black <sub>adj·A1·colour</sub> ／ **red** <sub>adj·A1·color</sub> ／ bright <sub>adj·A2·home</sub> |
| 18 | 可乐 (kělè) <sub>noun·A2·food</sub> | peach <sub>noun·A2·food</sub> ／ lamb <sub>noun·A2·food</sub> ／ **cola** <sub>noun·A2·food</sub> ／ ice cream <sub>noun·A2·food</sub> |
| 19 | 抓住 (zhuāzhù) <sub>verb·B1·body</sub> | **grab hold of** <sub>verb·B1·body</sub> ／ swallow <sub>verb·A2·body</sub> ／ slip and fall <sub>verb·B1·body</sub> ／ turn around <sub>verb·B1·body</sub> |
| 20 | 经理 (jīnglǐ) <sub>noun·B2·work</sub> | firefighter <sub>noun·B1·work</sub> ／ form；table <sub>noun·B1·work</sub> ／ **manager** <sub>noun·B2·work</sub> ／ ability <sub>noun·B1·work</sub> |
| 21 | 热 (rè) <sub>adj·A1·weather</sub> | sunny <sub>adj·A2·nature</sub> ／ cold <sub>adj·A1·weather</sub> ／ warm <sub>adj·A1·weather</sub> ／ **hot** <sub>adj·A1·weather</sub> |
| 22 | 叉子 (chāzi) <sub>noun·A2·food</sub> | **fork** <sub>noun·A2·food</sub> ／ corn <sub>noun·B1·food</sub> ／ candy <sub>noun·A2·food</sub> ／ vegetable <sub>noun·A1·food</sub> |
| 23 | 热身 (rèshēn) <sub>verb·B1·sport</sub> | **to warm up** <sub>verb·B1·sport</sub> ／ do exercise <sub>verb·B1·sport</sub> ／ to play football <sub>verb·B1·sport</sub> ／ to hike <sub>verb·A2·sport</sub> |
| 24 | 进口 (jìnkǒu) <sub>verb·B2·economy</sub> | **import** <sub>verb·B2·economy</sub> ／ lower <sub>verb·B2·economy</sub> ／ grow <sub>verb·B2·economy</sub> ／ supply <sub>verb·B2·economy</sub> |
| 25 | 绿 (lǜ) <sub>adj·A1·colour</sub> | blue <sub>adj·A1·colour</sub> ／ white <sub>adj·A1·colour</sub> ／ yellow <sub>adj·A1·colour</sub> ／ **green** <sub>adj·A1·colour</sub> |
| 26 | 宝藏 (bǎozàng) <sub>noun·A2·money</sub> | **treasure** <sub>noun·A2·money</sub> ／ cash <sub>noun·B1·money</sub> ／ sample <sub>noun·B1·money</sub> ／ crisis <sub>noun·B1·money</sub> |
| 27 | 模糊 (móhu) <sub>adj·B1·daily</sub> | **blurry** <sub>adj·B1·daily</sub> ／ brand new <sub>adj·B2·daily</sub> ／ accidental <sub>adj·B2·daily</sub> ／ troublesome <sub>adj·B1·daily</sub> |
| 28 | 恐惧 (kǒngjù) <sub>noun·B2·psychology</sub> | motive <sub>noun·B2·psychology</sub> ／ desire <sub>noun·B2·psychology</sub> ／ **fear** <sub>noun·B2·psychology</sub> ／ emotions <sub>noun·B2·psychology</sub> |
| 29 | 面条 (miàntiáo) <sub>noun·A1·food</sub> | **noodles** <sub>noun·A1·food</sub> ／ tangerine <sub>noun·A2·food</sub> ／ chestnut <sub>noun·A2·food</sub> ／ restaurant <sub>noun·A2·food</sub> |
| 30 | 所以 (suǒyǐ) <sub>conj·A2·grammar</sub> | then <sub>conj·A2·grammar</sub> ／ **so** <sub>conj·A2·grammar</sub> ／ or <sub>conj·A2·grammar</sub> ／ if <sub>conj·A2·grammar</sub> |
| 31 | 海报 (hǎibào) <sub>noun·B1·daily</sub> | glasses <sub>noun·B1·daily</sub> ／ **poster** <sub>noun·B1·daily</sub> ／ age <sub>noun·B1·daily</sub> ／ green <sub>noun·A2·daily</sub> |
| 32 | 典型 (diǎnxíng) <sub>adj·B2·daily</sub> | sufficient <sub>adj·B2·daily</sub> ／ **typical** <sub>adj·B2·daily</sub> ／ average <sub>adj·B1·daily</sub> ／ soft <sub>adj·B2·daily</sub> |
| 33 | 给 (gěi) <sub>verb·A1·action</sub> | tell <sub>verb·A1·action</sub> ／ know <sub>verb·A1·action</sub> ／ return <sub>verb·A1·action</sub> ／ **give** <sub>verb·A1·action</sub> |
| 34 | 公交车 (gōngjiāochē) <sub>noun·A2·travel</sub> | map <sub>noun·A2·travel</sub> ／ holiday <sub>noun·A2·travel</sub> ／ scenery <sub>noun·B1·travel</sub> ／ **bus** <sub>noun·A2·travel</sub> |
| 35 | 乒乓球 (pīngpāngqiú) <sub>noun·B1·sport</sub> | basketball <sub>noun·A2·sport</sub> ／ **table tennis** <sub>noun·B1·sport</sub> ／ swimming pool <sub>noun·B1·sport</sub> ／ tai chi <sub>noun·B1·sport</sub> |
| 36 | 威胁 (wēixié) <sub>verb·B2·law</sub> | guarantee <sub>verb·B2·law</sub> ／ violate <sub>verb·B2·law</sub> ／ **threaten** <sub>verb·B2·law</sub> ／ defraud <sub>verb·B2·law</sub> |
| 37 | 东西 (dōngxi) <sub>noun·A1·home</sub> | main gate <sub>noun·A2·home</sub> ／ **thing** <sub>noun·A1·home</sub> ／ window <sub>noun·A1·home</sub> ／ computer <sub>noun·A1·home</sub> |
| 38 | 担心 (dānxīn) <sub>verb·A2·feelings</sub> | to applaud <sub>verb·B1·feelings</sub> ／ dislike <sub>verb·A2·feelings</sub> ／ **worry** <sub>verb·A2·feelings</sub> ／ admire <sub>verb·B1·feelings</sub> |
| 39 | 其次 (qícì) <sub>adv·B1·daily</sub> | hurry up <sub>adv·A2·daily</sub> ／ **secondly** <sub>adv·B1·daily</sub> ／ a bit <sub>adv·A2·daily</sub> ／ of course <sub>adv·A2·daily</sub> |
| 40 | 自动 (zìdòng) <sub>adj·B2·technology</sub> | practical <sub>adj·B2·technology</sub> ／ **automatic** <sub>adj·B2·technology</sub> ／ wireless <sub>adj·B2·technology</sub> ／ backward <sub>adj·B2·technology</sub> |
| 41 | 弟弟 (dìdi) <sub>noun·A1·family</sub> | maternal uncle <sub>noun·A2·family</sub> ／ **younger brother** <sub>noun·A1·family</sub> ／ older cousin <sub>noun·A2·family</sub> ／ maternal grandma <sub>noun·A2·family</sub> |
| 42 | 兄弟 (xiōngdì) <sub>noun·A2·family</sub> | maternal grandpa <sub>noun·A2·family</sub> ／ **brothers** <sub>noun·A2·family</sub> ／ younger brother <sub>noun·A1·family</sub> ／ parents <sub>noun·A2·family</sub> |
| 43 | 导游 (dǎoyóu) <sub>noun·B1·travel</sub> | suitcase <sub>noun·A2·travel</sub> ／ camping <sub>noun·B1·travel</sub> ／ **tour guide** <sub>noun·B1·travel</sub> ／ lighthouse <sub>noun·B1·travel</sub> |
| 44 | 允许 (yǔnxǔ) <sub>verb·B2·society</sub> | to organise <sub>verb·B1·society</sub> ／ **permit** <sub>verb·B2·society</sub> ／ uphold；safeguard <sub>verb·B2·society</sub> ／ restrict <sub>verb·B2·society</sub> |
| 45 | 黄 (huáng) <sub>adj·A1·colour</sub> | blue <sub>adj·A1·colour</sub> ／ white <sub>adj·A1·colour</sub> ／ **yellow** <sub>adj·A1·colour</sub> ／ black <sub>adj·A1·colour</sub> |
| 46 | 医药 (yīyào) <sub>noun·A2·health</sub> | **medicine** <sub>noun·A2·health</sub> ／ body temperature <sub>noun·B1·health</sub> ／ dentist <sub>noun·A2·health</sub> ／ bandage <sub>noun·B1·health</sub> |
| 47 | 察觉 (chájué) <sub>verb·B1·ideas</sub> | **detect；notice** <sub>verb·B1·ideas</sub> ／ look into <sub>verb·B2·ideas</sub> ／ lose <sub>verb·B1·ideas</sub> ／ increase <sub>verb·B1·ideas</sub> |
| 48 | 治安 (zhì'ān) <sub>noun·B2·society</sub> | institution <sub>noun·B2·society</sub> ／ social stratum <sub>noun·B2·society</sub> ／ hidden danger <sub>noun·B2·society</sub> ／ **public order** <sub>noun·B2·society</sub> |
| 49 | 休息 (xiūxi) <sub>verb·A1·daily</sub> | **rest** <sub>verb·A1·daily</sub> ／ to walk <sub>verb·A2·daily</sub> ／ peek；sneak a look <sub>verb·A2·daily</sub> ／ to open <sub>verb·A2·daily</sub> |
| 50 | 马 (mǎ) <sub>noun·A2·animals</sub> | dragon <sub>noun·B1·animals</sub> ／ fish <sub>noun·A1·animals</sub> ／ **horse** <sub>noun·A2·animals</sub> ／ bird's nest <sub>noun·A2·animals</sub> |
