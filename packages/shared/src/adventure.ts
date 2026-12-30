/**
 * Adventure chapters (design doc §5.2.2 / §5.2.3, milestone M10). A chapter has a life theme, 12 new words
 * introduced 3 at a time (stages 1-4), two mixed stages (5-6) and the chapter boss. Monsters also answer, so
 * every hit has a reason; their HP and skill rise through the chapter. Played offline on the normal engine.
 * Stars: win / 80%+ correct / no timeouts.
 */
import type { BotProfile } from "./bot.js";
import type { BattleStats } from "./protocol.js";
import type { Cefr, LearningLang } from "./types.js";

export interface StageSpec {
  id: string;
  /** Monster sprite key (monsters.ts) and its i18n name key. */
  monster: string;
  hp: number;
  bot: BotProfile;
  /** Indexes into the chapter's word list introduced (with new-word cards) before this stage. */
  newWords: number[];
  /**
   * The monster's own words (小黑 2026-12-03: "每章打怪的時候都是喊跟那個怪物相關的單字"): the battle asks mostly these,
   * and the hero shouts each one it gets right. Stages 1-4: the words it brings (= newWords); mixed stages: two earlier
   * monsters' words.
   */
  ownWords?: number[];
}

export interface ChapterSpec {
  id: string;
  titleKey: string;
  /** The chapter's words per learning language (lemmas; each must exist at A1 in the bank). */
  words: Record<LearningLang, string[]>;
  stages: StageSpec[];
  /** Boss id (boss.ts) unlocked after the last stage. */
  boss: string;
  /** Furniture given once for beating the chapter boss (design doc §5.2.2), plus the chapter badge. */
  rewardItem: string;
  /** CEFR levels the chapter's battles draw from (its words, then fillers). */
  levels: Cefr[];
  /** The chapter whose boss must be beaten first. */
  requires?: string;
}

