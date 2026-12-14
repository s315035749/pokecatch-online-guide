<script setup lang="ts">
import { computed, ref } from 'vue';
import PokemonSlot from './PokemonSlot.vue';
import { secretCategory, type SecretCategoryKey } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';

const { t, tf, isEn, localePath } = useLocale();

type CategoryMeta = {
  key: Exclude<SecretCategoryKey, 'all'>;
  title: string;
  titleEn: string;
};

interface SecretItem {
  id: string;
  category: Exclude<SecretCategoryKey, 'all'>;
  title: string;
  titleEn: string;
  region: string;
  regionEn: string;
  location: string;
  locationEn: string;
  cipherType?: string;
  cipherTypeEn?: string;
  cipherText?: string;
  cipherMeaning?: string;
  cipherMeaningEn?: string;
  prereq: string;
  prereqEn: string;
  method: string[];
  methodEn: string[];
  note?: string;
  noteEn?: string;
  link?: string;
  linkLabel?: string;
  linkLabelEn?: string;
  statusTag?: { label: string; labelEn: string; tone: 'ok' | 'warn' | 'neutral' | 'purple' };
  pokemonIds: number[];
}

const CATEGORIES: CategoryMeta[] = [
  { key: 'riddles', title: '石碑门扉谜题', titleEn: 'Tablet door riddles' },
  { key: 'mechanics', title: '隐藏机关与遮蔽剧情', titleEn: 'Hidden mechanisms & veiled events' },
  { key: 'collection', title: '特殊条件收集与形态', titleEn: 'Special collections & forms' },
  { key: 'easter', title: '隐藏成就、机制与彩蛋', titleEn: 'Hidden achievements & Easter eggs' }
];

const BRAILLE_MAP: { ch: string; br: string }[] = [
  { ch: 'A', br: '⠁' }, { ch: 'B', br: '⠃' }, { ch: 'C', br: '⠉' }, { ch: 'D', br: '⠙' },
  { ch: 'E', br: '⠑' }, { ch: 'F', br: '⠋' }, { ch: 'G', br: '⠛' }, { ch: 'H', br: '⠓' },
  { ch: 'I', br: '⠊' }, { ch: 'J', br: '⠚' }, { ch: 'K', br: '⠅' }, { ch: 'L', br: '⠇' },
  { ch: 'M', br: '⠍' }, { ch: 'N', br: '⠝' }, { ch: 'O', br: '⠕' }, { ch: 'P', br: '⠏' },
  { ch: 'Q', br: '⠟' }, { ch: 'R', br: '⠗' }, { ch: 'S', br: '⠎' }, { ch: 'T', br: '⠞' },
  { ch: 'U', br: '⠥' }, { ch: 'V', br: '⠧' }, { ch: 'W', br: '⠺' }, { ch: 'X', br: '⠭' },
  { ch: 'Y', br: '⠽' }, { ch: 'Z', br: '⠵' }
];

