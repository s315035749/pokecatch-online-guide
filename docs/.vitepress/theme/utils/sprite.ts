// PokéAPI Pokémon IDs, or local numeric IDs for the named PNGs below.
export const FORM_SPRITE_ID: Record<number, number> = {
  17201: 17201, // pichu-spiky-eared
  20101: 20101, // unown-b
  20102: 20102, // unown-c
  20103: 20103, // unown-d
  20104: 20104, // unown-e
  20105: 20105, // unown-f
  20106: 20106, // unown-g
  20107: 20107, // unown-h
  20108: 20108, // unown-i
  20109: 20109, // unown-j
  20110: 20110, // unown-k
  20111: 20111, // unown-l
  20112: 20112, // unown-m
  20113: 20113, // unown-n
  20114: 20114, // unown-o
  20115: 20115, // unown-p
  20116: 20116, // unown-q
  20117: 20117, // unown-r
  20118: 20118, // unown-s
  20119: 20119, // unown-t
  20120: 20120, // unown-u
  20121: 20121, // unown-v
  20122: 20122, // unown-w
  20123: 20123, // unown-x
  20124: 20124, // unown-y
  20125: 20125, // unown-z
  20126: 20126, // unown-exclamation
  20127: 20127, // unown-question
  35101: 10013, // castform-sunny
  35102: 10014, // castform-rainy
  35103: 10015, // castform-snowy
  38601: 10001, // deoxys-attack
  38602: 10002, // deoxys-defense
  38603: 10003, // deoxys-speed
  41201: 41201, // burmy-sandy
  41202: 41202, // burmy-trash
  41301: 10004, // wormadam-sandy
  41302: 10005, // wormadam-trash
  42101: 42101, // cherrim-sunshine
  42201: 42201, // shellos-east
  42301: 42301, // gastrodon-east
  47901: 10008, // rotom-heat
  47902: 10009, // rotom-wash
  47903: 10010, // rotom-frost
  47904: 10011, // rotom-fan
  47905: 10012, // rotom-mow
  48701: 10007, // giratina-origin
  49201: 10006, // shaymin-sky
  49301: 49301, // arceus-fire
  49302: 49302, // arceus-water
  49303: 49303, // arceus-grass
  49304: 49304, // arceus-electric
  49305: 49305, // arceus-ice
  49306: 49306, // arceus-fighting
  49307: 49307, // arceus-poison
  49308: 49308, // arceus-ground
  49309: 49309, // arceus-flying
  49310: 49310, // arceus-psychic
  49311: 49311, // arceus-bug
  49312: 49312, // arceus-rock
  49313: 49313, // arceus-ghost
  49314: 49314, // arceus-dragon
  49315: 49315, // arceus-dark
  49316: 49316, // arceus-steel
  49317: 49317, // arceus-fairy
  52101: 52101, // unfezant-female
  55001: 10016, // basculin-blue-striped
  55501: 10017, // darmanitan-zen
  58501: 58501, // deerling-summer
  58502: 58502, // deerling-autumn
  58503: 58503, // deerling-winter
  58601: 58601, // sawsbuck-summer
  58602: 58602, // sawsbuck-autumn
  58603: 58603, // sawsbuck-winter
  59201: 59201, // frillish-female
  59301: 59301, // jellicent-female
  64101: 10019, // tornadus-therian
  64201: 10020, // thundurus-therian
  64501: 10021, // landorus-therian
  64601: 10022, // kyurem-black
  64602: 10023, // kyurem-white
  64801: 10018, // meloetta-pirouette
  64901: 64901, // genesect-douse
  64902: 64902, // genesect-shock
  64903: 64903, // genesect-burn
  64904: 64904, // genesect-chill
  66601: 66601, // vivillon-archipelago
  66602: 66602, // vivillon-continental
  66603: 66603, // vivillon-elegant
  66604: 66604, // vivillon-fancy
  66605: 66605, // vivillon-garden
  66606: 66606, // vivillon-high-plains
  66607: 66607, // vivillon-icy-snow
  66608: 66608, // vivillon-jungle
  66609: 66609, // vivillon-marine
  66610: 66610, // vivillon-modern
  66611: 66611, // vivillon-monsoon
  66612: 66612, // vivillon-ocean
  66613: 66613, // vivillon-poke-ball
  66614: 66614, // vivillon-polar
  66615: 66615, // vivillon-river
  66616: 66616, // vivillon-sandstorm
  66617: 66617, // vivillon-savanna
  66618: 66618, // vivillon-sun
  66619: 66619, // vivillon-tundra
  66801: 66801, // pyroar-female
  66901: 66901, // flabebe-yellow
  66902: 66902, // flabebe-orange
  66903: 66903, // flabebe-blue
  66904: 66904, // flabebe-white
  67001: 67001, // floette-yellow
  67002: 67002, // floette-orange
  67003: 67003, // floette-blue
  67004: 67004, // floette-white
  67101: 67101, // florges-yellow
  67102: 67102, // florges-orange
  67103: 67103, // florges-blue
  67104: 67104, // florges-white
  67601: 67601, // furfrou-heart
  67602: 67602, // furfrou-star
  67603: 67603, // furfrou-diamond
  67604: 67604, // furfrou-debutante
  67605: 67605, // furfrou-matron
  67606: 67606, // furfrou-dandy
  67607: 67607, // furfrou-la-reine
  67608: 67608, // furfrou-kabuki
  67609: 67609, // furfrou-pharaoh
  67801: 10025, // meowstic-female
  68101: 10026, // aegislash-blade
  70031: 10033, // venusaur-mega
  70061: 10034, // charizard-mega-x
  70062: 10035, // charizard-mega-y
  70091: 10036, // blastoise-mega
  70151: 10090, // beedrill-mega
  70181: 10073, // pidgeot-mega
  70651: 10037, // alakazam-mega
  70801: 10071, // slowbro-mega
  70941: 10038, // gengar-mega
  71001: 10027, // pumpkaboo-small
  71002: 10028, // pumpkaboo-large
  71003: 10029, // pumpkaboo-super
  71101: 10030, // gourgeist-small
  71102: 10031, // gourgeist-large
  71103: 10032, // gourgeist-super
  71151: 10039, // kangaskhan-mega
  71271: 10040, // pinsir-mega
  71301: 10041, // gyarados-mega
  71421: 10042, // aerodactyl-mega
  71501: 10043, // mewtwo-mega-x
  71502: 10044, // mewtwo-mega-y
  71811: 10045, // ampharos-mega
  72001: 10086, // hoopa-unbound
  72081: 10072, // steelix-mega
  72121: 10046, // scizor-mega
  72141: 10047, // heracross-mega
  72291: 10048, // houndoom-mega
  72481: 10049, // tyranitar-mega
  72541: 10065, // sceptile-mega
  72571: 10050, // blaziken-mega
  72601: 10064, // swampert-mega
  72821: 10051, // gardevoir-mega
  73021: 10066, // sableye-mega
  73031: 10052, // mawile-mega
  73061: 10053, // aggron-mega
  73081: 10054, // medicham-mega
  73101: 10055, // manectric-mega
  73191: 10070, // sharpedo-mega
  73231: 10087, // camerupt-mega
  73341: 10067, // altaria-mega
  73541: 10056, // banette-mega
  73591: 10057, // absol-mega
  73621: 10074, // glalie-mega
  73731: 10089, // salamence-mega
  73761: 10076, // metagross-mega
  73801: 10062, // latias-mega
  73811: 10063, // latios-mega
  73821: 10077, // kyogre-primal
  73831: 10078, // groudon-primal
  73841: 10079, // rayquaza-mega
  74281: 10088, // lopunny-mega
  74451: 10058, // garchomp-mega
  74481: 10059, // lucario-mega
  74601: 10060, // abomasnow-mega
  74751: 10068, // gallade-mega
  75311: 10069, // audino-mega
  77191: 10075, // diancie-mega
  90025: 25, // Game-exclusive Pikachu
  90125: 25, // Holiday Pikachu shares the base sprite in the public set
  90225: 25, // Game-exclusive Pikachu
};

