package com.example.moongazer;

import android.content.Context;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 通过 Shizuku 的 shell 身份，把同步页上原本要手填的参数自动取出来。
 *
 * 对应截图里那三项：
 *   DS 签名 salt          ← 米游社 base.apk 的 dex 常量池里扫候选，再用真实请求验证
 *   x-rpc-app_version    ← dumpsys package 的 versionName（与 APK 同版本）
 *   x-rpc-device_fp      ← WebView 登录态里的 DEVICEFP（截图里本来就有）
 * 另外登录态 Cookie 也一并从 CookieManager 读，不再需要复制粘贴。
 *
 * 这些值是米游社客户端的版本相关常量，会随版本变；做成"每次自动探测 + 实测验证 +
 * 缓存到本机"，就是为了不再由用户去网上翻现成参数、也不用重编译 APK。
 */
final class HoyoAutoConfig {

    interface Callback {
        void onProgress(String msg);
        void onDone(String summary, String salt, String version, String fp, String cookie);
        void onError(String msg);
    }

    private final Context ctx;
    private final Callback cb;
    private String version = "", fp = "", cookie = "", apkPath = "";
    private final List<String> candidates = new ArrayList<>();

    HoyoAutoConfig(Context c, Callback callback) { ctx = c; cb = callback; }

    private void p(String s) { cb.onProgress(s); }

    void run() {
        if (!ShizukuShell.installed()) { cb.onError(ShizukuShell.state()); return; }
        if (!ShizukuShell.granted()) { cb.onError(ShizukuShell.state()); return; }
        new Thread(this::work, "mg-auto-config").start();
    }

    private void work() {
        String step = "读取登录态";
        final List<String> problems = new ArrayList<>();
        try {
            readCookieAndFp();

            step = "读取米游社客户端版本";
            p("读取米游社客户端版本…");
            ShizukuShell.ResultHolder vh = new ShizukuShell.ResultHolder();
            syncRun(vh, "dumpsys", "package", HoyoConfig.MYS_PACKAGE);
            version = pickVersion(vh.out);
            if (vh.err != null) problems.add("version：" + vh.err);
            else if (version.isEmpty()) problems.add("version：dumpsys 里没有 versionName（米游社可能未安装）");

            step = "定位米游社安装包";
            p("定位米游社安装包…");
            ShizukuShell.ResultHolder ph = new ShizukuShell.ResultHolder();
            syncRun(ph, "pm", "path", HoyoConfig.MYS_PACKAGE);
            apkPath = pickApkPath(ph.out);
            if (ph.err != null) problems.add("pm path：" + ph.err);
            if (apkPath.isEmpty()) {
                finish("没找到米游社 APK，扫不了 salt。"
                        + "确认手机上装了米游社 App；或直接用「📡 抓抽卡链接取全量记录」，那条不需要 salt。", problems);
                return;
            }

            step = "扫描安装包内的 DS 签名常量";
            p("扫描安装包内的 DS 签名常量（不落临时文件）…");
            candidates.addAll(scanApk(apkPath));
            if (candidates.isEmpty()) {
                finish("安装包里没扫到 32 位候选 salt（客户端可能加固或改了存放方式）。"
                        + "不想折腾参数就用「📡 抓抽卡链接取全量记录」。", problems);
                return;
            }

            // 有登录态就逐个实测，挑出真的能过签名的那个
            if (hasLoginCookie(cookie)) {
                step = "实测验证候选 salt";
                p("用真实请求验证 " + candidates.size() + " 个候选…");
                String hit = verifySalt();
                if (hit != null) { candidates.clear(); candidates.add(hit); }
                finish(hit != null ? "已实测验证 salt ✅"
                        : "候选已自动填入，但实测没通过：确认米游社已登录、且版本与 salt 对应。", problems);
            } else {
                finish("已自动填入首个候选 salt；登录米游社后会自动实测校正。", problems);
            }
        } catch (Throwable t) {
            String m = t.getMessage() == null ? t.toString() : t.getMessage();
            if (m.length() > 220) m = m.substring(0, 220);
            cb.onError("自动获取失败（" + step + "）：" + m
                    + "\n\n排查：Shizuku 是否已启动并授权、米游社 App 是否已装、开发者选项「USB 调试（安全设置）」是否开启。"
                    + "\n不想折腾参数：直接用「📡 抓抽卡链接取全量记录」，三游戏都不需要 salt / Cookie / 指纹。");
        }
    }

