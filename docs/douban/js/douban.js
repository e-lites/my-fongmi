import {dual, getJSON, DEFAULT_UA} from "../lib/dual.js";

const API = "https://frodo.douban.com/rexxar/api/v2";
const KEY = "apikey=0ac44ae016490db2204ce0a042db2916";
const SUGGEST = "https://movie.douban.com/j/subject_suggest";
const USER_ID = "2297669";
const LIMIT = 50;
const HOME_LIMIT = 30;
const CACHE_TTL = 120000;

// 豆瓣接口要求小程序 UA + 指定 Referer；这里通过 dual.js 的 headers 覆盖默认 UA，
// 其余默认头会保留。
const UA = "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/53.0.2785.143 Safari/537.36 MicroMessenger/7.0.9.501 NetType/WIFI MiniProgramEnv/Windows WindowsWechat";
const HEADERS = {
    "User-Agent": UA,
    "Referer": "https://servicewechat.com/wx2f9b06c1de1ccfca/84/page-frame.html"
};

const CLASSES = [
    {type_id: "hot_gaia", type_name: "热门电影"},
    {type_id: "tv_hot", type_name: "热播剧集"},
    {type_id: "show_hot", type_name: "热播综艺"},
    {type_id: "tv_animation", type_name: "热门动漫"},
    {type_id: "movie", type_name: "电影筛选"},
    {type_id: "tv", type_name: "电视剧筛选"},
    {type_id: "movie_top250", type_name: "豆瓣Top250"},
    {type_id: "rank_list_movie", type_name: "电影榜单"},
    {type_id: "rank_list_tv", type_name: "电视剧榜单"},
    {type_id: "interests", type_name: "我的豆瓣"}
];

const YEARS = ["2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2010年代", "2000年代", "90年代", "80年代", "70年代", "60年代", "更早"];
const MOVIE_AREAS = ["华语", "欧美", "韩国", "日本", "中国大陆", "美国", "中国香港", "中国台湾", "英国", "法国", "德国", "意大利", "西班牙", "印度", "泰国", "俄罗斯", "加拿大", "澳大利亚", "爱尔兰", "瑞典", "巴西", "丹麦"];
const TV_AREAS = ["华语", "欧美", "国外", "韩国", "日本", "中国大陆", "中国香港", "美国", "英国", "泰国", "中国台湾", "意大利", "法国", "德国", "西班牙", "俄罗斯", "瑞典", "巴西", "丹麦", "印度", "加拿大", "爱尔兰", "澳大利亚"];
const MOVIE_TYPES = ["喜剧", "爱情", "动作", "科幻", "动画", "悬疑", "犯罪", "惊悚", "冒险", "音乐", "历史", "奇幻", "恐怖", "战争", "传记", "歌舞", "武侠", "情色", "灾难", "西部", "纪录片", "短片"];
const TV_FORMS = ["喜剧", "爱情", "悬疑", "动画", "武侠", "古装", "家庭", "犯罪", "科幻", "恐怖", "历史", "战争", "动作", "冒险", "传记", "剧情", "奇幻", "惊悚", "灾难", "歌舞", "音乐"];
const SHOW_FORMS = ["真人秀", "脱口秀", "音乐", "歌舞"];
const PLATFORMS = ["腾讯视频", "爱奇艺", "优酷", "湖南卫视", "Netflix", "HBO", "BBC", "NHK", "CBS", "NBC", "tvN"];

function vals(list) {
    return list.map(v => ({n: v, v: v}));
}

function all(label) {
    return {n: label, v: ""};
}

