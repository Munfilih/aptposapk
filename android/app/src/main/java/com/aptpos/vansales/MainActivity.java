package com.aptpos.vansales;

import android.graphics.Color;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private static final BigInteger MOD_12_DIGITS = BigInteger.valueOf(1_000_000_000_000L);

    private static class DeviceIdentityBridge {
        private final String systemCode;

        DeviceIdentityBridge(String systemCode) {
            this.systemCode = systemCode;
        }

        @JavascriptInterface
        public String getSystemCode() {
            return systemCode;
        }
    }

    private String computePermanentSystemCode() {
        try {
            String androidId = Settings.Secure.getString(
                    getContentResolver(),
                    Settings.Secure.ANDROID_ID
            );
            if (androidId == null || androidId.trim().isEmpty()) {
                return "";
            }
            String input = "aptPOS-android-system-code-v1:" + androidId.trim().toUpperCase(Locale.US);
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            BigInteger numeric = new BigInteger(1, digest).mod(MOD_12_DIGITS);
            return String.format(Locale.US, "%012d", numeric);
        } catch (Exception ignored) {
            return "";
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String permanentSystemCode = computePermanentSystemCode();
        if (bridge != null && bridge.getWebView() != null && permanentSystemCode.length() == 12) {
            bridge.getWebView().addJavascriptInterface(
                    new DeviceIdentityBridge(permanentSystemCode),
                    "AptPosDevice"
            );
        }

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, true);
        window.setStatusBarColor(Color.parseColor("#0F172A"));
        window.setNavigationBarColor(Color.parseColor("#0F172A"));

        WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(window, window.getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(Color.parseColor("#0F172A"));
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars()
                                | WindowInsetsCompat.Type.displayCutout()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return windowInsets;
            });
        }
    }
}