    private void finish(String note, List<String> problems) {
        String salt = candidates.isEmpty() ? HoyoConfig.salt(ctx) : candidates.get(0);
        if (version.isEmpty()) version = HoyoConfig.appVersion(ctx);
        if (fp.isEmpty()) fp = HoyoConfig.deviceFp(ctx);
        if (cookie.isEmpty()) cookie = HoyoConfig.cookie(ctx);
        HoyoConfig.save(ctx, salt, version, fp, cookie);
        String miss = HoyoConfig.missing(ctx);
        String summary = "自动填好了：app_version=" + (version.isEmpty() ? "未取到" : version)
                + " · device_fp=" + (fp.isEmpty() ? "未取到" : fp)
                + " · salt=" + (salt.isEmpty() ? "未取到" : "已填")
                + "\n" + note;
        if (!problems.isEmpty()) summary += "\n\n各步提示：\n· " + String.join("\n· ", problems);
        if (!miss.isEmpty()) summary += "\n\n仍缺：\n" + miss.trim();
        cb.onDone(summary, salt, version, fp, cookie);
    }

    /** 从 WebView 登录态里拿 Cookie 全串，并抽 DEVICEFP 当 x-rpc-device_fp */
    private void readCookieAndFp() {
        CookieManager cm = CookieManager.getInstance();
        Set<String> seen = new LinkedHashSet<>();
        StringBuilder sb = new StringBuilder();
        String[] hosts = {"https://user.mihoyo.com", "https://api-takumi.mihoyo.com",
                "https://www.miyoushe.com", "https://webstatic.mihoyo.com"};
        for (String h : hosts) {
            String c = cm.getCookie(h);
            if (c == null) continue;
            for (String part : c.split(";")) {
                String kv = part.trim(), key = kv.split("=")[0];
                if (kv.isEmpty() || !seen.add(key)) continue;
                sb.append(kv).append("; ");
                if (key.equalsIgnoreCase("DEVICEFP")) fp = kv.substring(kv.indexOf('=') + 1);
            }
        }
        cookie = sb.toString().trim();
        p(fp.isEmpty() ? "已读取登录态，但里面没有 DEVICEFP" : "已从登录态取到 device_fp");
    }

    private static boolean hasLoginCookie(String c) {
        if (c == null || c.isEmpty()) return false;
        String s = c.toLowerCase();
        return s.contains("stoken=") || s.contains("ltoken=") || s.contains("cookie_token=");
    }

    /** 同步跑一条 shell 命令（已在后台线程里） */
    private static void syncRun(ShizukuShell.ResultHolder h, String... cmd) {
        final Object lock = new Object();
        ShizukuShell.run(new ShizukuShell.Result() {
            @Override public void onOk(String out) { synchronized (lock) { h.out = out; h.err = null; lock.notifyAll(); } }
            @Override public void onFail(String m) { synchronized (lock) { h.out = ""; h.err = m; lock.notifyAll(); } }
        }, cmd);
        synchronized (lock) {
            if (h.out == null && h.err == null) {
                try { lock.wait(25000); } catch (InterruptedException ignored) {}
            }
            if (h.out == null && h.err == null) h.err = "shell 超时（25 秒无输出）";
        }
    }

    /** 借 shell 以流的方式读 APK，边读边解压 dex 扫候选；不落临时文件、不整体缓存 */
    private List<String> scanApk(String path) throws Exception {
        final Process proc = ShizukuShell.openProcess("cat", path);
        try {
            return saltCandidates(new BufferedInputStream(proc.getInputStream(), 65536));
        } finally {
            try { proc.destroy(); } catch (Throwable ignored) {}
        }
    }

    static String pickVersion(String dump) {
        if (dump == null) return "";
        Matcher m = Pattern.compile("versionName=([^\\s]+)").matcher(dump);
        return m.find() ? m.group(1) : "";
    }

    static String pickApkPath(String out) {
        if (out == null) return "";
        String fallback = "";
        for (String line : out.split("\\r?\\n")) {
            String s = line.trim().replaceFirst("^package:", "");
            if (!s.endsWith(".apk")) continue;
            if (s.endsWith("base.apk")) return s;      // dex 通常在 base.apk
            if (fallback.isEmpty()) fallback = s;      // split apk 也别空手而归
        }
        return fallback;
    }

