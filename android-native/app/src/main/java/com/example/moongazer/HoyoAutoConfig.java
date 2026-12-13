package com.example.moongazer;

import android.content.Context;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.BufferedReader;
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
import java.util.zip.ZipFile;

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
        try {
            readCookieAndFp();
            p("读取米游社客户端版本…");
            ShizukuShell.ResultHolder vh = new ShizukuShell.ResultHolder();
            syncRun(vh, "dumpsys", "package", HoyoConfig.MYS_PACKAGE);
            version = pickVersion(vh.out);

            p("定位米游社安装包…");
            ShizukuShell.ResultHolder ph = new ShizukuShell.ResultHolder();
            syncRun(ph, "pm", "path", HoyoConfig.MYS_PACKAGE);
            apkPath = pickApkPath(ph.out);
            if (apkPath.isEmpty()) {
                finish("没找到米游社安装包（未安装米游社 App）；版本/指纹已自动填好，salt 仍需手动填。");
                return;
            }

            p("扫描安装包内的 DS 签名常量…");
            byte[] apk = readApk(apkPath);
            if (apk == null || apk.length == 0) { finish("安装包读不出来，只填好了版本与指纹。"); return; }
            candidates.addAll(saltCandidates(apk));
            if (candidates.isEmpty()) { finish("安装包里没扫到候选 salt，只填好了版本与指纹。"); return; }

            // 有登录态就逐个实测，挑出真的能过签名的那个
            if (hasLoginCookie(cookie)) {
                p("用真实请求验证 " + candidates.size() + " 个候选…");
                String hit = verifySalt();
                if (hit != null) candidates.clear();
                candidates.add(0, hit == null ? candidates.get(0) : hit);
                finish(hit != null ? "已实测验证 salt ✅" : "候选已自动填入，但实测没通过，先确认米游社已登录。");
            } else {
                finish("已自动填入首个候选 salt；登录米游社后会自动实测校正。");
            }
        } catch (Throwable t) {
            cb.onError("自动获取失败：" + (t.getMessage() == null ? t.toString() : t.getMessage()));
        }
    }

    private void finish(String note) {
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
        }
    }

    private byte[] readApk(String path) {
        final Object lock = new Object();
        final byte[][] box = new byte[1][];
        final String[] err = new String[1];
        ShizukuShell.runBinary(new ShizukuShell.BinaryResult() {
            @Override public void onOk(byte[] d) { synchronized (lock) { box[0] = d; lock.notifyAll(); } }
            @Override public void onFail(String m) { synchronized (lock) { err[0] = m; lock.notifyAll(); } }
        }, "cat", path);
        synchronized (lock) {
            if (box[0] == null && err[0] == null) {
                try { lock.wait(65000); } catch (InterruptedException ignored) {}
            }
        }
        return box[0];
    }

    static String pickVersion(String dump) {
        if (dump == null) return "";
        Matcher m = Pattern.compile("versionName=([^\\s]+)").matcher(dump);
        return m.find() ? m.group(1) : "";
    }

    static String pickApkPath(String out) {
        if (out == null) return "";
        for (String line : out.split("\\r?\\n")) {
            String s = line.trim().replaceFirst("^package:", "");
            if (s.endsWith("base.apk")) return s;
        }
        return "";
    }

    /**
     * 从 APK 的 dex 字节里扫 [A-Za-z0-9]{32} 候选。
     * 不解析 dex 结构（太重），只做启发式：排除全数字、要求大小写混合，
     * 再用真实请求去定夺 —— 误判顶多多试几次，不会写错参数。
     */
    static List<String> saltCandidates(byte[] apk) throws Exception {
        java.io.File tmp = java.io.File.createTempFile("mg-apk", ".apk");
        try {
            java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp);
            fo.write(apk); fo.close();
            Set<String> out = new LinkedHashSet<>();
            try (ZipFile zip = new ZipFile(tmp)) {
                java.util.Enumeration<? extends ZipEntry> en = zip.entries();
                while (en.hasMoreElements()) {
                    ZipEntry e = en.nextElement();
                    String n = e.getName();
                    if (!n.startsWith("classes") || !n.endsWith(".dex")) continue;
                    java.io.InputStream in = zip.getInputStream(e);
                    java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                    byte[] b = new byte[65536]; int k;
                    while ((k = in.read(b)) > 0) bo.write(b, 0, k);
                    in.close();
                    scan(bo.toByteArray(), out);
                    if (out.size() >= 80) break;
                }
            }
            List<String> list = new ArrayList<>(out);
            list.sort((a, b) -> Integer.compare(score(b), score(a)));
            return list.subList(0, Math.min(40, list.size()));
        } finally { tmp.delete(); }
    }

    private static void scan(byte[] dex, Set<String> out) {
        int run = 0;
        for (int i = 0; i <= dex.length; i++) {
            boolean ok = i < dex.length && ((dex[i] >= 'a' && dex[i] <= 'z')
                    || (dex[i] >= 'A' && dex[i] <= 'Z') || (dex[i] >= '0' && dex[i] <= '9'));
            if (ok) { run++; continue; }
            if (run == 32) {
                String s = new String(dex, i - run, run, java.nio.charset.StandardCharsets.US_ASCII);
                if (s.matches(".*[a-z].*") && s.matches(".*[A-Z].*") && s.matches(".*[0-9].*")) out.add(s);
            }
            run = 0;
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