const SECRETS: SecretItem[] = [
  // 1. 石碑门扉谜题（6 处）
  {
    id: 'riddle-regirock',
    category: 'riddles',
    title: '雷吉洛克（#377）石碑门',
    titleEn: 'Regirock (#377) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '沙漠遗迹（Ch.37 111号道路附近）',
    locationEn: 'Desert Ruins (near Ch.37 Route 111)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠁ ⠋⠊⠛⠓⠞⠊⠝⠛ ⠏⠕⠅⠑⠍⠕⠝',
    cipherMeaning: 'A Fighting Pokémon（一只格斗属性宝可梦）',
    cipherMeaningEn: 'A Fighting Pokémon',
    prereq: '获得丰缘平衡徽章',
    prereqEn: 'Earn the Hoenn Balance Badge',
    method: [
      '将任意一只格斗属性宝可梦放入冒险队伍。',
      '进入沙漠遗迹石碑房间，点击「展示宝可梦」并选择该格斗属性宝可梦。',
      '门永久开启，即可挑战雷吉洛克。'
    ],
    methodEn: [
      'Put any Fighting-type Pokémon in your adventure party.',
      'Enter the Desert Ruins tablet room, click "Show Pokémon", and select that Fighting-type Pokémon.',
      'The door opens permanently, unlocking the Regirock encounter.'
    ],
    note: '选错宝可梦无惩罚，可重复尝试。',
    noteEn: 'No penalty for picking the wrong Pokémon; you may retry freely.',
    pokemonIds: [377]
  },
  {
    id: 'riddle-regice',
    category: 'riddles',
    title: '雷吉艾斯（#378）石碑门',
    titleEn: 'Regice (#378) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '小岛横穴（105-106号水路附近）',
    locationEn: 'Island Cave (near Routes 105–106)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠺⠁⠊⠞',
    cipherMeaning: 'Wait（等待）',
    cipherMeaningEn: 'Wait',
    prereq: '获得丰缘拳击徽章',
    prereqEn: 'Earn the Hoenn Knuckle Badge',
    method: [
      '进入小岛横穴石碑房间，不要选择展示宝可梦。',
      '点击「等待」按钮，保持在房间内等待满 120 秒（2 分钟）。',
      '倒计时结束后门会自动开启。'
    ],
    methodEn: [
      'Enter the Island Cave tablet room without showing any Pokémon.',
      'Click the "Wait" button and stay in the room for 120 seconds (2 minutes).',
      'Once the timer completes, the door opens automatically.'
    ],
    pokemonIds: [378]
  },
  {
    id: 'riddle-registeel',
    category: 'riddles',
    title: '雷吉斯奇鲁（#379）石碑门',
    titleEn: 'Registeel (#379) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '古代墓穴（120号道路附近）',
    locationEn: 'Ancient Tomb (near Route 120)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠁ ⠋⠇⠽⠊⠝⠛ ⠏⠕⠅⠑⠍⠕⠝',
    cipherMeaning: 'A Flying Pokémon（一只飞行属性宝可梦）',
    cipherMeaningEn: 'A Flying Pokémon',
    prereq: '获得丰缘羽毛徽章',
    prereqEn: 'Earn the Hoenn Feather Badge',
    method: [
      '将任意一只飞行属性宝可梦放入冒险队伍。',
      '进入古代墓穴石碑房间，点击「展示宝可梦」并选择该飞行属性宝可梦。',
      '门永久开启，即可挑战雷吉斯奇鲁。'
    ],
    methodEn: [
      'Put any Flying-type Pokémon in your adventure party.',
      'Enter the Ancient Tomb tablet room, click "Show Pokémon", and select that Flying-type Pokémon.',
      'The door opens permanently, unlocking the Registeel encounter.'
    ],
    pokemonIds: [379]
  },
  {
    id: 'riddle-regigigas',
    category: 'riddles',
    title: '雷吉奇卡斯（#486）神殿门',
    titleEn: 'Regigigas (#486) Temple Door',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: '雪峰神殿（冰河徽章附近）',
    locationEn: 'Snowpoint Temple (near Icicle Badge)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠞⠓⠑ ⠞⠓⠗⠑⠑ ⠛⠊⠁⠝⠞⠎',
    cipherMeaning: 'The three giants（三尊巨人）',
    cipherMeaningEn: 'The three giants',
    prereq: '通关神奥联盟，且已捕获丰缘三神柱',
    prereqEn: 'Clear Sinnoh League & catch Regirock, Regice, and Registeel',
    method: [
      '在冒险队伍中同时携带雷吉洛克（#377）、雷吉艾斯（#378）与雷吉斯奇鲁（#379）。',
      '进入雪峰神殿石碑房间，点击「展示宝可梦」并选择三者中任意一只。',
      '系统校验全队集齐三神柱后开启神殿大门。'
    ],
    methodEn: [
      'Carry Regirock (#377), Regice (#378), and Registeel (#379) together in your adventure party.',
      'Enter the Snowpoint Temple tablet room, click "Show Pokémon", and select any of the three.',
      'Once the game verifies all three giants in your party, the temple door opens.'
    ],
    pokemonIds: [486, 377, 378, 379]
  },
  {
    id: 'riddle-keldeo',
    category: 'riddles',
    title: '凯路迪欧（#647）石碑门',
    titleEn: 'Keldeo (#647) Tablet Door',
    region: '合众',
    regionEn: 'Unova',
    location: '雪花湿地',
    locationEn: 'Moor of Icirrus',
    cipherType: '未知图腾文字',
    cipherTypeEn: 'Unown Script',
    cipherText: 'THE THREE SWORDS',
    cipherMeaning: 'The three swords（三把圣剑）',
    cipherMeaningEn: 'The three swords',
    prereq: '通关合众联盟，且已捕获三圣剑',
    prereqEn: 'Clear Unova League & catch the Three Swords of Justice',
    method: [
      '在冒险队伍中同时携带勾帕路翁（#638）、代拉基翁（#639）与毕力吉翁（#640）。',
      '进入雪花湿地石碑房间，点击「展示宝可梦」并选择三者中任意一只。',
      '系统校验全队集齐三圣剑后开启门扉。'
    ],
    methodEn: [
      'Carry Cobalion (#638), Terrakion (#639), and Virizion (#640) together in your party.',
      'Enter the Moor of Icirrus tablet room, click "Show Pokémon", and select any of the three.',
      'The door opens once all three Swords of Justice are verified in your party.'
    ],
    note: '石碑以像素风未知图腾字母图形显示英文。',
    noteEn: 'The tablet renders English text using pixel-art Unown glyph sprites.',
    pokemonIds: [647, 638, 639, 640]
  },
  {
    id: 'riddle-landorus',
    category: 'riddles',
    title: '土地云（#645）祠堂门',
    titleEn: 'Landorus (#645) Shrine Door',
    region: '合众',
    regionEn: 'Unova',
    location: '丰饶之祠',
    locationEn: 'Abundant Shrine',
    cipherType: '未知图腾文字',
    cipherTypeEn: 'Unown Script',
    cipherText: 'THE WIND AND THE LIGHTNING',
    cipherMeaning: 'The wind and the lightning（风与雷电）',
    cipherMeaningEn: 'The wind and the lightning',
    prereq: '通关合众联盟，且已捕获龙卷云与雷电云',
    prereqEn: 'Clear Unova League & catch Tornadus and Thundurus',
    method: [
      '在冒险队伍中同时携带龙卷云（#641）与雷电云（#642）。',
      '进入丰饶之祠石碑房间，点击「展示宝可梦」并选择其中任意一只。',
      '门开启后可挑战土地云，并解锁后续 14 号道路现形镜掉落。'
    ],
    methodEn: [
      'Carry Tornadus (#641) and Thundurus (#642) together in your party.',
      'Enter the Abundant Shrine tablet room, click "Show Pokémon", and select either one.',
      'Opening the door unlocks Landorus and subsequent Reveal Glass drops on Route 14.'
    ],
    pokemonIds: [645, 641, 642]
  },

  // 2. 隐藏机关与遮蔽剧情（5 项）
  {
    id: 'mech-black-market',
    category: 'mechanics',
    title: '火箭队黑市（游戏城海报机关）',
    titleEn: 'Team Rocket Black Market (Poster Switch)',
    region: '全地区',
    regionEn: 'All Regions',
    location: '活动 › 游戏城背景墙',
    locationEn: 'Activities › Game Corner Back Wall',
    prereq: '解锁游戏城且处于官方开放期',
    prereqEn: 'Unlock Game Corner while Black Market is enabled',
    statusTag: { label: '当前版本已关闭', labelEn: 'Disabled in Current Build', tone: 'warn' },
    method: [
      '进入「游戏城」，观察舞台上方写有“大奖：柜台兑换多边兽”的海报（每隔 7 秒轻微晃动）。',
      '点击海报将其掀起，此时提示“咦？海报没贴牢……后面有个按钮！”。',
      '在 5 秒内点击海报背后的红色开关按钮，触发火箭队手下对话后即解锁「社交 › 黑市」。'
    ],
    methodEn: [
      'Inside the Game Corner, watch the Porygon prize poster above the stage (it subtly shakes every 7 seconds).',
      'Click the poster to peel it back and reveal a hidden button behind it.',
      'Click the red switch within 5 seconds to trigger the Rocket Grunt scene and unlock "Social › Black Market".'
    ],
    note: '当前版本黑市已关闭，游戏内会提示“海报后面的通道被砌死了 / 黑市关门了”。',
    noteEn: 'The Black Market is closed in the current version; the game reports the passage behind the poster is bricked shut.',
    pokemonIds: [137]
  },
  {
    id: 'mech-silph-scope',
    category: 'mechanics',
    title: '宝可梦塔幽灵与嘎啦嘎啦显形',
    titleEn: 'Pokémon Tower Ghosts & Marowak Reveal',
    region: '关都',
    regionEn: 'Kanto',
    location: 'Ch.5 宝可梦塔 ↔ Ch.6 火箭队基地',
    locationEn: 'Ch.5 Pokémon Tower ↔ Ch.6 Team Rocket Hideout',
    prereq: '推进主线至 Ch.5 宝可梦塔',
    prereqEn: 'Reach Ch.5 Pokémon Tower',
    method: [
      '初次进入 Ch.5 宝可梦塔时，幽灵系野生宝可梦与山顶的 Lv.45 嘎啦嘎啦处于隐蔽遮蔽状态。',
      '前往 Ch.6 金黄市击败火箭队基地，自动取得关键道具「西尔佛检视镜」。',
      '返回 Ch.5 宝可梦塔即可显形并捕获幽灵系与嘎啦嘎啦，完成后获赠 Lv.30 卡拉卡拉。'
    ],
    methodEn: [
      'On your first visit to Ch.5 Pokémon Tower, wild Ghost-types and the summit Lv.45 Marowak are veiled.',
      'Clear Ch.6 Team Rocket Hideout in Saffron City to obtain the Silph Scope.',
      'Return to Pokémon Tower to unveil and catch Ghost-types and Marowak, receiving a Lv.30 Cubone afterward.'
    ],
    pokemonIds: [105, 104]
  },
  {
    id: 'mech-devon-scope',
    category: 'mechanics',
    title: '119 / 120 / 123 号道路隐形变隐龙',
    titleEn: 'Hidden Kecleon on Routes 119 / 120 / 123',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: 'Ch.38 119号 / 120号 / 123号道路',
    locationEn: 'Ch.38 Routes 119 / 120 / 123',
    prereq: '推进主线至 Ch.38 羽毛徽章',
    prereqEn: 'Reach Ch.38 (Feather Badge)',
    method: [
      '变隐龙（#352）在上述三条道路默认隐形，不会出现在常规遇敌中。',
      '推进 Ch.38 剧情与大吾交互，触发“大吾给你看了他的得文侦测镜”。',
      '解锁后即可在 119、120、123 号道路正常遇到并捕获变隐龙。'
    ],
    methodEn: [
      'Kecleon (#352) stays invisible on Routes 119, 120, and 123 and does not spawn normally.',
      'Advance the Ch.38 story with Steven to receive/trigger the Devon Scope.',
      'Once unlocked, Kecleon can be encountered and caught normally on those three routes.'
    ],
    pokemonIds: [352]
  },
  {
    id: 'mech-shoal-tide',
    category: 'mechanics',
    title: '浅滩洞窟潮汐与「冰之间」',
    titleEn: 'Shoal Cave Tides & Ice Room',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: 'Ch.40 浅滩洞窟 · 冰之间',
    locationEn: 'Ch.40 Shoal Cave · Ice Room',
    prereq: '推进至 Ch.40 心灵徽章',
    prereqEn: 'Reach Ch.40 (Mind Badge)',
    method: [
      '浅滩洞窟的潮汐每 3 小时在涨潮与退潮之间切换一次（地图和顶部状态栏会显示下次退潮时间）。',
      '仅在「退潮」时段可进入隐藏区域「冰之间」。',
      '退潮进入冰之间可遇到冰系宝可梦，并有 10% 概率掉落丑丑鱼的进化道具「美丽鳞片」。'
    ],
    methodEn: [
      'Shoal Cave tides alternate between High Tide and Low Tide every 3 hours (countdown shown on map/HUD).',
      'The hidden Ice Room is only accessible during Low Tide.',
      'Inside the Ice Room you can encounter Ice-types and farm Prism Scale (10% drop) to evolve Feebas.'
    ],
    pokemonIds: [361, 363, 349, 350]
  },
  {
    id: 'mech-roadblock',
    category: 'mechanics',
    title: '挡路机关与暴鲤龙静态剧情',
    titleEn: 'Roadblock Encounters & Red Gyarados',
    region: '关都 / 城都',
    regionEn: 'Kanto / Johto',
    location: 'Ch.5 12号道路、Ch.18 36号道路、Ch.21 愤怒之湖',
    locationEn: 'Ch.5 Route 12, Ch.18 Route 36, Ch.21 Lake of Rage',
    prereq: '推进至对应主线章节',
    prereqEn: 'Reach the corresponding story chapters',
    method: [
      '卡比兽（#143）：关都 Ch.5 12号道路（与 16 号道路）触发静态对战后捕获。',
      '树才怪（#185）：城都 Ch.18 36号道路挡路的“奇怪的树”，触发战斗后捕获。',
      '红色暴鲤龙（#130）：城都 Ch.21 愤怒之湖在暴雨天气下触发，必定为异色（Lv.58）。'
    ],
    methodEn: [
      'Snorlax (#143): Static roadblock battle on Kanto Ch.5 Route 12 (and Route 16).',
      'Sudowoodo (#185): Static "weird tree" encounter on Johto Ch.18 Route 36.',
      'Red Gyarados (#130): Guaranteed Shiny static encounter (Lv.58) at Ch.21 Lake of Rage during Storm weather.'
    ],
    pokemonIds: [143, 185, 130]
  },

  // 3. 特殊条件收集与形态（9 项）
  {
    id: 'col-spiritomb',
    category: 'collection',
    title: '花岩怪（#442）108 个灵魂封印',
    titleEn: 'Spiritomb (#442) & 108 Spirits',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.52 209号道路 · 灵魂之塔',
    locationEn: 'Ch.52 Route 209 · Hallowed Tower',
    prereq: '捕齐全部 16 种幽灵宝可梦图鉴，推进至神奥 Ch.52，收集 108 个灵魂',
    prereqEn: 'Register all 16 Ghost-type species in Pokédex, reach Sinnoh Ch.52 & collect 108 Souls',
    method: [
      '先集齐全部 16 种非神兽幽灵属性宝可梦图鉴（鬼斯、鬼斯通、耿鬼、梦妖、梦妖魔、勾魂眼、怨影娃娃、诅咒娃娃、夜巡灵、彷徨夜灵、黑夜魔灵、脱壳忍者、飘飘球、随风球、雪妖女、洛托姆）。',
      '之后在神奥地区主线野生战斗击败野生「幽灵」属性宝可梦，每次有 20% 概率掉落 1 个「灵魂」（推荐夜晚挂 #50 森林徽章森之洋馆或 #52 铺石徽章迷失塔，在线效率最高）。',
      '累计集齐 108 个灵魂后，在「夜晚」（20:00~07:59）前往 Ch.52 灵魂之塔触发 Lv.30 花岩怪；首次捕获后，209号道路解锁花岩怪野生池（夜晚 1%），同时培育屋开放孵蛋（v0.5.21）。'
    ],
    methodEn: [
      'First register all 16 non-Legendary Ghost-type Pokémon in your Pokédex (Gastly through Rotom).',
      'Then defeat wild Ghost-type Pokémon on Sinnoh story routes for a 20% chance per KO to drop 1 Soul (fastest at #50 Forest Badge Night / #52 Cobble Badge Night).',
      'With 108 Souls held at Night (20:00–07:59), visit Hallowed Tower on Ch.52 Route 209 to fight Lv.30 Spiritomb and unlock 1% night wild spawns + Day Care breeding (v0.5.21).'
    ],
    note: '未集齐 16 种幽灵图鉴前不会掉灵魂；未满 108 颗灵魂或白天时段均无法触发灵魂之塔静态战。',
    noteEn: 'Souls do not drop before all 16 Ghost-types are registered; Tower battle requires Night and 108 Souls.',
    link: '/guide/farming?tab=soul',
    linkLabel: '查看神奥各图刷花岩怪灵魂效率排行 →',
    linkLabelEn: 'View Spiritomb Soul Farming Efficiency Table →',
    pokemonIds: [442]
  },
  {
    id: 'col-rotom',
    category: 'collection',
    title: '洛托姆（#479）及 5 种电器形态',
    titleEn: 'Rotom (#479) & 5 Appliance Forms',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.50 森之洋馆 + 5 处神奥特定地点',
    locationEn: 'Ch.50 Old Chateau + 5 Sinnoh Locations',
    prereq: '需先在森之洋馆捕获基础洛托姆',
    prereqEn: 'Catch base Rotom in Old Chateau first',
    method: [
      '第 1 步（本体）：在「夜晚」前往 Ch.50 森之洋馆，触发电视机静态遭遇捕获 Lv.20 洛托姆（#479）。',
      '第 2 步（5 形态）：持有 #479 后，按下列地点+天气/时段有 25% 概率触发对应电器形态：',
      '• 旋转（风扇 #47904）：Ch.50 山谷发电厂 + 雷暴。',
      '• 清洗（洗衣机 #47902）：Ch.53 213号道路 + 下雨或雷暴。',
      '• 切割（割草机 #47905）：Ch.53 自豪的后院 + 白天。',
      '• 结冰（冰箱 #47903）：Ch.56 217号道路 + 夜晚 + 暴风雪。',
      '• 加热（微波炉 #47901）：Ch.66 227号道路 + 大晴天或火山灰。',
      '完成对应任务后：在各自地点与天气/时段条件下野生遭遇率提升至约 5%（v0.5.21），且培育屋开放孵蛋（各电器形态孵出同形态）。'
    ],
    methodEn: [
      'Step 1 (Base): Visit Ch.50 Old Chateau at Night to battle & catch Lv.20 Rotom (#479).',
      'Step 2 (5 Forms): While owning #479, each location + condition gives a 25% chance to encounter its appliance form:',
      '• Fan (#47904): Ch.50 Valley Windworks + Storm.',
      '• Wash (#47902): Ch.53 Route 213 + Rain or Storm.',
      '• Mow (#47905): Ch.53 Trophy Garden + Day.',
      '• Frost (#47903): Ch.56 Route 217 + Night + Blizzard/Snow.',
      '• Heat (#47901): Ch.66 Route 227 + Sunny or Volcanic Ash.',
      'After completing each quest, wild encounter rate in its conditions rises to ~5% and Day Care breeding unlocks (each form hatches the same form, v0.5.21).'
    ],
    pokemonIds: [479, 47901, 47902, 47903, 47904, 47905]
  },
  {
    id: 'col-unown',
    category: 'collection',
    title: '未知图腾（#201）全 28 形态刷新规律',
    titleEn: 'Unown (#201) — All 28 Form Spawn Rules',
    region: '城都 / 神奥',
    regionEn: 'Johto / Sinnoh',
    location: '城都 · 阿露福遗迹 / 神奥 · 随意遗迹',
    locationEn: 'Johto · Ruins of Alph / Sinnoh · Solaceon Ruins',
    prereq: '解锁任意一座遗迹路线',
    prereqEn: 'Unlock either Ruins zone',
    method: [
      '28 种字母与符号并非全天随机，而是按时段与天气分组解锁：',
      '• 全天基础（15 种）：A ~ O（其中 K ~ O 仅在白天出现，夜间会被 P ~ T 替代）。',
      '• 夜晚专属（5 种）：P ~ T。',
      '• 下雨 / 雷暴天气（4 种）：U ~ X。',
      '• 雷暴天气专属（4 种）：Y、Z、!、?（随意遗迹白天明确屏蔽 ! 与 ?）。'
    ],
    methodEn: [
      'All 28 forms follow strict Time-of-Day and Weather pools:',
      '• Base Pool (15): A–O (K–O spawn during Day only; replaced by P–T at Night).',
      '• Night Exclusive (5): P–T.',
      '• Rain / Storm Weather (4): U–X.',
      '• Storm Exclusive (4): Y, Z, !, ? (! and ? are blocked at Day in Solaceon Ruins).'
    ],
    note: '集齐全部 28 种形态可解锁城都成就边框「未知图腾」。',
    noteEn: 'Collecting all 28 forms unlocks the Johto achievement border.',
    pokemonIds: [201]
  },
  {
    id: 'col-spiky-pichu',
    category: 'collection',
    title: '刺刺耳皮丘（#17201）培育屋 1% 隐藏形态',
    titleEn: 'Spiky-eared Pichu (#17201) — 1% Day Care Form',
    region: '城都 / 培育屋',
    regionEn: 'Johto / Day Care',
    location: '培育屋孵蛋（皮卡丘 / 雷丘亲代）',
    locationEn: 'Day Care Hatching (Pikachu / Raichu Parent)',
    prereq: '在培育屋放入皮卡丘（#025）或雷丘（#026）',
    prereqEn: 'Place Pikachu (#025) or Raichu (#026) in Day Care',
    statusTag: { label: '单存档限 1 只 · 不可交易', labelEn: '1 Per Save · Untradeable', tone: 'warn' },
    method: [
      '皮卡丘（#025）或雷丘（#026）在培育屋产下的皮丘蛋，每次有 1% 概率孵出刺刺耳皮丘（#17201）。',
      '刺刺耳皮丘不可进化，也不能在培育屋产蛋。',
      'v0.6.21 规则：单存档限持有 1 只（CONFIG.PENSION.ONE_ONLY），不可在线交易（已加入 CONFIG.ONLINE_TRADE.QUEST）；已持有后再孵出的重复刺刺耳皮丘蛋会直接转为家族经验。'
    ],
    methodEn: [
      'Pichu eggs laid by Pikachu (#025) or Raichu (#026) at Day Care have a 1% chance to hatch Spiky-eared Pichu (#17201).',
      'Spiky-eared Pichu cannot evolve and cannot lay eggs at Day Care.',
      'v0.6.21 rules: limited to 1 per save (CONFIG.PENSION.ONE_ONLY) and untradeable online (in CONFIG.ONLINE_TRADE.QUEST); any duplicate Spiky-eared Pichu egg hatched while already owned converts directly into family XP.'
    ],
    pokemonIds: [17201, 25, 26]
  },
  {
    id: 'col-manaphy',
    category: 'collection',
    title: '玛纳霏（#490）与霏欧纳（#489）',
    titleEn: 'Manaphy (#490) & Phione (#489)',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.59 220号 / Ch.60 223号 / Ch.66 226号水路',
    locationEn: 'Ch.59 Route 220 / Ch.60 Route 223 / Ch.66 Route 226',
    prereq: '通关神奥联盟 + 培育屋累计孵蛋 20 颗',
    prereqEn: 'Clear Sinnoh League + hatch 20 Eggs in Daycare',
    method: [
      '完成神奥联盟（获得神奥冠军徽章）并在培育屋累计孵化满 20 颗蛋。',
      '前往 220号、223号或 226号水路，宝可梦巡护员会赠送一颗蓝色半透明的「玛纳霏的蛋」（100% 触发一次）。',
      '将孵出的玛纳霏（或霏欧纳）放进培育屋与百变怪配对，下出的蛋必定为霏欧纳（#489）。'
    ],
    methodEn: [
      'Clear the Sinnoh League and reach 20 total Eggs hatched in the Daycare.',
      'Visit Route 220, 223, or 226 to receive a one-time Manaphy Egg (100% trigger).',
      'Breeding Manaphy (or Phione) with Ditto always produces Phione (#489) Eggs.'
    ],
    pokemonIds: [490, 489]
  },
  {
    id: 'col-larvesta',
    category: 'collection',
    title: '燃烧虫（#636）沙海太阳蛋',
    titleEn: 'Larvesta (#636) Desert Sun Egg',
    region: '合众',
    regionEn: 'Unova',
    location: 'Ch.70 荒野名胜区',
    locationEn: 'Ch.70 Desert Resort',
    prereq: '通关合众联盟',
    prereqEn: 'Clear Unova League',
    method: [
      '击败合众联盟冠军后，在「大晴天」天气下前往 Ch.70 荒野名胜区。',
      '首次大晴天访问必定发现一颗炙热的燃烧虫蛋（自动送入培育屋或队列等待）。',
      '此外，大晴天时荒野名胜区野生池也有 1% 概率直接遇到燃烧虫。'
    ],
    methodEn: [
      'After beating the Unova League, visit Ch.70 Desert Resort during Harsh Sunlight.',
      'Your first sunny visit guarantees a fiery Larvesta Egg (sent to Incubator or waiting queue).',
      'Larvesta also has a 1% wild encounter rate in Desert Resort during Sunny weather.'
    ],
    pokemonIds: [636]
  },
  {
    id: 'col-axew',
    category: 'collection',
    title: '牙牙（#610）10 颗断牙巢穴',
    titleEn: 'Axew (#610) — 10 Broken Fangs Lair',
    region: '合众',
    regionEn: 'Unova',
    location: 'Ch.73 吹寄洞穴',
    locationEn: 'Ch.73 Mistralton Cave',
    prereq: '抵达合众 Ch.73 喷射徽章',
    prereqEn: 'Reach Unova Ch.73 (Jet Badge)',
    method: [
      '在 Ch.73 吹寄洞穴刷图探险，每次前进有 10% 概率拾取 1 颗「断牙」。',
      '累计拾取 10 颗断牙后，在洞穴深处触发牙牙（#610）巢穴静态遭遇战。'
    ],
    methodEn: [
      'Explore Ch.73 Mistralton Cave — each step has a 10% chance to drop 1 Broken Fang.',
      'After collecting 10 Broken Fangs, trigger the static Axew (#610) lair battle.'
    ],
    pokemonIds: [610]
  },
  {
    id: 'col-arceus',
    category: 'collection',
    title: '阿尔宙斯（#493）与 16 块石板形态',
    titleEn: 'Arceus (#493) & 16 Plate Forms',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: '世界 Boss（创世神殿）+ 地下通道',
    locationEn: 'World Boss (Hall of Origin) + Underground',
    prereq: '抵达神奥地区解锁世界 Boss',
    prereqEn: 'Reach Sinnoh to unlock World Boss',
    method: [
      '阿尔宙斯作为限时「世界 Boss」于每周五 18:00（巴黎时间）开启：前 3 天由全服玩家共同击破 4 条血条护盾，破盾后开启 24 小时捕获窗口。',
      '16 种属性石板仅在「地下通道」挖掘或击败守卫时随机掉落（已拥有的石板不会重复掉落）。',
      '在阿尔宙斯的资料卡中点击「给予石板」，会消耗石板并将该阿尔宙斯永久变为对应属性形态（每种形态限拥有 1 只）。'
    ],
    methodEn: [
      'Arceus appears as a timed World Boss starting Fridays 18:00 Paris time: 3 days server-wide 4-bar shield break, followed by a 24h catch window.',
      'All 16 Type Plates drop exclusively in the Underground from mining or guardians (no duplicates once owned).',
      'Giving a Plate to Arceus on its summary card consumes the Plate and permanently changes that Arceus to the Plate type (1 per form).'
    ],
    note: '集齐全部 17 种形态可解锁隐藏成就边框（见到阿尔宙斯前该边框条目隐藏）。',
    noteEn: 'Collecting all 17 forms unlocks a hidden achievement border.',
    pokemonIds: [493]
  },
  {
    id: 'col-phenomena',
    category: 'collection',
    title: '合众「现象」独占与索罗亚「幻觉」',
    titleEn: 'Unova Phenomena Exclusives & Zorua Illusion',
    region: '合众',
    regionEn: 'Unova',
    location: '合众各常规探索路线 / 迷幻森林',
    locationEn: 'Unova Standard Routes / Lostlorn Forest',
    prereq: '进入合众地区',
    prereqEn: 'Enter Unova',
    method: [
      '合众普通路线每次遇敌有 5%~10% 概率触发地形「现象」，出现常规表以外的稀有宝可梦：',
      '• 草丛晃动（草原/森林/城镇）：差不多娃娃（#531）、电飞鼠（#587）。',
      '• 尘土扬起（洞穴/山地）：螺钉地鼠（#529）、龙头地鼠（#530）。',
      '• 桥面黑影（码头/桥梁）：鸭宝宝（#580）、舞天鹅（#581）。',
      '• 水面波纹（湖泊/海滩）：保姆曼波（#594）。',
      '• 幻觉伪装：野生索罗亚（#570）与索罗亚克（#571）入场会伪装成同路线其他非传说宝可梦，攻击或触发特效后解除幻觉现出真身。'
    ],
    methodEn: [
      'Each encounter on standard Unova routes has a 5%–10% chance to trigger a terrain Phenomenon:',
      '• Rustling Grass (Plains/Forest/Town): Audino (#531), Emolga (#587).',
      '• Swirling Dust (Cave/Mountain): Drilbur (#529), Excadrill (#530).',
      '• Wing Shadows (Dock/Bridge): Ducklett (#580), Swanna (#581).',
      '• Rippling Water (Lake/Beach): Alomomola (#594).',
      '• Illusion: Wild Zorua (#570) & Zoroark (#571) disguise themselves as another local non-Legendary until hit.'
    ],
    note: '差不多娃娃（#531）通关卡洛斯联盟后留在培育屋累计孵任意 25 颗蛋可得差不多娃娃进化石；v0.6.21 起单独与百变怪配对恢复产自己蛋，仅同屋有其他亲代且未获石时照看孵蛋（n / 25）。',
    noteEn: 'After the Kalos League, keeping Audino (#531) at Day Care while hatching 25 eggs awards Audinite; since v0.6.21, Audino lays its own eggs again when alone with Ditto and only watches over births (n / 25) when another parent is present until earned.',
    pokemonIds: [531, 587, 529, 530, 580, 581, 594, 570, 571]
  },
  {
    id: 'col-moon-season',
    category: 'collection',
    title: '月相双岛与四季轮换形态',
    titleEn: 'Lunar Twin Islands & Seasonal Forms',
    region: '神奥 / 合众',
    regionEn: 'Sinnoh / Unova',
    location: '满月岛 / 新月岛 / 合众各户外路线',
    locationEn: 'Fullmoon Island / Newmoon Island / Unova Routes',
    prereq: '通关神奥联盟 / 进入合众地区',
    prereqEn: 'Clear Sinnoh League / Enter Unova',
    method: [
      '克雷色利亚（#488）：通关神奥联盟后，仅在「满月」夜晚开放满月岛。',
      '达克莱伊（#491）：需先拥有克雷色利亚，且仅在「新月」夜晚开放新月岛。',
      '四季鹿（#585）与萌芽鹿（#586）：随游戏内春、夏、秋、冬四季轮换对应形态；部分合众野生池也会按季节切换。'
    ],
    methodEn: [
      'Cresselia (#488): After clearing Sinnoh League, Fullmoon Island opens only during a Full Moon night.',
      'Darkrai (#491): Requires owning Cresselia; Newmoon Island opens only during a New Moon night.',
      'Deerling (#585) & Sawsbuck (#586): Rotate Spring/Summer/Autumn/Winter forms with in-game seasons.'
    ],
    pokemonIds: [488, 491, 585, 586]
  },
  {
    id: 'col-kalos-zygarde-cells',
    category: 'collection',
    title: '基格尔德（#718）100 个细胞收集',
    titleEn: 'Zygarde (#718) — 100 Zygarde Cells',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: '卡洛斯全探索路线 → 终结洞窟',
    locationEn: 'Kalos Standard Routes → Terminus Cave',
    prereq: '同时拥有哲尔尼亚斯（#716）与伊裴尔塔尔（#717）',
    prereqEn: 'Own both Xerneas (#716) and Yveltal (#717)',
    method: [
      '通关卡洛斯联盟后，先完成哲尔尼亚斯（孵化 50 颗蛋）与伊裴尔塔尔（累计击败 30,000 只宝可梦）并捕获两者。',
      '同时拥有两者后，在卡洛斯探索每战有 5% 概率掉落 1 个「基格尔德细胞」。',
      '集齐 100 个基格尔德细胞即可解锁终结洞窟的基格尔德（#718）捕获战。'
    ],
    methodEn: [
      'After clearing the Kalos League, unlock and catch both Xerneas (hatch 50 eggs) and Yveltal (defeat 30,000 Pokémon).',
      'While owning both, every Kalos battle has a 5% chance to drop 1 Zygarde Cell.',
      'Collect 100 Zygarde Cells to unlock the Zygarde (#718) encounter in Terminus Cave.'
    ],
    pokemonIds: [716, 717, 718]
  },
  {
    id: 'col-kalos-horde-carbink',
    category: 'collection',
    title: '卡洛斯群聚对战与小碎钻（#703）→ 蒂安希（#719）',
    titleEn: 'Kalos Horde Encounters & Carbink (#703) → Diancie (#719)',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: '卡洛斯全探索路线 / 映照洞窟',
    locationEn: 'Kalos Routes / Reflection Cave',
    prereq: '进入卡洛斯地区',
    prereqEn: 'Reach Kalos',
    method: [
      '卡洛斯专属群聚遭遇机制：每战有 2.5% 概率触发 5 只一组的群聚对战（当前群聚池仅含小碎钻 #703）。',
      '捕获并拥有小碎钻（#703）即可直接解锁映照洞窟的蒂安希（#719）捕获战。'
    ],
    methodEn: [
      'Kalos-exclusive Horde mechanic: each battle has a 2.5% chance to trigger a 5-Pokémon horde (pool currently contains only Carbink #703).',
      'Owning Carbink (#703) directly unlocks the Diancie (#719) encounter in Reflection Cave.'
    ],
    pokemonIds: [703, 719]
  },
  {
    id: 'col-kalos-furfrou',
    category: 'collection',
    title: '多丽米亚（#676）9 种口味造型',
    titleEn: 'Furfrou (#676) — 9 Pokéblock Trims',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.87 5号道路 → 宝可梦资料卡',
    locationEn: 'Ch.87 Route 5 → Pokémon Summary',
    prereq: '在 Ch.87 5号道路捕获多丽米亚',
    prereqEn: 'Catch Furfrou on Ch.87 Route 5',
    method: [
      '捕获多丽米亚（#676）后喂食能量方块，改变其最高喜爱口味与讨厌口味组合。',
      '不同的「最高喜爱 / 讨厌」口味配对会将其切换为对应 9 种特殊造型（#67601–#67609），具体对应关系可在图鉴大全的多丽米亚条目查看。'
    ],
    methodEn: [
      'Catch Furfrou (#676) on Ch.87 Route 5 and feed it Pokéblocks to adjust its dominant liked and disliked flavors.',
      'Each dominant liked/disliked flavor pair transforms it into one of 9 special trims (#67601–#67609); check the Pokédex entries for exact pairs.'
    ],
    pokemonIds: [676]
  },
  {
    id: 'col-kalos-vivillon-goodra',
    category: 'collection',
    title: '彩粉蝶（#666）时区花纹与黏美龙（#706）天气进化',
    titleEn: 'Vivillon (#666) Time-Zone Patterns & Goodra (#706) Weather Evo',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.102 朋友狩猎场 / 进化界面',
    locationEn: 'Ch.102 Friend Safari / Evolution',
    prereq: '进入卡洛斯地区',
    prereqEn: 'Reach Kalos',
    method: [
      '彩粉蝶（#666）花纹按设备时区分组（中国大陆、东亚含港澳、美洲、东南亚大洋洲及台湾、其他时区）决定野生与粉蝶蛹 Lv.12 进化概率，另含普通团体战轮换限定花纹；其余地区花纹需通过交换获取。',
      'Ch.102 朋友狩猎场已改为每日单属性轮换（18 属性按日轮换），野生彩粉蝶仅在虫系或飞行系当日出现；粉蝶蛹 Lv.12 进化不受每日轮换限制。',
      '黏美儿（#705）需在「雨天、雷暴或雾天」天气下达到 Lv.50 才可进化为黏美龙（#706）。',
      '双剑鞘（#680）使用暗之石进化为盾牌形态（#681），使用觉醒之石进化为刀剑形态（#68101）；好啦鱿（#686）仅需 Lv.30 常规进化，无倒置操作彩蛋。'
    ],
    methodEn: [
      'Vivillon (#666) patterns depend on your device time-zone group for wild Ch.102 Friend Safari encounters and Spewpa Lv.12 evolutions, plus raid-exclusive patterns; trade for other regions’ patterns.',
      'Ch.102 Friend Safari rotates one type per day across all 18 types, so wild Vivillon only spawns on Bug or Flying days; evolving Spewpa at Lv.12 is unaffected by the daily rotation.',
      'Sliggoo (#705) evolves into Goodra (#706) at Lv.50 only during Rain, Storm, or Fog weather.',
      'Doublade (#680) uses Dusk Stone for Shield Forme (#681) and Dawn Stone for Blade Forme (#68101); Inkay (#686) evolves normally at Lv.30 with no upside-down gimmick.'
    ],
    pokemonIds: [666, 706, 681]
  },
  {
    id: 'col-kalos-mega-encounters',
    category: 'collection',
    title: '卡洛斯超级石、章节 Mega 遭遇与周二传说超级团体战',
    titleEn: 'Kalos Mega Stones, Chapter Mega Encounters & Tuesday Mega Raids',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.86 / Ch.87 / Ch.90 / Ch.96 剧情 + 联盟后章节 + 周二团体战',
    locationEn: 'Ch.86 / Ch.87 / Ch.90 / Ch.96 Story + Post-League Chapters + Tuesday Raids',
    prereq: '推进卡洛斯剧情并通关卡洛斯联盟',
    prereqEn: 'Progress Kalos story and clear the Kalos League',
    method: [
      '剧情必得超级石：Ch.86 获关都御三家对应超级石；Ch.87 串连地洞击败不可捕获的定点超级大嘴娃（#73031）获大嘴娃进化石；Ch.90 获路卡利欧进化石；Ch.96 冠军之路击败不可捕获的定点超级班基拉斯（#72481）获班基拉斯进化石。超级大嘴娃与超级班基拉斯均为必胜首领战，战败会团灭并阻塞章节推进。',
      '带阶双向切换与取回超级石：非传说超级进化支持保留等阶双向切换——已升阶宝可梦可直接超级进化并保留等阶；在超级进化宝可梦资料卡点击「取回超级石」退回基础形态并返还超级石时，同样保留当前等阶（仅需不在培育屋、地下通道或交易中即可操作；8 只周二传说直获形态无超级石可取回）。',
      '通关卡洛斯联盟后，旧地区 9 处章节天气超级团体战按 7.5% 逐小时哈希阈值开启（奇数连中窗口约 6.98%），胜 3% 掉落对应首领颜色的超级石（10% 异色首领，双缺时每胜普通 2.7% / 异色 0.3%，重复色作废）；v0.6.21 起支持离线推进，天气结束后剩余离线时间自动回到原章节继续。Ch.90 精练之塔可尔妮战固定异色，胜 100% 必掉异色路卡利欧进化石。',
      '通关卡洛斯联盟并拥有对应基础传说后，每周二（巴黎时间）可参加传说超级团体战，击败 I 阶直接获得普通超级形态，击败 V 阶解锁 ✦ 异色捕获战。'
    ],
    methodEn: [
      'Story Mega Stones: Kanto starter Mega Stone in Ch.86; Mawilite by defeating the uncatchable Mega Mawile (#73031) in Ch.87 Connecting Cave; Lucarionite in Ch.90; and Tyranitarite by defeating the uncatchable Mega Tyranitar (#72481) on Ch.96 Victory Road. Both Mega Mawile and Mega Tyranitar are mandatory chapter bosses — losing causes a defeat and blocks chapter progression.',
      'Rank-preserving switching & Take back the Mega Stone: non-legendary Megas support two-way switching with rank preserved—ranked base Pokémon can Mega Evolve directly and keep their rank, and using "Take back the Mega Stone" on a Mega Pokémon’s card reverts it to base form while returning the stone and keeping its rank (available whenever not in Day Care, the Underground, or a trade; the 8 Tuesday Legendary raid forms have no stone to take back).',
      'After clearing the Kalos League, 9 chapter weather Mega Raids open via a 7.5% hourly hash threshold (~6.98% odd-streak uptime) with a 3% boss-color stone drop (10% shiny boss; 2.7% normal / 0.3% shiny when missing both; duplicate color discarded). Since v0.6.21, they progress offline and resume your origin chapter with any remaining time once the weather ends. Korrina’s post-League Ch.90 raid is guaranteed shiny and drops Shiny Lucarionite at 100%.',
      'After clearing the Kalos League and owning the base Legendary, join Tuesday (Paris time) Legendary Mega Raids: clear Elite I for the normal form and Elite V to unlock the ✦ shiny capture battle.'
    ],
    link: '/reference/mega',
    linkLabel: '查看完整超级进化资料（84 槽超级石 / 团体战 / 至尊宝石） →',
    linkLabelEn: 'View full Mega Evolution Reference (84 stones / Raids / Supreme Gems) →',
    pokemonIds: [73031, 72481, 74481]
  },

  // 4. 隐藏成就、机制与彩蛋（4 项）
  {
    id: 'east-badge-polish',
    category: 'easter',
    title: '擦拭徽章隐藏边框「擦得锃亮」',
    titleEn: 'Badge Polishing Hidden Border ("Sparkling Clean")',
    region: '全地区',
    regionEn: 'All Regions',
    location: '训练家卡 › 徽章盒',
    locationEn: 'Trainer Card › Badge Case',
    prereq: '任意地区集齐 8 枚徽章',
    prereqEn: 'Collect all 8 Badges in any region',
    statusTag: { label: '隐藏边框', labelEn: 'Hidden Border', tone: 'purple' },
    method: [
      '打开个人「训练家卡」，点击任意已集齐 8 枚徽章的地区徽章盒，进入擦拭界面。',
      '徽章共有 4 档光泽度：暗淡 → 普通 → 闪亮 → 闪闪发光（不擦每周会下降 1 档）。',
      '用鼠标或手指反复擦拭同地区的全部 8 枚徽章，使 8 枚同时达到「闪闪发光」，即自动解锁隐藏边框「擦得锃亮」（Faut que ça biche）。'
    ],
    methodEn: [
      'Open your Trainer Card and click any completed 8-badge case to enter Badge Polishing.',
      'Badges have 4 shine tiers: Dull → Normal → Shiny → Sparkling (decays 1 tier per week).',
      'Polish all 8 badges in one region to "Sparkling" simultaneously to unlock the hidden border ("Faut que ça biche").'
    ],
    pokemonIds: [25]
  },
  {
    id: 'east-tastes',
    category: 'easter',
    title: '宝可方块隐藏口味解密（???）',
    titleEn: 'Pokéblock Hidden Flavor Mechanics (???)',
    region: '合众',
    regionEn: 'Unova',
    location: '宝可梦资料卡 › 口味',
    locationEn: 'Pokémon Card › Taste',
    prereq: '抵达合众地区解锁口味系统',
    prereqEn: 'Reach Unova to unlock Flavor system',
    method: [
      '每只宝可梦固定有 1 个喜欢的口味（对应能力 +10%）和 1 个讨厌的口味（对应能力 -20%），初始全部显示为「???」。',
      '喂食 1 颗「彩虹宝可方块」即可揭晓其喜恶口味；再次喂彩虹方块可重新随机抽取。',
      '喂食对应颜色的宝可方块可将对应能力继续提升至最多 +20%（最多提升 2 项能力）。'
    ],
    methodEn: [
      'Each Pokémon has 1 Favorite flavor (+10% stat) and 1 Disliked flavor (-20% stat), initially hidden as "???".',
      'Feed 1 Rainbow Pokéblock to reveal them; feeding another rerolls them.',
      'Feed matching-color Pokéblocks to boost up to 2 stats by up to +20% each.'
    ],
    note: '一旦把宝可梦与其他玩家在线交易，接收方的口味记录会重置回「???」。',
    noteEn: 'Trading a Pokémon online resets its discovered Taste record back to "???" for the recipient.',
    pokemonIds: [384]
  },
  {
    id: 'east-shuckle-bidoof',
    category: 'easter',
    title: '壶壶与大牙狸 Lv.101 隐藏神技彩蛋',
    titleEn: 'Shuckle & Bidoof Lv.101 Easter Egg Moves',
    region: '城都 / 神奥',
    regionEn: 'Johto / Sinnoh',
    location: '图鉴 / 宝可梦资料卡 › 招式表',
    locationEn: 'Pokédex / Summary › Moves',
    prereq: 'v0.5.13 更新日志埋入的彩蛋',
    prereqEn: 'Changelog v0.5.13 Easter Egg',
    statusTag: { label: '暂不可学（上限 Lv.100）', labelEn: 'Unobtainable (Cap Lv.100)', tone: 'neutral' },
    method: [
      'v0.5.13 更新日志提示“A secret awaits Shuckle and Bidoof…”。两者在 Lv.101 各有 1 个专属彩蛋技能：',
      '• 壶壶（#213）：Lv.101 学会「剧毒」。',
      '• 大牙狸（#399）：Lv.101 学会专属招式「成为神」—— 一般属性物理招式，威力 999、命中 100。'
    ],
    methodEn: [
      'Changelog v0.5.13 hinted "A secret awaits Shuckle and Bidoof…". Both have a secret Lv.101 move:',
      '• Shuckle (#213): Learns Toxic at Lv.101.',
      '• Bidoof (#399): Learns "Become God" at Lv.101 — 999 Power, 100% Accuracy Normal physical move.'
    ],
    note: '目前等级上限为 100 级，正常流程无法学会这两招，可在招式表预览。',
    noteEn: 'The level cap is 100, so neither move can be learned in normal play (visible in the move list only).',
    pokemonIds: [213, 399]
  },
  {
    id: 'east-pikasquette',
    category: 'easter',
    title: "独一无二稀有度：Pika'Squette（#90025）",
    titleEn: "Unique Rarity: Pika'Squette (#90025)",
    region: '特殊',
    regionEn: 'Special',
    location: '全图鉴特殊编号 #90025',
    locationEn: 'Pokédex Special Entry #90025',
    prereq: '非正常捕获流程获取',
    prereqEn: 'Not obtainable through normal gameplay',
    statusTag: { label: 'Unique 稀有度', labelEn: 'Unique Rarity', tone: 'purple' },
    method: [
      '全图鉴唯一的特殊个体 Pika\'Squette（#90025），基于皮卡丘（#025）。',
      '拥有全游戏独有的粉色「独一无二」稀有度标记，具有独立立绘与异色立绘。',
      '独一无二宝可梦不会在野外刷新，不可放入培育屋繁殖，也无法在黑市或交换板交易。'
    ],
    methodEn: [
      'The sole special unique Pokémon (#90025) in the Pokédex, based on Pikachu (#025).',
      'Features a unique pink "Unique" rarity tag and custom regular + shiny artwork.',
      'Unique Pokémon never spawn in the wild and cannot be bred, sold on the Black Market, or traded.'
    ],
    note: '另：刺刺耳皮丘（#17201）虽属普通稀有度，v0.6.21 起同样为单存档限持 1 只且不可在线交易，重复孵出的蛋转为家族经验。',
    noteEn: 'Note: Although Spiky-eared Pichu (#17201) has Common rarity, since v0.6.21 it is also limited to 1 per save and untradeable online, with duplicate hatched eggs converting into family XP.',
    pokemonIds: [90025]
  },
  {
    id: 'east-christmas-gifts',
    category: 'easter',
    title: '圣诞礼物活动（12 月 6 日~25 日）',
    titleEn: 'Christmas Gifts Event (Dec 6–25)',
    region: '全地区',
    regionEn: 'All Regions',
    location: '团体战页面顶部横幅',
    locationEn: 'Banner at the top of Raids',
    prereq: '12 月 6 日~31 日期间登录账号',
    prereqEn: 'Sign in between Dec 6 and Dec 31',
    statusTag: { label: '限时活动 · v0.5.22', labelEn: 'Seasonal Event · v0.5.22', tone: 'ok' },
    method: [
      '12 月 6 日至 25 日每天巴黎时间 00:00 解锁 1 份礼物，点击团体战顶部横幅即可领取；错过的日期可在 12 月 31 日前随时补领。',
      '奖励包含神奇糖果、经验糖果、游戏币、金币、能量方块，以及部分日期的「冬日异色蛋」。',
      '冬日异色蛋点击后立即孵化，从已抵达地区的冰/雪/圣诞主题宝可梦中抽取（优先尚未拥有异色的家族），可正常交易；12 月 25 日保留神秘惊喜。'
    ],
    methodEn: [
      'From Dec 6 to Dec 25, a new gift unlocks daily at midnight (Paris time) on the Raids banner; missed days can still be claimed until Dec 31.',
      'Rewards include Rare Candies, Exp. Candies, Coins, Pokédollars, Pokéblocks, and on select days a shiny winter Egg.',
      'Shiny winter Eggs hatch immediately into a seasonal winter Pokémon (Ice, snow, Christmas) from a reached region (preferring a family without a Shiny yet) and are tradeable; Dec 25 holds a surprise.'
    ],
    note: '领取礼物需要登录在线账号；原 v0.5.21 预埋的降临节日历与 #90125 圣诞皮卡丘已于 v0.5.212 撤回，以本活动正式上线。',
    noteEn: 'Signing in is required to open gifts; the unreleased v0.5.21 Advent Calendar / #90125 entry was removed in v0.5.212 in favor of this event.',
    pokemonIds: []
  }
];

