
package com.animeweek.tracker;

import android.os.Bundle;
import android.content.Intent;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private BackupBridge animeWeekBackupBridge;
    private UpdateInstaller animeWeekUpdateInstaller;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Route the physical Android Back button through the same in-app navigation
        // stack used by the web UI. This closes detail sheets/modals/search first,
        // returns to Home next, and exits only when the UI explicitly requests it.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }

                getBridge().getWebView().evaluateJavascript(
                        "(function(){"
                                + "if(typeof window.__animeWeekHandleBack==='function'){window.__animeWeekHandleBack();}"
                                + "else if(typeof window.__awUnifiedBack==='function'){window.__awUnifiedBack(window.Capacitor?.Plugins?.App);}"
                                + "else if(window.history.length>1){window.history.back();}"
                                + "})()",
                        null
                );
            }
        });

        animeWeekBackupBridge = new BackupBridge(this);
        animeWeekUpdateInstaller = new UpdateInstaller(this);
        animeWeekUpdateInstaller.register();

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
        if (animeWeekUpdateInstaller != null &&
                (requestCode == UpdateInstaller.REQUEST_POST_NOTIFICATIONS ||
                 requestCode == UpdateInstaller.REQUEST_AIRING_NOTIFICATIONS)) {
            boolean granted = grantResults.length > 0 &&
                    grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            if (requestCode == UpdateInstaller.REQUEST_POST_NOTIFICATIONS) {
                animeWeekUpdateInstaller.onNotificationPermissionResult(granted);
            } else {
                animeWeekUpdateInstaller.onAiringNotificationPermissionResult(granted);
            }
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

