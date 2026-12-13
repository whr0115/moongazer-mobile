package com.example.moongazer;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * 米游社战绩接口的可变参数。
 *
 * 这些值随米游社客户端版本变化 —— 这正是 HoYoGet 停更后失效的地方：
 * 接口没被"专门封杀"，是 salt / app_version / DS 签名 / 设备指纹不再匹配。
 * 所以这里刻意不写死任何 salt：由使用者从自己信任的来源填入，失效时改一处即可，
 * 不必重新编译 APK。参数为空时同步入口会明确提示，不会假装请求成功。
 */
final class HoyoConfig {
    private static final String PREF = "hoyo-config";

    static final String URL_ROLES_BASE =
            "https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie";
    /** 通过 SToken 换 Auth Key B（auth_appid=webview_gacha），原神可用 */
    static final String URL_GEN_AUTHKEY =
            "https://api-takumi.miyoushe.com/binding/api/genAuthKey";
    /** 米游社一键同步支持的游戏；星铁官方接口只有汇总，见 HoyoRecordSync */
    static final String[][] MYS_GAMES = {
        {"hk4e_cn", "原神"}, {"hkrpg_cn", "星穹铁道"}, {"nap_cn", "绝区零"}
    };
    static final String URL_GACHA_RECORD =
            "https://api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/gacha_record";
    static final String LOGIN_URL =
            "https://user.mihoyo.com/#/login";

    // UIGF 文档：gacha_record / genAuthKey 用 LK2 salt + DS1
    static final int CLIENT_TYPE = 5;       // x-rpc-client_type
    static final String GAME_BIZ = "nap_cn";
    // 绝区零官方 API 的六个频道；UIGF v4.2 标准只列了前四个
    static final String[] GACHA_TYPES = {"1", "2", "3", "5", "102", "103"};

    // ---- ADB / Shizuku 取数与自动填参 ----
    static final String MYS_PACKAGE = "com.mihoyo.hyperion";   // 米游社
    /** 按 game_biz 选官方抽卡记录端点；authkey 由 logcat 抓到的链接里带 */
    static final String[][] GACHA_ENDPOINTS = {
        {"hk4e_cn",  "https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog"},
        {"hkrpg_cn", "https://api-takumi.mihoyo.com/common/gacha_record/api/getGachaLog"},
        {"nap_cn",   "https://public-operation-nap.mihoyo.com/common/gacha_record/api/getGachaLog"}
    };
    /** 各游戏分页轮询的卡池；绝区零官方 API 用 2001/3001/5001 这类 real_gacha_type */
    static final String[][] ADB_POOLS = {
        {"hk4e_cn",  "100,200,301,302,400,500"},
        {"hkrpg_cn", "1,2,11,12"},
        {"nap_cn",   "1,2,3,5,102,103"}
    };

    private HoyoConfig() {}

    private static SharedPreferences p(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    static String salt(Context c) { return p(c).getString("salt", "").trim(); }
    static String appVersion(Context c) { return p(c).getString("app_version", "").trim(); }
    static String deviceFp(Context c) { return p(c).getString("device_fp", "").trim(); }
    /** 登录态 Cookie 串：stoken / ltuid / ltoken / cookie_token 等，原样作为 Cookie 头发送 */
    static String cookie(Context c) { return p(c).getString("cookie", "").trim(); }

    static void save(Context c, String salt, String appVersion, String deviceFp, String cookie) {
        p(c).edit()
                .putString("salt", salt == null ? "" : salt.trim())
                .putString("app_version", appVersion == null ? "" : appVersion.trim())
                .putString("device_fp", deviceFp == null ? "" : deviceFp.trim())
                .putString("cookie", cookie == null ? "" : cookie.trim())
                .apply();
    }

    /** 缺哪些必填项就列出来，供 UI 直接显示 */
    static String missing(Context c) {
        StringBuilder sb = new StringBuilder();
        if (!HoyoCookie.hasLoginToken(cookie(c)))
            sb.append("· 米游社登录态 Cookie（点「🌐 登录米游社（整页）」登录后读取）\n");
        if (salt(c).isEmpty()) sb.append("· DS 签名 salt（对应米游社当前版本）\n");
        if (appVersion(c).isEmpty()) sb.append("· x-rpc-app_version（要与 salt 同版本）\n");
        if (deviceFp(c).isEmpty()) sb.append("· x-rpc-device_fp 设备指纹\n");
        return sb.toString();
    }
}
