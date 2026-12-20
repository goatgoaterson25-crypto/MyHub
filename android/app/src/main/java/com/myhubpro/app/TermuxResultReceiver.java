package com.myhubpro.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.util.concurrent.ConcurrentHashMap;

public class TermuxResultReceiver extends BroadcastReceiver {
    static final ConcurrentHashMap<String, PluginCall> CALLS =
        new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Runnable> TIMEOUTS =
        new ConcurrentHashMap<>();
    private static final Handler HANDLER = new Handler(Looper.getMainLooper());

    static void register(String id, PluginCall call) {
        CALLS.put(id, call);
        Runnable timeout = () -> {
            PluginCall pending = CALLS.remove(id);
            TIMEOUTS.remove(id);
            if (pending != null) pending.reject("Termux command timed out after 2 minutes.");
        };
        TIMEOUTS.put(id, timeout);
        HANDLER.postDelayed(timeout, 120000);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String prefix = "com.myhubpro.TERMUX_RESULT.";
        if (action == null || !action.startsWith(prefix)) return;

        String id = action.substring(prefix.length());
        if (!id.matches("[0-9a-fA-F-]{36}")) return;

        Runnable timeout = TIMEOUTS.remove(id);
        if (timeout != null) HANDLER.removeCallbacks(timeout);

        PluginCall call = CALLS.remove(id);
        if (call == null) return;

        Bundle result = intent.getBundleExtra("result");
        if (result == null) {
            call.reject("Termux returned no result bundle.");
            return;
        }

        int errorCode = result.getInt("err", 0);
        String errorMessage = result.getString("errmsg", "");
        if (errorCode != -1) {
            call.reject(errorMessage.isEmpty()
                ? "Termux could not execute the command. Error: " + errorCode
                : errorMessage);
            return;
        }

        JSObject data = new JSObject();
        data.put("stdout", result.getString("stdout", ""));
        data.put("stderr", result.getString("stderr", ""));
        data.put("exitCode", result.getInt("exitCode", -1));
        data.put("errorCode", errorCode);
        data.put("errorMessage", errorMessage);
        call.resolve(data);
    }
}