    /**
     * 从 APK 里解压 classes*.dex，流式扫 [A-Za-z0-9]{32} 候选。
     * APK 中 dex 是 deflate 压缩的，直接扫原始字节什么都扫不到，必须先解压。
     * 不解析 dex 结构，只做启发式：要求大小写 + 数字混合，再用真实请求定夺。
     */
    static List<String> saltCandidates(InputStream raw) throws Exception {
        Set<String> out = new LinkedHashSet<>();
        ZipInputStream zis = new ZipInputStream(raw);
        try {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                String n = e.getName();
                if (n.startsWith("classes") && n.endsWith(".dex")) scanStream(zis, out);
                zis.closeEntry();
                if (out.size() >= 80) break;
            }
        } finally { try { zis.close(); } catch (Exception ignored) {} }
        List<String> list = new ArrayList<>(out);
        list.sort((a, b) -> Integer.compare(score(b), score(a)));
        return list.subList(0, Math.min(40, list.size()));
    }

    /** 兼容字节数组入口（本地自测用） */
    static List<String> saltCandidates(byte[] apk) throws Exception {
        return saltCandidates(new ByteArrayInputStream(apk));
    }

    private static void scanStream(InputStream in, Set<String> out) throws Exception {
        StringBuilder run = new StringBuilder();
        byte[] b = new byte[65536];
        int k;
        while ((k = in.read(b)) > 0) {
            for (int i = 0; i < k; i++) {
                int c = b[i] & 0xff;
                boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
                if (ok) {
                    if (run.length() <= 40) run.append((char) c);
                    else run.setLength(41);       // 超长串标记，避免误判成 32
                } else {
                    if (run.length() == 32) {
                        String v = run.toString();
                        if (v.matches(".*[a-z].*") && v.matches(".*[A-Z].*") && v.matches(".*[0-9].*")) out.add(v);
                    }
                    run.setLength(0);
                }
                if (out.size() >= 80) return;
            }
        }
    }

    private static int score(String s) {
        // salt 通常是大小写+数字混合的随机串；像 SHA/Base64/包名的降权
        int v = 0;
        if (s.matches(".*[A-Z].*") && s.matches(".*[a-z].*")) v += 2;
        if (s.matches(".*[0-9].*")) v += 2;
        if (s.matches("[0-9a-fA-F]+")) v -= 3;   // 纯 hex，多半是哈希
        return v;
    }

    /** 用候选 salt 打一次角色查询，retcode=0 即签名正确 */
    private String verifySalt() {
        for (int i = 0; i < Math.min(candidates.size(), 12); i++) {
            String s = candidates.get(i);
            try {
                String body = probe(HoyoConfig.URL_ROLES_BASE + "?game_biz=nap_cn", s);
                JSONObject o = new JSONObject(body);
                int ret = o.optInt("retcode", -999);
                if (ret == 0 || ret == 1016) return s;   // 1016=签名已过，只是没绑角色
                if (ret == -10001 || ret == 10001) continue; // 登录态问题，换 salt 也没用
            } catch (Exception ignored) {}
            try { Thread.sleep(250); } catch (InterruptedException ignored) {}
        }
        return null;
    }

    private String probe(String url, String salt) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("GET");
        c.setConnectTimeout(10000); c.setReadTimeout(12000);
        c.setRequestProperty("Cookie", cookie);
        c.setRequestProperty("x-rpc-app_version", version);
        c.setRequestProperty("x-rpc-client_type", String.valueOf(HoyoConfig.CLIENT_TYPE));
        if (!fp.isEmpty()) c.setRequestProperty("x-rpc-device_fp", fp);
        long t = System.currentTimeMillis() / 1000;
        c.setRequestProperty("DS", HoyoRecordSync.ds(salt, t, String.valueOf(100000 + (t * 31) % 100000)));
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36");
        c.setRequestProperty("Referer", "https://webstatic.mihoyo.com/");
        try {
            BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
            StringBuilder sb = new StringBuilder(); String l;
            while ((l = r.readLine()) != null) sb.append(l);
            r.close();
            return sb.toString();
        } finally { c.disconnect(); }
    }
}
