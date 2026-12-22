package com.myhubpro.app;

import android.content.Intent;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.app.PendingIntent;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.UUID;

@CapacitorPlugin(name = "TermuxBridge")
public class TermuxBridgePlugin extends Plugin {
    private static final String TERMUX = "com.termux";
    private static final String CLI =
        "/data/data/com.termux/files/home/myhub/bin/myhub";

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager()
                .getPackageInfo(TERMUX, 0);
            result.put("installed", true);
            result.put("permissionGranted", getContext().checkSelfPermission("com.termux.permission.RUN_COMMAND") == PackageManager.PERMISSION_GRANTED);
            result.put("version", info.versionName == null ? "unknown" : info.versionName);
        } catch (Exception e) {
            result.put("installed", false);
            result.put("permissionGranted", false);
            result.put("version", "");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void run(PluginCall call) {
        String operation = call.getString("operation", "");
        String name = call.getString("name", "");
        String command = call.getString("command", "").trim();
        String[] args;
        String executable = CLI;

        switch (operation) {
            case "shell":
                if (command.isEmpty() || command.length() > 16000) {
                    call.reject("Enter a command (maximum 16000 characters).");
                    return;
                }
                executable = "/data/data/com.termux/files/usr/bin/bash";
                args = new String[]{"-lc", command};
                break;
            case "status":
            case "env":
            case "brief":
            case "backup":
                args = new String[]{operation};
                break;
            case "keys-list":
                args = new String[]{"keys", "list"};
                break;
            case "keys-set":
            case "keys-remove":
            case "ai-call": {
                String provider = call.getString("provider", "");
                String model = call.getString("model", "");
                if (!provider.matches("[A-Za-z0-9._-]{1,60}")) {
                    call.reject("Invalid provider.");
                    return;
                }
                if (operation.equals("keys-set")) args = new String[]{"keys", "set", provider};
                else if (operation.equals("keys-remove")) args = new String[]{"keys", "remove", provider};
                else {
                    if (model.isEmpty() || model.length() > 180) {
                        call.reject("Invalid model.");
                        return;
                    }
                    args = new String[]{"ai-call", provider, model};
                }
                break;
            }
            case "new":
                if (!name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,49}")) {
                    call.reject("Use a project name containing only letters, numbers, dots, dashes or underscores.");
                    return;
                }
                args = new String[]{"new", name};
                break;
            default:
                call.reject("This MyHub operation is not enabled.");
                return;
        }

        String id = UUID.randomUUID().toString();
        Intent callback = new Intent(getContext(), TermuxResultReceiver.class);
        callback.setAction("com.myhubpro.TERMUX_RESULT." + id);

        int flags = PendingIntent.FLAG_ONE_SHOT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }

        PendingIntent pending = PendingIntent.getBroadcast(
            getContext(), id.hashCode(), callback, flags
        );

        Intent intent = new Intent("com.termux.RUN_COMMAND");
        intent.setClassName(TERMUX, "com.termux.app.RunCommandService");
        intent.putExtra("com.termux.RUN_COMMAND_PATH", executable);
        intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", args);
        String stdin = call.getString("stdin", null);
        if (stdin != null) intent.putExtra("com.termux.RUN_COMMAND_STDIN", stdin);
        intent.putExtra("com.termux.RUN_COMMAND_WORKDIR",
            "/data/data/com.termux/files/home");
        intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
        intent.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pending);
        intent.putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "MyHub: " + operation);

        try {
            TermuxResultReceiver.register(id, call);
            ComponentName started = getContext().startService(intent);
            if (started == null) {
                TermuxResultReceiver.CALLS.remove(id);
                call.reject("Termux did not accept the command request.");
            }
        } catch (Exception e) {
            TermuxResultReceiver.CALLS.remove(id);
            pending.cancel();
            call.reject("Could not start Termux. Check installation and RUN_COMMAND permission.", e);
        }
    }
}