// 与旧 js/drpy.js 的 filter 保持一致，缺了它分类页就没有筛选条。
const FILTERS = {
    interests: [
        {
            key: "status", name: "状态", value: [
                {n: "想看", v: "mark"},
                {n: "在看", v: "doing"},
                {n: "看过", v: "done"}
            ]
        },
        {
            key: "subtype_tag", name: "形式", value: [
                {n: "全部", v: ""},
                {n: "电影", v: "movie"},
                {n: "电视", v: "tv"}
            ]
        },
        {key: "year_tag", name: "年代", value: [{n: "全部", v: "全部"}].concat(vals(YEARS))}
    ],
    hot_gaia: [
        {
            key: "sort", name: "排序", value: [
                {n: "热度", v: "recommend"},
                {n: "最新", v: "time"},
                {n: "评分", v: "rank"}
            ]
        },
        {
            key: "area", name: "地区", value: [{n: "全部", v: "全部"}].concat(vals(["华语", "欧美", "韩国", "日本"]))
        }
    ],
    tv_hot: [
        {
            key: "type", name: "分类", value: [
                {n: "综合", v: "tv_hot"},
                {n: "国产剧", v: "tv_domestic"},
                {n: "欧美剧", v: "tv_american"},
                {n: "日剧", v: "tv_japanese"},
                {n: "韩剧", v: "tv_korean"},
                {n: "动画", v: "tv_animation"}
            ]
        }
    ],
    show_hot: [
        {
            key: "type", name: "分类", value: [
                {n: "综合", v: "show_hot"},
                {n: "国内", v: "show_domestic"},
                {n: "国外", v: "show_foreign"}
            ]
        }
    ],
    movie: [
        {key: "类型", name: "类型", value: [all("全部类型")].concat(vals(MOVIE_TYPES))},
        {key: "地区", name: "地区", value: [all("全部地区")].concat(vals(MOVIE_AREAS))},
        {
            key: "sort", name: "排序", value: [
                {n: "近期热度", v: "T"},
                {n: "首映时间", v: "R"},
                {n: "高分优先", v: "S"}
            ]
        },
        {key: "年代", name: "年代", value: [all("全部年代")].concat(vals(YEARS))}
    ],
    tv: [
        {
            key: "类型", name: "类型", value: [
                {n: "不限", v: ""},
                {n: "电视剧", v: "电视剧"},
                {n: "综艺", v: "综艺"}
            ]
        },
        {key: "电视剧形式", name: "电视剧形式", value: [all("不限")].concat(vals(TV_FORMS))},
        {key: "综艺形式", name: "综艺形式", value: [all("不限")].concat(vals(SHOW_FORMS))},
        {key: "地区", name: "地区", value: [all("全部地区")].concat(vals(TV_AREAS))},
        {
            key: "sort", name: "排序", value: [
                {n: "近期热度", v: "T"},
                {n: "首播时间", v: "R"},
                {n: "高分优先", v: "S"}
            ]
        },
        {key: "年代", name: "年代", value: [all("全部")].concat(vals(YEARS))},
        {key: "平台", name: "平台", value: [all("全部")].concat(vals(PLATFORMS))}
    ],
    rank_list_movie: [
        {
            key: "榜单", name: "榜单", value: [
                {n: "实时热门电影", v: "movie_real_time_hotest"},
                {n: "一周口碑电影榜", v: "movie_weekly_best"},
                {n: "豆瓣电影Top250", v: "movie_top250"}
            ]
        }
    ],
    rank_list_tv: [
        {
            key: "榜单", name: "榜单", value: [
                {n: "实时热门电视", v: "tv_real_time_hotest"},
                {n: "华语口碑剧集榜", v: "tv_chinese_best_weekly"},
                {n: "全球口碑剧集榜", v: "tv_global_best_weekly"},
                {n: "国内口碑综艺榜", v: "show_chinese_best_weekly"},
                {n: "国外口碑综艺榜", v: "show_global_best_weekly"}
            ]
        }
    ]
};

function opts(extra) {
    return {headers: Object.assign({}, HEADERS, extra || {})};
}

// 轻量内存缓存：同一个页面/分类短时间内重复进入时直接秒开。
// 只缓存当前 JS 上下文里的结果，进程重启后自动失效，不会占存储。
const memCache = {};

