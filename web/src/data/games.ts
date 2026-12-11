/**
 * 二次元遊戲清單。
 *
 * 來源：使用者提供的游戏站点清單。
 * 这些游戏页是纯 SPA（服务端 HTML 的 body 为空、og:image 是整站共用图），
 * 服务端取不到每款游戏的独立封面，因此封面交给 GeneratedCover 按 slug 稳定生成。
 */

export interface GameItem {
  /** 显示名称 */
  name: string;
  /** 跳转外链 */
  url: string;
  /** 稳定标识（URL 末段），同时作为封面配色 seed */
  slug: string;
}

const BASE = 'https://game.erolabsshare.live/app/d2302d69';

/** name + slug 列表（已去除空项、清理首尾空格、还原转义的 \/） */
const RAW: Array<[string, string]> = [
  ['红尘问仙', 'Chronicle_of_Immortals'],
  ['星陨计划 Ark Re:Code', 'Ark_Re_Code'],
  ['女神ALL-IN', 'Goddess_ALL_IN'],
  ['黑色基因', 'Gene_Sys_Adam'],
  ['Muv-Luv 少女庭园X', 'Muv_Luv_Girls_Garden_X'],
  ['旅馆物语', 'Slutty_Hotel'],
  ['极乐深渊', 'Blissful_Abyss'],
  ['神都脸红了', 'Godblush'],
  ['樱境物语', 'Cherry_Tale'],
  ['魔女契约', 'Witch_s_Pact'],
  ['辣妹小队', 'Slut_Squad'],
  ['想女友屋', 'Waifu_Shop'],
  ['神契恋姬', 'Covenant_Girls'],
  ['绯色仲裁', 'Scarlet_Seduction_Verdict'],
  ['无尽废土', 'Winter_Zero'],
  ['激情秘境入口', 'Passion_Rift'],
  ['碧海潮声', 'Azure_Taboo'],
  ['天下布魔', 'TenkafuMA_Diablo_s_Harem'],
  ['封神艳姬', 'Alluring_Consort'],
  ['荣耀王座', 'Throne_of_Desire'],
  ['密语之海', 'SeaOfWhispers'],
  ['学园研究部', 'Oppailabo'],
  ['群星女王', 'Queen_of_Stars'],
  ['水手少女', 'Sail_Girl'],
  ['雀星', 'Stardom'],
  ['女神重生', 'Goddess_Reborn'],
  ['女儿国传奇', 'Legend_of_Daughterland'],
  ['咖啡女仆', 'Cafe_Maid'],
  ['星光女神', 'Lust_Goddess'],
  ['星辰少女', 'Star_Lusts'],
  ['恋心忍娘', 'Ninja_Girl'],
  ['风云江湖', 'Lusty_Legends'],
  ['我的便利店竟成了美少女的避难所？', 'My_Convenience_Store_Surprisingly_Became_a_Shelter_for_Beautiful_Girls'],
  ['朕：独揽天下', 'The_Emperor_To_Rule_the_World_Alone'],
  ['激情工厂', 'Passion_Industry'],
  ['魔姬契约', 'Tales_of_Angels'],
  ['Sugar Conflict X', 'Sugar_Conflict_X'],
  ['爱上老虎姬', 'LUCKY_SPIN_GO'],
  ['幻梦漫谈', 'EroTalks'],
  ['黑帮女王', 'Mafia_Queens'],
  ['爱欲转生', 'Ero_Dorado'],
  ['永欲之生', 'Everlusting_Life'],
  ['末世觉醒：唯一的他', 'Twilight_Rebirth_The_Chosen_One'],
  ['阿西, 美女室友竟然...？', 'Five_Hearts_Under_One_Roof'],
  ['绝能回响：觉醒', 'EchoAwakening'],
  ['转职魔王X', 'Demon_Lord_s_Career_Change_X'],
  ['妖幻游记', 'Fantasy_Monster_Travels'],
  ['爱神幻想', 'Rise_of_Eros'],
  ['LAST ORIGIN: 最后的起源', 'LAST_ORIGIN'],
  ['星际机甲战队', 'Eros_Raiders'],
  ['萌姬计划', 'Project_QT'],
  ['传奇四叶草', 'Legend_Clover_X'],
  ['双穹幻想Burst', 'Kyonyuu_Fantasy_Burst'],
  ['心理治疗师-尼克', 'Sexual_Therapist_Nick'],
  ['私密玩伴', 'Secret_Mate'],
  ['终末学园', 'Apocalypse_High'],
  ['伊芙消消乐', 'Master_of_Ives'],
  ['偶像星域', 'IDOL_SEX'],
  ['地平线行者', 'Horizon_Walker'],
  ['魔竞革命', 'Rebellion_Gilgamesh'],
  ['万源圣魔录', 'Orisries'],
  ['三国：战地美人', 'Thrones_and_Beauties'],
  ['Megaha:Re 异世界实干记', 'Megaha_Re'],
  ['神绊的导师X', 'Crave_Saga_X'],
  ['幻梦英雄', 'Hentai_Heroes'],
  ['AI伴侣八六', 'AI_Partner_Hachiroku'],
  ['MAJO：魔女之夜', 'MAJO_Witches_Night'],
  ['孟德霸业:禁忌契约', 'Dream_of_the_Crown'],
  ['绝顶特务X', 'Agent_X'],
  ['星姬羁绊', 'Stellar_Affinity'],
  ['梦幻仙界', 'Immortal_Realm_of_Desire'],
  ['华京夜探', 'The_S_I_N_Phantom'],
  ['君临山河', 'Kingdom'],
  ['腥海争霸', 'Diablust'],
];

export const GAMES: GameItem[] = RAW.map(([name, slug]) => ({
  name,
  slug,
  url: `${BASE}/${slug}`,
}));
