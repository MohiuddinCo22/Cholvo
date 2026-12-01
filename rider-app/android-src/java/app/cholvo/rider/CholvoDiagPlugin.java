package app.cholvo.rider;

import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.location.LocationManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Reads the phone settings the Diagnostics screen needs and opens the right settings page. */
@CapacitorPlugin(name = "CholvoDiag")
public class CholvoDiagPlugin extends Plugin {

    private Context ctx() { return getContext(); }

    @PluginMethod
    public void status(PluginCall call) {
        try { statusInner(call); } catch (Throwable e) { call.reject("status_failed"); }
    }

    private void statusInner(PluginCall call) {
        Context c = ctx();
        JSObject r = new JSObject();
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase());
        r.put("model", Build.MODEL);

        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= 23 && pm != null) ignoring = pm.isIgnoringBatteryOptimizations(c.getPackageName());
        r.put("ignoringBattery", ignoring);

        boolean restricted = false;
        ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
        if (Build.VERSION.SDK_INT >= 28 && am != null) restricted = am.isBackgroundRestricted();
        r.put("backgroundRestricted", restricted);

        r.put("notifEnabled", NotificationManagerCompat.from(c).areNotificationsEnabled());

        int importance = -1;
        boolean hasSound = false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel ch = nm == null ? null : nm.getNotificationChannel("orders_v2");
            if (ch != null) {
                importance = ch.getImportance();
                hasSound = ch.getSound() != null && importance >= NotificationManager.IMPORTANCE_DEFAULT;
            }
            if (nm != null && Build.VERSION.SDK_INT >= 23) r.put("dnd", nm.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL);
        }
        r.put("channelImportance", importance);   // -1 = channel missing, 4/5 = pops up with sound
        r.put("channelSound", hasSound);

        AudioManager au = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        if (au != null) {
            r.put("ringerMode", au.getRingerMode());   // 0 silent, 1 vibrate, 2 normal
            r.put("notifVolume", au.getStreamVolume(AudioManager.STREAM_NOTIFICATION));
            r.put("mediaVolume", au.getStreamVolume(AudioManager.STREAM_MUSIC));
        }

        boolean autoTime = true, autoZone = true;
        try {
            autoTime = Settings.Global.getInt(c.getContentResolver(), Settings.Global.AUTO_TIME, 1) == 1;
            autoZone = Settings.Global.getInt(c.getContentResolver(), Settings.Global.AUTO_TIME_ZONE, 1) == 1;
        } catch (Exception ignored) { }
        r.put("autoTime", autoTime);
        r.put("autoTimeZone", autoZone);

        LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
        boolean locOn = true;
        if (lm != null) {
            try { locOn = lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) { }
        }
        r.put("locationEnabled", locOn);
        r.put("locFine", c.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED);
        boolean bg = true;
        if (Build.VERSION.SDK_INT >= 29) bg = c.checkSelfPermission(android.Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
        r.put("locBackground", bg);
        call.resolve(r);
    }

    private void start(Intent i) {
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx().startActivity(i);
        } catch (Throwable e) {
            try { Intent d = appDetails(); d.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); ctx().startActivity(d); } catch (Throwable ignored) { }
        }
    }

    private Intent appDetails() {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx().getPackageName()));
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) { start(appDetails()); call.resolve(); }

    @PluginMethod
    public void openLocationSettings(PluginCall call) { start(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)); call.resolve(); }

    @PluginMethod
    public void openDateSettings(PluginCall call) { start(new Intent(Settings.ACTION_DATE_SETTINGS)); call.resolve(); }

    @PluginMethod
    public void openSoundSettings(PluginCall call) { start(new Intent(Settings.ACTION_SOUND_SETTINGS)); call.resolve(); }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent i;
        if (Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, ctx().getPackageName());
            i.putExtra(Settings.EXTRA_CHANNEL_ID, "orders_v2");
        } else if (Build.VERSION.SDK_INT >= 21) {
            i = new Intent("android.settings.APP_NOTIFICATION_SETTINGS");
            i.putExtra("app_package", ctx().getPackageName());
            i.putExtra("app_uid", ctx().getApplicationInfo().uid);
        } else i = appDetails();
        try { start(i); } catch (Exception e) { start(appDetails()); }
        call.resolve();
    }

    /** "Don't optimise battery" prompt (needs REQUEST_IGNORE_BATTERY_OPTIMIZATIONS in the manifest). */
    @PluginMethod
    public void requestIgnoreBattery(PluginCall call) {
        try {
            start(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx().getPackageName())));
        } catch (Exception e) {
            try { start(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception e2) { start(appDetails()); }
        }
        call.resolve();
    }

    /** Auto-start / protected-apps page of the phone maker. Android has no standard page, so known ones are tried in turn. */
    @PluginMethod
    public void openAutoStart(PluginCall call) {
        String[][] known = {
            {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
            {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
            {"com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity"},
            {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
            {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
            {"com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity"},
            {"com.letv.android.letvsafe", "com.letv.android.letvsafe.AutobootManageActivity"},
            {"com.asus.mobilemanager", "com.asus.mobilemanager.powersaver.PowerSaverSettings"},
            {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"},
            {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
        };
        PackageManager pm = ctx().getPackageManager();
        for (String[] k : known) {
            Intent i = new Intent().setComponent(new ComponentName(k[0], k[1]));
            if (i.resolveActivity(pm) != null) {
                try { start(i); JSObject r = new JSObject(); r.put("opened", true); call.resolve(r); return; } catch (Exception ignored) { }
            }
        }
        start(appDetails());
        JSObject r = new JSObject(); r.put("opened", false);
        call.resolve(r);
    }

    /** Posts a test alert on the same "orders_v2" channel real orders use, so the rider sees and hears exactly what an order does. */
    @PluginMethod
    public void testNotification(PluginCall call) {
        Context c = ctx();
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) { call.reject("disabled"); return; }
        int icon = c.getResources().getIdentifier("ic_stat_cholvo", "drawable", c.getPackageName());
        if (icon == 0) icon = android.R.drawable.ic_dialog_info;
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, "orders_v2")
            .setSmallIcon(icon)
            .setContentTitle("Cholvo test alert")
            .setContentText("If you see and hear this, new-order alerts will work.")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL);
        try {
            NotificationManagerCompat.from(c).notify(7001, b.build());
            // the order sound file is long: remove the test alert after 4 s so its sound stops too
            new Handler(Looper.getMainLooper()).postDelayed(() -> NotificationManagerCompat.from(c).cancel(7001), 4000);
            call.resolve();
        } catch (Throwable e) {
            call.reject("disabled");
        }
    }
}