function cacheGet(key) {
    const hit = memCache[key];
    if (hit && Date.now() - hit.time < CACHE_TTL) return hit.value;
    return null;
}

function cachePut(key, value) {
    memCache[key] = {time: Date.now(), value: value};
    return value;
}

// 豆瓣图片有防盗链，直接请求返回 418；App 支持在图片 URL 后追加 @Referer=。
function picOf(item) {
    if (!item) return "";
    let url = "";
    if (typeof item.pic === "string") url = item.pic;
    else if (item.pic) url = item.pic.normal || item.pic.large || "";
    else url = item.img || item.cover_url || "";
    return url ? url + "@Referer=https://movie.douban.com/" : "";
}

function remarkOf(item) {
    const rating = item.rating && item.rating.value ? item.rating.value + " " : "";
    const honors = (item.honor_infos || []).map(it => it.title).filter(Boolean).join(" ");
    return (rating + honors).trim();
}

// 豆瓣没有播放源，是纯导航源：vod_id 用 msearch: 前缀，
// 客户端点开时不进详情，直接按片名去其它可搜索站点找能播的源。
function cardOf(item) {
    const name = item.title || (item.target && item.target.title) || "";
    if (!name) return null;
    const remarks = [];
    if (item.year) remarks.push(String(item.year));
    const remark = remarkOf(item);
    if (remark) remarks.push(remark);
    return {
        vod_id: "msearch:" + name,
        vod_name: name,
        vod_pic: picOf(item),
        vod_remarks: remarks.join(" ")
    };
}

function pick(ext, key) {
    const value = ext && ext[key];
    return value == null ? "" : String(value);
}

function tagsOf(ext, keys) {
    return keys.map(key => pick(ext, key)).filter(Boolean).join(",");
}

function resultOf(data, rows, page) {
    const items = (rows || []).filter(it => it && (it.type === "movie" || it.type === "tv"));
    const total = parseInt(data.total, 10) || items.length;
    return {
        page: page,
        pagecount: Math.ceil(total / LIMIT) || 1,
        limit: LIMIT,
        total: total,
        list: items.map(cardOf).filter(Boolean)
    };
}

let homeInflight = null;

// 首页一次并发拉取 5 个榜单再合并去重：比原来只有 20 条多得多，且并发等待总耗时几乎不变。
async function loadHomeList() {
    const hit = cacheGet("home:list");
    if (hit) return hit;
    if (homeInflight) return homeInflight;
    homeInflight = (async () => {
        const sources = [
            API + "/subject_collection/subject_real_time_hotest/items?start=0&count=" + HOME_LIMIT + "&" + KEY,
            API + "/movie/hot_gaia?area=" + encodeURIComponent("全部") + "&sort=recommend&start=0&count=" + HOME_LIMIT + "&" + KEY,
            API + "/subject_collection/tv_hot/items?start=0&count=" + HOME_LIMIT + "&" + KEY,
            API + "/subject_collection/show_hot/items?start=0&count=" + HOME_LIMIT + "&" + KEY,
            API + "/subject_collection/tv_animation/items?start=0&count=" + HOME_LIMIT + "&" + KEY
        ];
        const datasets = await Promise.all(sources.map(async (url) => {
            try {
                return await getJSON(url, opts());
            } catch (e) {
                return null;
            }
        }));
        const seen = {};
        const list = [];
        for (const data of datasets) {
            if (!data) continue;
            const rows = data.subject_collection_items || data.items || [];
            for (const item of rows) {
                if (!item || (item.type !== "movie" && item.type !== "tv")) continue;
                const card = cardOf(item);
                if (!card || seen[card.vod_name]) continue;
                seen[card.vod_name] = 1;
                list.push(card);
            }
        }
        if (list.length) cachePut("home:list", list);
        return list;
    })();
    try {
        return await homeInflight;
    } finally {
        homeInflight = null;
    }
}