const query = ref('');
const activeCategory = secretCategory;
const revealed = ref<Record<string, number>>({});

const normalizedQuery = computed(() => query.value.trim().toLowerCase());

const visibleGroups = computed(() => {
  const q = normalizedQuery.value;
  return CATEGORIES.filter((cat) => activeCategory.value === 'all' || activeCategory.value === cat.key)
    .map((cat) => {
      const items = SECRETS.filter((item) => {
        if (item.category !== cat.key) return false;
        if (!q) return true;
        const haystack = [
          item.title,
          item.titleEn,
          item.region,
          item.regionEn,
          item.location,
          item.locationEn,
          ...item.pokemonIds.map(id => `#${id}`),
          item.cipherType || '',
          item.cipherTypeEn || '',
          item.cipherText || '',
          item.cipherMeaning || '',
          item.cipherMeaningEn || '',
          item.prereq,
          item.prereqEn,
          item.note || '',
          item.noteEn || '',
          ...item.method,
          ...item.methodEn
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }).map(item => ({
        ...item,
        steps: isEn.value ? item.methodEn : item.method,
        shown: revealed.value[item.id] ?? 0
      }));
      return { ...cat, items };
    })
    .filter((g) => g.items.length > 0);
});

const resultCount = computed(() => visibleGroups.value.reduce((sum, group) => sum + group.items.length, 0));

function clearSearch() {
  query.value = '';
  activeCategory.value = 'all';
}
</script>

<template>
  <div class="secrets-wrap">
    <div class="pc-panel secrets-toolbar">
      <div class="search-row" role="search">
        <input
          v-model="query"
          type="search"
          class="pc-input"
          :placeholder="t('搜索宝可梦、地区、密文、道具或机关', 'Search Pokémon, regions, ciphers, items or mechanisms')"
          :aria-label="t('搜索解密方法', 'Search secrets and puzzles')"
        />
        <button v-if="query || activeCategory !== 'all'" type="button" @click="clearSearch">
          {{ t('重置筛选', 'Reset filters') }}
        </button>
      </div>
      <div class="search-tools">
        <span role="status">{{ tf('找到 {n} 项', 'Results: {n}', { n: resultCount }) }}</span>
        <details class="braille-ref">
          <summary>{{ t('盲文对照表 A–Z', 'Braille A–Z') }}</summary>
          <div class="braille-content">
            {{ t('简体中文界面的石碑也按英文拼写转写盲文。', 'Tablets use English spelling even in Simplified Chinese.') }}
            <div class="braille-grid">
              <div v-for="b in BRAILLE_MAP" :key="b.ch">
                <strong>{{ b.ch }}</strong><span>{{ b.br }}</span>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>

    <div v-if="!resultCount" class="secrets-empty">
      {{ t('没有匹配的目标。请换个关键词或重置筛选。', 'No matching goals. Try another keyword or reset the filters.') }}
      <button type="button" @click="clearSearch">
        {{ tf('查看全部 {n} 项', 'View all {n} entries', { n: SECRETS.length }) }}
      </button>
    </div>

    <section v-for="group in visibleGroups" :key="group.key">
      <h2 class="pc-section-title">
        {{ isEn ? group.titleEn : group.title }}
        <span>{{ tf('{n} 项', 'Entries: {n}', { n: group.items.length }) }}</span>
      </h2>
      <article v-for="item in group.items" :key="item.id" class="secret-card" :aria-labelledby="item.id">
        <header>
          <div>
            <h3 :id="item.id" class="sc-title">{{ isEn ? item.titleEn : item.title }}</h3>
            <div class="location">
              {{ isEn ? item.regionEn : item.region }} · {{ isEn ? item.locationEn : item.location }}
            </div>
          </div>
          <div v-if="item.pokemonIds.length" class="sc-mons">
            <PokemonSlot v-for="pid in item.pokemonIds" :key="pid" :id="pid" variant="avatar" size="sm" />
          </div>
        </header>
        <div class="sc-prereq">
          <strong>{{ t('前置条件', 'Requirements') }}</strong>
          <div>{{ isEn ? item.prereqEn : item.prereq }}</div>
          <strong v-if="item.statusTag" :class="item.statusTag.tone">
            {{ isEn ? item.statusTag.labelEn : item.statusTag.label }}
          </strong>
        </div>

        <div v-if="item.cipherText" class="sc-cipher">
          <span>{{ isEn ? item.cipherTypeEn || item.cipherType : item.cipherType }}</span>
          <strong>{{ item.cipherText }}</strong>
          <details>
            <summary>{{ t('查看释义', 'Show meaning') }}</summary>
            {{ isEn ? item.cipherMeaningEn || item.cipherMeaning : item.cipherMeaning }}
          </details>
        </div>

        <div :id="`${item.id}-steps`" class="solution" aria-live="polite">
          <ol v-if="item.shown" class="sc-steps">
            <li v-for="(step, index) in item.steps.slice(0, item.shown)" :key="index">{{ step }}</li>
          </ol>
          <div v-if="item.note && item.shown === item.steps.length" class="note">
            {{ isEn ? item.noteEn || item.note : item.note }}
          </div>
        </div>
        <div class="step-actions" role="group" :aria-labelledby="item.id">
          <button
            type="button"
            class="reveal"
            :aria-controls="`${item.id}-steps`"
            :aria-expanded="item.shown > 0"
            @click="revealed[item.id] = item.shown < item.steps.length ? item.shown + 1 : 0"
          >
            {{ item.shown < item.steps.length
              ? tf('揭晓第 {n} 步', 'Reveal step {n}', { n: item.shown + 1 })
              : t('收起步骤', 'Hide steps') }}
          </button>
          <button
            v-if="item.shown < item.steps.length - 1"
            type="button"
            :aria-controls="`${item.id}-steps`"
            @click="revealed[item.id] = item.steps.length"
          >{{ tf('查看全部 {n} 步', 'Show all {n} steps', { n: item.steps.length }) }}</button>
          <button v-if="item.shown && item.shown < item.steps.length" type="button" @click="revealed[item.id] = 0">
            {{ t('收起步骤', 'Hide steps') }}
          </button>
          <a v-if="item.link" :href="localePath(item.link)">
            {{ isEn ? item.linkLabelEn || item.linkLabel : item.linkLabel }}
          </a>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.secrets-wrap {
  container-type: inline-size;
  font-size: var(--pc-fs-md);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.secrets-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 16px;
  padding: 10px 14px;
}
.search-row, .search-tools, .step-actions, .sc-mons, .secret-card header {
  display: flex;
  align-items: center;
  gap: 10px;
}
.search-row .pc-input { min-width: 0; max-width: none; height: 42px; font-size: var(--pc-fs-lg); }
.search-tools, .step-actions, .sc-mons, .secret-card header { flex-wrap: wrap; }
.search-tools, .secret-card header { justify-content: space-between; }
.search-tools, .pc-section-title span, .location, .note { color: var(--pc-muted); font-size: var(--pc-fs-sm); }
.secrets-wrap button, .secrets-wrap summary, .step-actions a {
  cursor: pointer;
  min-height: 40px;
  padding: 9px 4px;
  color: var(--accent);
  font-weight: 700;
  line-height: 1.5;
}
.secrets-wrap button { flex: none; max-width: 100%; }
.secrets-wrap :is(button, summary, a):hover { text-decoration: underline; text-underline-offset: 3px; }
.secrets-wrap summary { width: fit-content; }
.braille-ref[open] { flex: 1 0 100%; }
.secrets-toolbar:has(.braille-ref[open]) { grid-template-columns: minmax(0, 1fr); }
.search-tools:has(details[open]) { gap: 0; }
.braille-grid {
  margin: 10px 0 4px;
  display: grid;
  grid-template-columns: repeat(13, minmax(0, 1fr));
  gap: 2px;
}
.braille-grid div {
  display: grid;
  justify-items: center;
  padding: 4px 0;
  background: var(--pc-surface);
  color: var(--accent);
}
.braille-grid span, .sc-cipher > strong { color: var(--vp-c-text-1); font-size: var(--pc-fs-xl); }
.secrets-empty { padding-block: 18px; text-align: center; }
.secrets-empty button { display: block; margin-inline: auto; }
.secrets-wrap h2.pc-section-title {
  margin: 22px 0 10px !important;
  border: 0;
  font-size: var(--pc-fs-xl) !important;
}
.secret-card {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  align-items: start;
  gap: 0 24px;
  margin-block: 10px;
  padding: 14px 18px 8px;
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
}
.secret-card:has(.sc-steps) { border-color: var(--keyline); border-inline-start: 3px solid var(--accent); padding-inline-start: 16px; }
.secret-card header { gap: 6px 12px; }
.secret-card header > div:first-child { flex: 1 1 210px; }
.secret-card .sc-title {
  margin: 0 !important;
  font-size: var(--pc-fs-lg) !important;
  font-weight: 800 !important;
  line-height: 1.45;
  letter-spacing: 0;
  color: var(--vp-c-text-1);
}
.location { margin-top: 4px; }
.sc-mons { gap: 4px; }
.sc-prereq { border-inline-start: 2px solid var(--keyline); padding-inline-start: 12px; }
.sc-prereq strong { color: var(--accent); font-size: var(--pc-fs-sm); }
.sc-prereq .warn { color: var(--pc-warn); }
.sc-prereq .ok { color: var(--pc-ok); }
.sc-prereq .purple { color: var(--pc-purple); }
.sc-prereq .neutral { color: var(--pc-muted); }
.sc-cipher, .solution, .step-actions { grid-column: 1 / -1; }
.sc-cipher {
  margin-top: 12px;
  padding: 4px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 12px;
  background: var(--tint);
}
.sc-cipher > span { color: var(--accent); font-weight: 700; }
.sc-cipher > strong { flex: 1 1 190px; line-height: 1.4; }
.sc-cipher details[open] { flex-basis: 100%; padding-bottom: 6px; }
.secret-card .sc-steps {
  margin: 14px 0 8px 8px;
  padding: 0 0 0 28px;
  border-inline-start: 2px solid var(--keyline);
  line-height: 1.65;
}
.sc-steps li { max-width: 65ch; margin-block: 6px; }
.sc-steps li::marker { color: var(--accent); font-weight: 800; }
.note { padding: 4px 0 6px 10px; }
.step-actions { margin-top: 8px; gap: 0 14px; }
.step-actions .reveal { padding-inline: 12px; border-radius: 5px; background: var(--tint); box-shadow: inset 0 -2px var(--keyline); }
.step-actions .reveal:hover { color: white; background: var(--ink); box-shadow: inset 0 -2px var(--stamp); text-decoration: none; }
.step-actions a { margin-inline-start: auto; }
@container (max-width: 700px) {
  .secrets-toolbar, .secret-card { grid-template-columns: minmax(0, 1fr); }
  .secrets-toolbar { padding: 10px 10px 0; }
  .braille-grid { grid-template-columns: repeat(auto-fit, minmax(39px, 1fr)); }
  .secret-card { padding: 12px 12px 8px; }
  .secret-card:has(.sc-steps) { padding-inline-start: 10px; }
  .sc-prereq { margin-top: 10px; }
  .step-actions { column-gap: 8px; }
  .step-actions a { margin-inline-start: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .search-row .pc-input { transition: none; }
}
</style>
