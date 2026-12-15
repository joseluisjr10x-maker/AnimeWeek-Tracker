package com.animeweek.tracker;

import android.os.Bundle;
import android.content.Intent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private BackupBridge animeWeekBackupBridge;
    private UpdateInstaller animeWeekUpdateInstaller;
    private BackNavigationBridge animeWeekNavigationBridge;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        animeWeekBackupBridge = new BackupBridge(this);
        animeWeekUpdateInstaller = new UpdateInstaller(this);
        animeWeekUpdateInstaller.register();
        animeWeekNavigationBridge = new BackNavigationBridge();

        getBridge()
                .getWebView()
                .addJavascriptInterface(
                        animeWeekBackupBridge,
                        "AnimeWeekBackup"
                );

        getBridge()
                .getWebView()
                .addJavascriptInterface(
                        animeWeekUpdateInstaller,
                        "AndroidUpdateInstaller"
                );

        getBridge()
                .getWebView()
                .addJavascriptInterface(
                        animeWeekNavigationBridge,
                        "AnimeWeekNavigation"
                );

        // Intercept Android system and predictive-back gestures before the Activity can finish.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    // Fail safe: do not close the app while its web navigation is unavailable.
                    return;
                }

                webView.evaluateJavascript(
                        "(function(){var h=window.__animeWeekHandleBack;"
                                + "if(typeof h!=='function')return 'unhandled';"
                                + "return h()===false?'unhandled':'handled';})()",
                        result -> {
                            if ("\"unhandled\"".equals(result) && webView.canGoBack()) {
                                webView.evaluateJavascript("history.back()", null);
                            }
                        }
                );
            }
        });
    }

    private final class BackNavigationBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> {
                if (!isFinishing()) {
                    finish();
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (animeWeekUpdateInstaller != null) {
            animeWeekUpdateInstaller.onHostResume();
        }
    }

    @Override
    public void onDestroy() {
        if (animeWeekUpdateInstaller != null) {
            animeWeekUpdateInstaller.release();
        }
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            String[] permissions,
            int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == UpdateInstaller.REQUEST_POST_NOTIFICATIONS &&
                animeWeekUpdateInstaller != null) {
            boolean granted = grantResults.length > 0 &&
                    grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            animeWeekUpdateInstaller.onNotificationPermissionResult(granted);
        }
    }

    @Override
    protected void onActivityResult(
            int requestCode,
            int resultCode,
            Intent data
    ) {
        super.onActivityResult(requestCode, resultCode, data);

        if (animeWeekBackupBridge != null) {
            animeWeekBackupBridge.handleActivityResult(
                    requestCode,
                    resultCode,
                    data
            );
        }
    }
}