const logic = {
    async init() {
    },

    async homeContent() {
        const list = await loadHomeList();
        return {
            class: CLASSES,
            filters: FILTERS,
            list: list
        };
    },

    async homeVideoContent() {
        return {list: await loadHomeList()};
    },

    async categoryContent(tid, pg, filter, extend) {
        const page = parseInt(pg, 10) || 1;
        const ext = extend || {};
        const cacheKey = "cat:" + tid + ":" + page + ":" + JSON.stringify(ext);
        const cached = cacheGet(cacheKey);
        if (cached) return cached;
        const start = (page - 1) * LIMIT;
        let data = {};
        let rows = [];

        if (tid === "interests") {
            const status = pick(ext, "status") || "mark";
            const subtype = pick(ext, "subtype_tag");
            const year = pick(ext, "year_tag") || "全部";
            const url = API + "/user/" + USER_ID + "/interests?type=movie&status=" + status
                + "&subtype_tag=" + encodeURIComponent(subtype)
                + "&year_tag=" + encodeURIComponent(year)
                + "&start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = (data.interests || []).map(it => it.subject).filter(Boolean);
        } else if (tid === "hot_gaia") {
            const area = pick(ext, "area") || "全部";
            const sort = pick(ext, "sort") || "recommend";
            const url = API + "/movie/hot_gaia?area=" + encodeURIComponent(area) + "&sort=" + sort
                + "&start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = data.items || [];
        } else if (tid === "tv_hot" || tid === "show_hot" || tid === "tv_animation") {
            const type = pick(ext, "type") || tid;
            const url = API + "/subject_collection/" + type + "/items?start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = data.subject_collection_items || [];
        } else if (tid === "rank_list_movie" || tid === "rank_list_tv") {
            const def = tid === "rank_list_movie" ? "movie_real_time_hotest" : "tv_real_time_hotest";
            const rank = pick(ext, "榜单") || def;
            const url = API + "/subject_collection/" + rank + "/items?start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = data.subject_collection_items || [];
        } else if (tid === "movie_top250") {
            const url = API + "/subject_collection/movie_top250/items?start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = data.subject_collection_items || [];
        } else if (tid === "movie" || tid === "tv") {
            const sort = pick(ext, "sort") || "T";
            let cats;
            let tags;
            if (tid === "movie") {
                const kind = pick(ext, "类型");
                const area = pick(ext, "地区");
                cats = {"类型": kind || "全部类型", "地区": area || "全部地区"};
                // 豆瓣 recommend 接口不带基础标签时只回 9 条；补上“电影”标签才返回完整列表。
                tags = ["电影", kind, area, pick(ext, "年代")].filter(Boolean).join(",");
            } else {
                const kind = pick(ext, "类型") || "电视剧";
                const form = pick(ext, "电视剧形式") || pick(ext, "综艺形式");
                const area = pick(ext, "地区");
                cats = {"类型": kind, "形式": form, "地区": area || "全部地区"};
                // 同上：默认不带标签时内容极少，补上基础类型标签。
                tags = [kind, form, area, pick(ext, "年代"), pick(ext, "平台")].filter(Boolean).join(",");
            }
            const url = API + "/" + tid + "/recommend?tags=" + encodeURIComponent(tags)
                + "&sort=" + sort + "&refresh=0&selected_categories=" + encodeURIComponent(JSON.stringify(cats))
                + "&start=" + start + "&count=" + LIMIT + "&" + KEY;
            data = await getJSON(url, opts());
            rows = data.items || [];
        }

        const result = resultOf(data, rows, page);
        cachePut(cacheKey, result);
        return result;
    },

    async searchContent(wd, quick, pg) {
        const keyword = String(wd || "").trim();
        const page = parseInt(pg, 10) || 1;
        if (!keyword) return {page: 1, pagecount: 1, limit: 0, total: 0, list: []};
        const cacheKey = "search:" + keyword + ":" + page;
        const cached = cacheGet(cacheKey);
        if (cached) return cached;
        const start = (page - 1) * LIMIT;

        // 原来的 suggest 接口一个关键词只回几条且不能翻页；改用带 total 的 rexxar 搜索接口，一页 50 条。
        try {
            const data = await getJSON(API + "/search/movie?q=" + encodeURIComponent(keyword)
                + "&start=" + start + "&count=" + LIMIT + "&" + KEY, opts());
            const rows = Array.isArray(data.items) ? data.items : [];
            const list = rows.map((it) => {
                const t = it.target || {};
                const name = t.title || "";
                if (!name) return null;
                const pic = t.cover_url ? t.cover_url + "@Referer=https://movie.douban.com/" : "";
                const remarks = [];
                if (t.year) remarks.push(String(t.year));
                if (t.rating && t.rating.value) remarks.push(String(t.rating.value));
                if (it.type_name) remarks.push(it.type_name);
                return {vod_id: "msearch:" + name, vod_name: name, vod_pic: pic, vod_remarks: remarks.join(" ")};
            }).filter(Boolean);
            const total = parseInt(data.total, 10) || list.length;
            const result = {page: page, pagecount: Math.ceil(total / LIMIT) || 1, limit: LIMIT, total: total, list: list};
            if (list.length) cachePut(cacheKey, result);
            return result;
        } catch (e) {
            // 搜索接口失败时回退到原来的 suggest 接口。
            try {
                const rows = await getJSON(SUGGEST + "?q=" + encodeURIComponent(keyword), {headers: {"User-Agent": DEFAULT_UA}});
                const arr = Array.isArray(rows) ? rows : [];
                return {
                    page: 1,
                    pagecount: 1,
                    limit: arr.length,
                    total: arr.length,
                    list: arr.map(it => {
                        const name = it.title || it.sub_title || "";
                        if (!name) return null;
                        return {
                            vod_id: "msearch:" + name,
                            vod_name: name,
                            vod_pic: it.img ? it.img + "@Referer=https://movie.douban.com/" : "",
                            vod_remarks: [it.year, it.episode ? it.episode + "集" : ""].filter(Boolean).join(" ")
                        };
                    }).filter(Boolean)
                };
            } catch (e2) {
                return {page: 1, pagecount: 1, limit: 0, total: 0, list: []};
            }
        }
    },

    async detailContent(ids) {
        const raw = String(Array.isArray(ids) ? ids[0] : ids);
        const parts = raw.split("|");
        const type = parts[0] === "tv" ? "tv" : "movie";
        const id = parts[1] || parts[0];
        let data = null;

        for (const t of type === "tv" ? ["tv", "movie"] : ["movie", "tv"]) {
            try {
                const res = await getJSON(API + "/" + t + "/" + id + "?" + KEY, opts());
                if (res && res.title) {
                    data = res;
                    break;
                }
            } catch (e) {
            }
        }
        if (!data) {
            return {list: []};
        }

        const directors = (data.directors || []).map(it => it.name).filter(Boolean).join(",");
        const actors = (data.actors || []).map(it => it.name).filter(Boolean).join(",");
        return {
            list: [{
                vod_id: raw,
                vod_name: data.title || "",
                vod_pic: picOf(data),
                type_name: (data.genres || []).join(","),
                vod_year: String(data.year || ""),
                vod_area: (data.countries || []).join(","),
                vod_director: directors,
                vod_actor: actors,
                vod_content: data.intro || "",
                vod_remarks: data.rating && data.rating.value ? String(data.rating.value) : "",
                vod_play_from: "",
                vod_play_url: ""
            }]
        };
    },

    async playerContent() {
        return {parse: 0, url: ""};
    }
};

export default dual(logic);
