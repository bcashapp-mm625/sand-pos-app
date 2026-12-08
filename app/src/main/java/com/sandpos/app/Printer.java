package com.sandpos.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.util.Set;
import java.util.UUID;

/** Bluetooth thermal printing (ESC/POS over the standard serial port profile). Plain Android only. */
public class Printer {
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    public static boolean canUse(Context c) {
        if (Build.VERSION.SDK_INT >= 31) {
            return c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    public static String list(Context c) {
        JSONArray out = new JSONArray();
        try {
            if (!canUse(c)) return out.toString();
            BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
            if (a == null) return out.toString();
            Set<BluetoothDevice> bonded = a.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    JSONObject o = new JSONObject();
                    o.put("name", d.getName() == null ? "" : d.getName());
                    o.put("address", d.getAddress());
                    out.put(o);
                }
            }
        } catch (Throwable ignored) { }
        return out.toString();
    }

    /** Returns "ok", "permission", "no-bluetooth", "bluetooth-off" or "error: ..." */
    public static String print(Context c, String address, byte[] data) {
        BluetoothSocket socket = null;
        try {
            if (!canUse(c)) return "permission";
            BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
            if (a == null) return "no-bluetooth";
            if (!a.isEnabled()) return "bluetooth-off";
            BluetoothDevice d = a.getRemoteDevice(address);
            socket = d.createRfcommSocketToServiceRecord(SPP);
            socket.connect();
            OutputStream os = socket.getOutputStream();
            os.write(data);
            os.flush();
            Thread.sleep(400);
            return "ok";
        } catch (Throwable e) {
            return "error: " + e.getMessage();
        } finally {
            try { if (socket != null) socket.close(); } catch (Throwable ignored) { }
        }
    }
}