// Some Pok?mon forms use species-and-form filenames upstream.
export const FORM_SPRITE_SOURCE: Record<number, string> = {
  716: '716-active',
  17201: '172-spiky-eared',
  20101: '201-b',
  20102: '201-c',
  20103: '201-d',
  20104: '201-e',
  20105: '201-f',
  20106: '201-g',
  20107: '201-h',
  20108: '201-i',
  20109: '201-j',
  20110: '201-k',
  20111: '201-l',
  20112: '201-m',
  20113: '201-n',
  20114: '201-o',
  20115: '201-p',
  20116: '201-q',
  20117: '201-r',
  20118: '201-s',
  20119: '201-t',
  20120: '201-u',
  20121: '201-v',
  20122: '201-w',
  20123: '201-x',
  20124: '201-y',
  20125: '201-z',
  20126: '201-exclamation',
  20127: '201-question',
  41201: '412-sandy',
  41202: '412-trash',
  42101: '421-sunshine',
  42201: '422-east',
  42301: '423-east',
  49301: '493-fire',
  49302: '493-water',
  49303: '493-grass',
  49304: '493-electric',
  49305: '493-ice',
  49306: '493-fighting',
  49307: '493-poison',
  49308: '493-ground',
  49309: '493-flying',
  49310: '493-psychic',
  49311: '493-bug',
  49312: '493-rock',
  49313: '493-ghost',
  49314: '493-dragon',
  49315: '493-dark',
  49316: '493-steel',
  49317: '493-fairy',
  52101: 'female/521',
  58501: '585-summer',
  58502: '585-autumn',
  58503: '585-winter',
  58601: '586-summer',
  58602: '586-autumn',
  58603: '586-winter',
  59201: 'female/592',
  59301: 'female/593',
  64901: '649-douse',
  64902: '649-shock',
  64903: '649-burn',
  64904: '649-chill',
  66601: '666-archipelago',
  66602: '666-continental',
  66603: '666-elegant',
  66604: '666-fancy',
  66605: '666-garden',
  66606: '666-high-plains',
  66607: '666-icy-snow',
  66608: '666-jungle',
  66609: '666-marine',
  66610: '666-modern',
  66611: '666-monsoon',
  66612: '666-ocean',
  66613: '666-poke-ball',
  66614: '666-polar',
  66615: '666-river',
  66616: '666-sandstorm',
  66617: '666-savanna',
  66618: '666-sun',
  66619: '666-tundra',
  66801: 'female/668',
  66901: '669-yellow',
  66902: '669-orange',
  66903: '669-blue',
  66904: '669-white',
  67001: '670-yellow',
  67002: '670-orange',
  67003: '670-blue',
  67004: '670-white',
  67101: '671-yellow',
  67102: '671-orange',
  67103: '671-blue',
  67104: '671-white',
  67601: '676-heart',
  67602: '676-star',
  67603: '676-diamond',
  67604: '676-debutante',
  67605: '676-matron',
  67606: '676-dandy',
  67607: '676-la-reine',
  67608: '676-kabuki',
  67609: '676-pharaoh',
};

export function pokemonSpriteId(id: number, num?: number): number {
  return FORM_SPRITE_ID[id] ?? num ?? id;
}

export function pokemonSpriteUrl(id: number, num?: number, baseUrl = import.meta.env.BASE_URL): string {
  return `${baseUrl}sprites/pokemon/${spriteFile(pokemonSpriteId(id, num))}`;
}

// Xerneas switched from Neutral to Active on both palettes at the same paths.
function spriteFile(id: number) {
  return id === 716 ? '716.png?v=active' : `${id}.png`;
}

export function shinySpriteUrl(id: number, baseUrl = import.meta.env.BASE_URL): string {
  return `${baseUrl}sprites/pokemon/shiny/${spriteFile(pokemonSpriteId(id))}`;
}