export const CHAPTERS: ChapterSpec[] = [
  {
    id: "ch1",
    titleKey: "adv.ch1",
    // food & drink first (design doc §5.2.2 example: "my daily life"); the same 12 meanings in each language
    words: {
      en: ["water", "milk", "tea", "bread", "egg", "rice", "apple", "fruit", "fish", "meat", "coffee", "breakfast"],
      ja: ["水", "牛乳", "お茶", "パン", "卵", "ご飯", "りんご", "果物", "魚", "肉", "コーヒー", "朝ご飯"],
      es: ["agua", "leche", "té", "pan", "huevo", "arroz", "manzana", "fruta", "pescado", "carne", "café", "desayuno"],
      zh: ["水", "牛奶", "茶", "面包", "鸡蛋", "米饭", "苹果", "水果", "鱼", "肉", "咖啡", "早饭"],
    },
    // Four sub-themes of 3 words (docs/單字與關卡.md, draft G in docs/通關與小主題.html; 小黑 has not answered G/H yet).
    // Only the index groups changed, so the word list, saves and stage ids stay as they were. Stages 1-1..1-5 use the
    // drawn 麵包谷 monsters (art thread 2026-12-04); 1-6 and the boss keep stand-ins until theirs are redrawn.
    stages: [
      // ① 烤麵包島 bread, egg, breakfast -> 荷包蛋史萊姆 (fried-egg slime)
      { id: "1-1", monster: "breadBun", hp: 60, bot: { rating: 900, accuracy: 0.4, meanMs: 5000 }, newWords: [3, 4, 11] },
      // ② 牛奶茶河 milk, tea, water -> 茶壺精 (teapot spirit)
      { id: "1-2", monster: "teapotSprite", hp: 70, bot: { rating: 920, accuracy: 0.42, meanMs: 4800 }, newWords: [1, 2, 0] },
      // ③ 雲上果園 apple, fruit, coffee -> 蘋果毛毛蟲 (apple caterpillar)
      { id: "1-3", monster: "appleCaterpillar", hp: 80, bot: { rating: 950, accuracy: 0.45, meanMs: 4600 }, newWords: [6, 7, 10] },
      // ④ 便當島 rice, fish, meat -> 便當寶箱怪 (lunchbox mimic; replaces the rice-ball monster)
      { id: "1-4", monster: "bentoMimic", hp: 90, bot: { rating: 980, accuracy: 0.48, meanMs: 4400 }, newWords: [5, 8, 9] },
      // mixed ①+② -> 牛奶吐司兔 (milk-toast rabbit), on the toast-crust pier
      { id: "1-5", monster: "milkToastBunny", hp: 100, bot: { rating: 1000, accuracy: 0.5, meanMs: 4200 }, newWords: [], ownWords: [3, 4, 11, 1, 2, 0] },
      // mixed ③+④ -> 果醬烏鴉 (jam crow), on the cloud bridge
      { id: "1-6", monster: "jamCrow", hp: 110, bot: { rating: 1050, accuracy: 0.52, meanMs: 4100 }, newWords: [], ownWords: [6, 7, 10, 5, 8, 9] },
    ],
    // boss: 早餐大廚 (breakfast chef), same 3-phase rules as the gatekeeper
    boss: "breakfastChef",
    rewardItem: "harvest_basket",
    levels: ["A1"],
  },
  {
    id: "ch2",
    titleKey: "adv.ch2",
    // 浮空學院 (school), words-line plan /mnt/project-files/wordmoor-levels/ch2-skyacademy-a1.json (12/04): four sub-themes
    // of 3 words; "study" became "learn" there. Monsters are the old C art until the 浮空學院 redraws arrive.
    words: {
      en: ["pencil", "write", "homework", "teacher", "student", "school", "book", "read", "library", "question", "learn", "friend"],
      ja: ["鉛筆", "書く", "宿題", "先生", "学生", "学校", "本", "読む", "図書館", "質問", "習う", "友達"],
      es: ["lápiz", "escribir", "tarea", "profesor", "estudiante", "escuela", "libro", "leer", "biblioteca", "pregunta", "aprender", "amigo"],
      zh: ["铅笔", "写", "作业", "老师", "学生", "学校", "书", "读", "图书馆", "问题", "学", "朋友"],
    },
    stages: [
      // ① 紙飛機橋 -> 鉛筆鳥 (partner)
      { id: "2-1", monster: "pencilBird", hp: 70, bot: { rating: 950, accuracy: 0.45, meanMs: 4700 }, newWords: [0, 1, 2] },
      // ② 黑板教室 -> 粉筆精
      { id: "2-2", monster: "chalkSprite", hp: 80, bot: { rating: 980, accuracy: 0.47, meanMs: 4500 }, newWords: [3, 4, 5] },
      // ③ 飛書圖書館 -> 書包寶箱怪
      { id: "2-3", monster: "schoolbagMimic", hp: 90, bot: { rating: 1000, accuracy: 0.5, meanMs: 4300 }, newWords: [6, 7, 8] },
      // ④ 齒輪鐘樓 -> 橡皮擦史萊姆
      { id: "2-4", monster: "eraserSlime", hp: 100, bot: { rating: 1030, accuracy: 0.52, meanMs: 4200 }, newWords: [9, 10, 11] },
      // mixed ①+② -> 算盤蟹; mixed ③+④ -> 銅鐘石像
      { id: "2-5", monster: "abacusCrab", hp: 110, bot: { rating: 1060, accuracy: 0.54, meanMs: 4100 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
      { id: "2-6", monster: "bellGolem", hp: 120, bot: { rating: 1100, accuracy: 0.56, meanMs: 4000 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
    ],
    // boss: 時鐘守衛 (ch2_boss_clock_guard)
    boss: "clockkeeper",
    rewardItem: "school_bell",
    levels: ["A1", "A2"],
    requires: "ch1",
  },
  {
    id: "ch3",
    titleKey: "adv.ch3",
    // 蝸牛鐵道 (transport and places), words-line plan ch3-snailrail-a1.json (12/04); redrawn monsters coming in one by one
    // (車票蛾, 地圖卷軸怪, 橋龜 12/29, 錢包怪, 路燈精靈, 鐵軌蝸牛, 蝸牛站長 12/30), old C monsters until then
    words: {
      en: ["ticket", "train", "bus", "map", "street", "city", "bridge", "park", "hospital", "money", "shop", "airport"],
      ja: ["切符", "電車", "バス", "地図", "通り", "町", "橋", "公園", "病院", "お金", "店", "空港"],
      es: ["billete", "tren", "autobús", "mapa", "calle", "ciudad", "puente", "parque", "hospital", "dinero", "tienda", "aeropuerto"],
      zh: ["车票", "火车", "公共汽车", "地图", "街", "城市", "桥", "公园", "医院", "钱", "商店", "机场"],
    },
    stages: [
      // ① 車票蛾 (partner) ② 地圖卷軸怪 ③ 橋龜 ④ 錢包怪; mixed ①+② 路燈精靈, ③+④ 鐵軌蝸牛 (id busSnail)
      { id: "3-1", monster: "ticketMoth", hp: 80, bot: { rating: 1000, accuracy: 0.48, meanMs: 4500 }, newWords: [0, 1, 2] },
      { id: "3-2", monster: "mapScroll", hp: 90, bot: { rating: 1030, accuracy: 0.5, meanMs: 4400 }, newWords: [3, 4, 5] },
      { id: "3-3", monster: "bridgeTurtle", hp: 100, bot: { rating: 1060, accuracy: 0.52, meanMs: 4300 }, newWords: [6, 7, 8] },
      { id: "3-4", monster: "coinPurse", hp: 110, bot: { rating: 1090, accuracy: 0.54, meanMs: 4200 }, newWords: [9, 10, 11] },
      { id: "3-5", monster: "lampSprite", hp: 120, bot: { rating: 1120, accuracy: 0.56, meanMs: 4100 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
      { id: "3-6", monster: "busSnail", hp: 130, bot: { rating: 1150, accuracy: 0.58, meanMs: 4000 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
    ],
    // boss: 蝸牛站長 (ch3_boss_snail_master)
    boss: "stationmaster",
    rewardItem: "travel_trunk",
    levels: ["A1", "A2"],
    requires: "ch2",
  },
  {
    id: "ch4",
    titleKey: "adv.ch4",
    // 天氣工坊 (weather and seasons), words-line plan ch4-weatherworks-a1.json (12/04); old C monsters until the redraws
    words: {
      en: ["rain", "cloud", "weather", "sun", "hot", "summer", "snow", "cold", "winter", "wind", "autumn", "spring"],
      ja: ["雨", "雲", "天気", "太陽", "暑い", "夏", "雪", "寒い", "冬", "風", "秋", "春"],
      es: ["lluvia", "nube", "clima", "sol", "caluroso", "verano", "nieve", "frío", "invierno", "viento", "otoño", "primavera"],
      zh: ["雨", "云", "天气", "太阳", "热", "夏天", "雪", "冷", "冬天", "风", "秋天", "春天"],
    },
    stages: [
      // ① 雨雲 ② 向日葵小鬼 ③ 雪兔 ④ 落葉狐; mixed ①+② 雷鼓, ③+④ 霜貓頭鷹 (the wind kite stands in)
      { id: "4-1", monster: "rainCloud", hp: 90, bot: { rating: 1050, accuracy: 0.5, meanMs: 4400 }, newWords: [0, 1, 2] },
      { id: "4-2", monster: "sunflowerImp", hp: 100, bot: { rating: 1080, accuracy: 0.52, meanMs: 4300 }, newWords: [3, 4, 5] },
      { id: "4-3", monster: "snowBunny", hp: 110, bot: { rating: 1110, accuracy: 0.54, meanMs: 4200 }, newWords: [6, 7, 8] },
      { id: "4-4", monster: "leafFox", hp: 120, bot: { rating: 1140, accuracy: 0.56, meanMs: 4100 }, newWords: [9, 10, 11] },
      { id: "4-5", monster: "thunderDrum", hp: 130, bot: { rating: 1170, accuracy: 0.58, meanMs: 4000 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
      { id: "4-6", monster: "frostOwl", hp: 140, bot: { rating: 1200, accuracy: 0.6, meanMs: 3900 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
    ],
    // boss: 工坊長 (ch4_boss_workshop_master)
    boss: "seasonKeeper",
    rewardItem: "weather_vane",
    levels: ["A1", "A2"],
    requires: "ch3",
  },
];

/**
 * Chapter 5 鯨背港 (design doc §25), ready but NOT playable: its 6 monsters, the boss 霧笛船長 (fogCaptain, not in
 * boss.ts yet), the reward furniture, the i18n names and the lobby are not made. Turn on CHAPTER5_ENABLED only when
 * those exist; packages/content/test/chapters.test.ts then checks its words against the bank like the others.
 * Words: the words-line plan (12/27 switched to it; checked against the bank in content/test/chapters.test.ts). Earlier: ship, port and duck were swapped,
 * because en has no "ship" or "port", ja 港 is B1, zh 港口 is B2 and ja has no duck. ship -> boat (ja/zh 船, es barco),
 * port -> swim, duck -> animal. Monster keys are proposals (docs/單字與關卡.md); ✎ alternatives wait on decision I.
 */
export const CHAPTER5_DRAFT: ChapterSpec = {
  id: "ch5",
  titleKey: "adv.ch5",
  // words-line plan ch5-whaleport-a1.json (12/04): monsters as named there (keys are proposals until the art exists)
  words: {
    en: ["sea", "beach", "island", "boat", "swim", "bird", "dog", "cat", "rabbit", "horse", "cow", "animal"],
    ja: ["海", "砂浜", "島", "船", "泳ぐ", "鳥", "犬", "猫", "うさぎ", "馬", "牛", "動物"],
    es: ["mar", "playa", "isla", "barco", "nadar", "pájaro", "perro", "gato", "conejo", "caballo", "vaca", "animal"],
    zh: ["海", "沙滩", "岛", "船", "游泳", "鸟", "狗", "猫", "兔子", "马", "牛", "动物"],
  },
  stages: [
    // ① 寄居蟹 ② 海鷗 ③ 迷路毛球團 ④ 拖船河馬; mixed ①+② 漂流瓶精, ③+④ 水獺牧童 (12/30 小黑: amphibious animals instead of seahorses)
    { id: "5-1", monster: "hermitCrab", hp: 100, bot: { rating: 1100, accuracy: 0.52, meanMs: 4300 }, newWords: [0, 1, 2] },
    { id: "5-2", monster: "seagull", hp: 110, bot: { rating: 1130, accuracy: 0.54, meanMs: 4200 }, newWords: [3, 4, 5] },
    { id: "5-3", monster: "fluffPack", hp: 120, bot: { rating: 1160, accuracy: 0.56, meanMs: 4100 }, newWords: [6, 7, 8] },
    { id: "5-4", monster: "tugHippo", hp: 130, bot: { rating: 1190, accuracy: 0.58, meanMs: 4000 }, newWords: [9, 10, 11] },
    { id: "5-5", monster: "bottleSprite", hp: 140, bot: { rating: 1220, accuracy: 0.6, meanMs: 3900 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
    { id: "5-6", monster: "otterRanch", hp: 150, bot: { rating: 1250, accuracy: 0.62, meanMs: 3800 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
  ],
  // proposed BOSSES entry: hp 165, bot { rating 1300, accuracy 0.62, meanMs 4100 }, same phase rules as the others
  boss: "fogCaptain",
  rewardItem: "ship_wheel",
  levels: ["A1", "A2"],
  requires: "ch4",
};

/** Chapter 5 joins CHAPTERS (and so the adventure map, rewards and server checks) only when this is true. */
export const CHAPTER5_ENABLED = true;
if (CHAPTER5_ENABLED) CHAPTERS.push(CHAPTER5_DRAFT);

/**
 * Chapter 6 藥草溫泉鄉 (body and health), words-line plan ch6-hotspring-a1.json (12/04, name words redone 12/29).
 * Locked in the client like 3 to 5 (PLAYABLE_CHAPTERS); its monster art is being drawn (old art stands in until then).
 */
export const CHAPTER6: ChapterSpec = {
  id: "ch6",
  titleKey: "adv.ch6",
  words: {
    en: ["bath", "foot", "knee", "yoga", "stretching", "jogging", "plaster", "first aid", "eye drops", "massage", "body", "nose"],
    ja: ["風呂", "足", "ひざ", "ヨガ", "ストレッチ", "ジョギング", "絆創膏", "応急手当", "目薬", "マッサージ", "体", "鼻"],
    es: ["baño", "pie", "rodilla", "yoga", "estiramiento", "footing", "tirita", "primeros auxilios", "colirio", "masaje", "cuerpo", "nariz"],
    zh: ["洗澡", "脚", "膝盖", "瑜伽", "拉伸", "慢跑", "创可贴", "急救", "眼药水", "按摩", "身体", "鼻子"],
  },
  stages: [
    // ① 泡泡蛙 ② 藥草精 ③ 繃帶小木乃伊 ④ 蒸氣龜; mixed ①+② 藥丸蜂, ③+④ 體溫計鶴
    { id: "6-1", monster: "bubbleFrog", hp: 110, bot: { rating: 1150, accuracy: 0.54, meanMs: 4200 }, newWords: [0, 1, 2] },
    { id: "6-2", monster: "herbSprite", hp: 120, bot: { rating: 1180, accuracy: 0.56, meanMs: 4100 }, newWords: [3, 4, 5] },
    { id: "6-3", monster: "bandageMummy", hp: 130, bot: { rating: 1210, accuracy: 0.58, meanMs: 4000 }, newWords: [6, 7, 8] },
    { id: "6-4", monster: "steamTurtle", hp: 140, bot: { rating: 1240, accuracy: 0.6, meanMs: 3900 }, newWords: [9, 10, 11] },
    { id: "6-5", monster: "pillBee", hp: 150, bot: { rating: 1270, accuracy: 0.62, meanMs: 3800 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
    { id: "6-6", monster: "thermoCrane", hp: 160, bot: { rating: 1300, accuracy: 0.64, meanMs: 3700 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
  ],
  boss: "hotspringSage",
  rewardItem: "hot_spring_bucket",
  levels: ["A1", "A2", "B1"],
  requires: "ch5",
};
CHAPTERS.push(CHAPTER6);

/**
 * Chapter 7 茶杯屋村 (home and daily life), words-line plan ch7-teacupvillage-a1.json. Locked in the client like 3 to 6;
 * its art is being drawn (old art stands in until then).
 */
export const CHAPTER7: ChapterSpec = {
  id: "ch7",
  titleKey: "adv.ch7",
  words: {
    en: ["armchair", "curtain", "bed", "sock", "shoe", "dress", "washing machine", "sponge", "towel", "broom", "attic", "lamp"],
    ja: ["ひじ掛け椅子", "カーテン", "ベッド", "靴下", "靴", "ワンピース", "洗濯機", "スポンジ", "タオル", "ほうき", "屋根裏", "ランプ"],
    es: ["sillón", "cortina", "cama", "calcetín", "zapato", "vestido", "lavadora", "esponja", "toalla", "escoba", "desván", "lámpara"],
    zh: ["扶手椅", "窗帘", "床", "袜子", "鞋子", "连衣裙", "洗衣机", "海绵", "毛巾", "扫帚", "阁楼", "台灯"],
  },
  stages: [
    // ① 茶杯貓 ② 襪子蛇 ③ 肥皂泡幽靈 ④ 掃把小鬼; mixed ①+② 鈕扣甲蟲, ③+④ 枕頭羊
    { id: "7-1", monster: "teacupCat", hp: 120, bot: { rating: 1200, accuracy: 0.56, meanMs: 4100 }, newWords: [0, 1, 2] },
    { id: "7-2", monster: "sockSnake", hp: 130, bot: { rating: 1230, accuracy: 0.58, meanMs: 4000 }, newWords: [3, 4, 5] },
    { id: "7-3", monster: "soapGhost", hp: 140, bot: { rating: 1260, accuracy: 0.6, meanMs: 3900 }, newWords: [6, 7, 8] },
    { id: "7-4", monster: "broomImp", hp: 150, bot: { rating: 1290, accuracy: 0.62, meanMs: 3800 }, newWords: [9, 10, 11] },
    { id: "7-5", monster: "buttonBeetle", hp: 160, bot: { rating: 1320, accuracy: 0.64, meanMs: 3700 }, newWords: [], ownWords: [0, 1, 2, 3, 4, 5] },
    { id: "7-6", monster: "pillowSheep", hp: 170, bot: { rating: 1350, accuracy: 0.66, meanMs: 3600 }, newWords: [], ownWords: [6, 7, 8, 9, 10, 11] },
  ],
  boss: "wardrobeKeeper",
  rewardItem: "teacup_lamp",
  levels: ["A1", "A2", "B1"],
  requires: "ch6",
};
CHAPTERS.push(CHAPTER7);

/** A chapter is open when it needs nothing, or the chapter it needs has its boss beaten. */
export function chapterUnlocked(chapter: ChapterSpec, stars: Readonly<Record<string, number>>): boolean {
  // the earlier chapter's boss beaten at any fog tier (players placed above A1 start under deeper fog)
  if (!chapter.requires) return true;
  for (let t = 0; t < FOG_TIERS; t++) if ((stars[bossStarId(chapter.requires, t)] ?? 0) > 0) return true;
  return false;
}

export const STAGE_ROUNDS = 10;
/** New words of the stage are asked this much more often than the chapter's other words. */
export const NEW_WORD_WEIGHT = 5;
/** How much more often a stage's monster's own words come up (about 3 in 4 questions). */
export const OWN_WORD_WEIGHT = 8;

/** Stars for a finished stage: win, 80%+ of rounds right, no timeouts. */
export function stageStars(win: boolean, stats: BattleStats): number {
  if (!win) return 0;
  let s = 1;
  if (stats.rounds > 0 && stats.correct / stats.rounds >= 0.8) s++;
  if ((stats.timeouts ?? 0) === 0) s++;
  return s;
}

/** A stage is open when it is the first one or the previous stage has at least one star. */
export function stageUnlocked(chapter: ChapterSpec, index: number, stars: Readonly<Record<string, number>>, tier = 0): boolean {
  return index === 0 || (stars[withTier(chapter.stages[index - 1].id, tier)] ?? 0) > 0;
}

export const bossUnlocked = (chapter: ChapterSpec, stars: Readonly<Record<string, number>>, tier = 0): boolean =>
  (stars[withTier(chapter.stages[chapter.stages.length - 1].id, tier)] ?? 0) > 0;

// ---- fog tiers (小黑 2026-12-04: "15 章，字池隨霧變大") ----------------------------------------------------------------
/**
 * Every chapter is played again under deeper fog: same map and monsters, new words, more of them, harder levels.
 * 0 淡霧 (the chapter's own 12 words) .. 4 霧源. Beating a tier's boss opens the next tier. Stars of tier t > 0 are kept
 * under "<id>@<t>" (stage "1-2@1", boss "ch1-boss@1"), so tier 0 keeps the ids saves already have.
 */
export const FOG_TIERS = 5;
/** CEFR levels the filler questions of a tier come from (tier 0 uses the chapter's own levels). */
export const FOG_TIER_LEVELS: readonly Cefr[][] = [[], ["A2"], ["B1"], ["B2"], ["C1", "B2"]];
/**
 * Answer time taken off each question per tier, in ms (coordinator's pick 12/23: from 深霧 on, about 1 s less;
 * easy to change here). The accessibility "longer answer time" setting is applied first.
 */
export const FOG_TIER_TIME_CUT_MS: readonly number[] = [0, 0, 1000, 1000, 1000];
/** Tint laid over a monster per tier (cool grey-blue fog, thicker each tier; white = none). */
export const FOG_TIER_TINT: readonly number[] = [0xffffff, 0xe3e8eb, 0xcfd7dc, 0xbfc9cf, 0xb0bcc3];

/** Beating a tier's boss earns that chapter's title for the tier ("title.fog<tier>", shown as "<place>・<title>"). */
export const fogTitleKey = (tier: number): string => `title.fog${Math.max(0, Math.min(FOG_TIERS - 1, tier))}`;

export function withTier(id: string, tier: number): string { return tier > 0 ? `${id}@${tier}` : id; }
/** The fog tier of a stage / boss / chapter reference ("1-2@1" -> 1, "1-2" -> 0). */
export function fogTierOf(id: string): number { const m = /@(\d)$/.exec(id); return m ? Number(m[1]) : 0; }
/** The id without its tier ("1-2@1" -> "1-2"). */
export function baseId(id: string): string { return id.replace(/@\d$/, ""); }
/** Star id of a chapter's boss at a tier. */
export const bossStarId = (chapterId: string, tier = 0): string => withTier(`${baseId(chapterId)}-boss`, tier);

/** Tier t of a chapter is open when t is 0 or the boss of tier t-1 is beaten. */
export function fogTierUnlocked(chapter: ChapterSpec, tier: number, stars: Readonly<Record<string, number>>, startTier = 0): boolean {
  if (!Number.isInteger(tier) || tier < 0 || tier >= FOG_TIERS) return false;
  return tier <= startTier || (stars[bossStarId(chapter.id, tier - 1)] ?? 0) > 0;
}

/**
 * The fog tier a player's placement opens from the start (小黑 2026-12-27 picked "依程度開霧層"): A1 light fog,
 * A2 thick, B1 deep, B2 the fog heart, C1 and above the fog source. The shallower tiers stay open to play.
 */
export function startTierForBand(band: Cefr | null | undefined): number {
  const i = band ? (["A1", "A2", "B1", "B2", "C1", "C2"] as Cefr[]).indexOf(band) : 0;
  return Math.max(0, Math.min(FOG_TIERS - 1, i));
}

/** The deepest open tier of a chapter. */
export function deepestFogTier(chapter: ChapterSpec, stars: Readonly<Record<string, number>>, startTier = 0): number {
  let t = 0;
  while (t + 1 < FOG_TIERS && fogTierUnlocked(chapter, t + 1, stars, startTier)) t++;
  return t;
}

/**
 * A stage at a tier: the same monster and adventure rules (pve.ts); what gets harder is the words (more of them,
 * higher levels). Only the id changes, so its stars are kept per tier.
 */
export function stageAtTier(stage: StageSpec, tier: number): StageSpec {
  return tier > 0 ? { ...stage, id: withTier(stage.id, tier) } : stage;
}

/**
 * First-clear rewards (design doc §10.2: one-time 50-200 coins, outside the daily battle cap). Stages are played
 * offline and reported by the client, so the amounts are small and paid once per stage: at most
 * 6 x 50 + 200 = 500 coins per chapter per account.
 */
export const ADVENTURE_REWARDS = { stage: 50, boss: 200 } as const;

/** Every stage id and boss id ("ch1-boss") with its first-clear reward. */
export function adventureRewardFor(rawId: string): number | null {
  if (typeof rawId !== "string" || /@0$/.test(rawId) || fogTierOf(rawId) >= FOG_TIERS || /@/.test(baseId(rawId))) return null;
  const id = baseId(rawId);
  for (const ch of CHAPTERS) {
    if (ch.stages.some((s) => s.id === id)) return ADVENTURE_REWARDS.stage;
    if (id === `${ch.id}-boss`) return ADVENTURE_REWARDS.boss;
  }
  return null;
}

/** Record a clear: keeps the best stars; returns the coins to pay (only the first time). */
export function recordClear(stars: Record<string, number>, id: string, got: number): number {
  const reward = adventureRewardFor(id);
  if (reward === null || !Number.isInteger(got) || got < 1 || got > 3) return 0;
  const first = !(stars[id] > 0);
  stars[id] = Math.max(stars[id] ?? 0, got);
  return first ? reward : 0;
}

/**
 * Whether a clear may be recorded given the stars already kept (server check, 2026-11-28): stages are played offline,
 * so the server cannot see the battle, but it does insist on the unlock order (chapter open, previous stage cleared,
 * boss after the last stage). Together with the one-time reward this caps what a modified client can claim.
 */
export function clearAllowed(rawId: string, stars: Readonly<Record<string, number>>, startTier = 0): boolean {
  if (adventureRewardFor(rawId) === null) return false;
  const id = baseId(rawId), tier = fogTierOf(rawId);
  for (const ch of CHAPTERS) {
    const open = chapterUnlocked(ch, stars) && fogTierUnlocked(ch, tier, stars, startTier);
    const i = ch.stages.findIndex((s) => s.id === id);
    if (i >= 0) return open && stageUnlocked(ch, i, stars, tier);
    if (id === `${ch.id}-boss`) return open && bossUnlocked(ch, stars, tier);
  }
  return false;
}

/** The furniture a first clear gives (chapter boss only), or null. */
export function clearRewardItem(id: string): string | null {
  // the boss's furniture at whichever tier the player beats it first (the server gives it once)
  const ch = CHAPTERS.find((c) => baseId(id) === `${c.id}-boss`);
  return ch ? ch.rewardItem : null;
}
