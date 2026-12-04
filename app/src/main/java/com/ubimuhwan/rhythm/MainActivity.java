package com.ubimuhwan.rhythm;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * Fullscreen WebView shell for the offline "유뷤무환 리듬 게임" single-file HTML game.
 * Everything (songs included) lives in app/src/main/assets/index.html - no server needed.
 */
public class MainActivity extends Activity {

    private static final String GAME_URL = "file:///android_asset/index.html";
    private static final int REQ_FILE_CHOOSER = 4711;

    /* v7.6 · 🎮 U.M Party 100 quick switch */
    private static final String PARTY_PKG = "com.ubimuhwan.partyhub";
    private static final String PARTY_RELEASES =
            "https://github.com/jwpark12130-cloud/Uvimmuwan-beat/releases/latest";

    private WebView webView;
    private ValueCallback<Uri[]> pendingFileChooser;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // A rhythm game must never dim or sleep mid-song.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        enterImmersiveMode();

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF05060C); // matches the game's --bg

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);      // localStorage: settings + best scores
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);        // assets are served from file://
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false); // WebAudio should start at once
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        // target="_blank" links (YouTube · Suno) must become a new-window request
        // so onCreateWindow below can hand them to the system browser instead of
        // replacing the game inside this WebView.
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request == null ? null : request.getUrl();
                String scheme = url == null ? null : url.getScheme();
                if (scheme == null) return false;
                if (scheme.equals("file") || scheme.equals("about")) return false; // stay in the app
                if (scheme.equals("umswitch")) {          // v7.6 🎮 U.M Party 100
                    openPartyHub(url);
                    return true;
                }
                if (scheme.equals("http") || scheme.equals("https") || scheme.equals("mailto") || scheme.equals("tel")) {
                    openExternal(url);
                    return true;
                }
                return false;
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url == null) return false;
                Uri uri = Uri.parse(url);
                String scheme = uri.getScheme();
                if (scheme == null) return false;
                if (scheme.equals("file") || scheme.equals("about")) return false;
                if (scheme.equals("umswitch")) {          // v7.6 🎮 U.M Party 100
                    openPartyHub(uri);
                    return true;
                }
                openExternal(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                enterImmersiveMode();
                // the page can tell it is running inside the APK (link routing)
                try { view.evaluateJavascript("window.__UVM_APK=true;", null); } catch (Exception ignored) {}
            }
        });

        /* v7.6 · the home screen's 🎮 U.M Party 100 button calls this bridge;
           the umswitch://partyhub link stays as the fallback for the same move. */
        webView.addJavascriptInterface(new PartyBridge(), "UVMNative");

        // Needed for <input type="file"> (the game's song picker), plus fullscreen handling.
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                          android.os.Message resultMsg) {
                // a target="_blank" link: try to resolve it in a throw-away WebView and
                // send it to the system (YouTube app / Chrome) — never a second in-app page
                WebView probe = new WebView(MainActivity.this);
                probe.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        openExternal(request == null ? null : request.getUrl());
                        v.destroy();
                        return true;
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        if (url != null) openExternal(Uri.parse(url));
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(probe);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (pendingFileChooser != null) {
                    pendingFileChooser.onReceiveValue(null);
                }
                pendingFileChooser = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    pendingFileChooser = null;
                    return false;
                }
            }
        });

        setContentView(webView);

        if (savedInstanceState == null) {
            webView.loadUrl(GAME_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    /** Open the 🎮 U.M Party 100 app, or send the player to its release page. */
    private void openPartyHub(Uri url) {
        String host = url == null ? null : url.getHost();
        if (host != null && !host.isEmpty() && !host.equals("partyhub")) return;
        Intent launch = null;
        try {
            PackageManager pm = getPackageManager();
            launch = pm.getLaunchIntentForPackage(PARTY_PKG);
        } catch (Exception ignored) {}
        if (launch != null) {
            try {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(launch);
                return;
            } catch (Exception ignored) {}
        }
        Toast.makeText(this, "🎮 U.M Party 100 앱이 아직 설치되어 있지 않아요", Toast.LENGTH_LONG).show();
        openExternal(Uri.parse(PARTY_RELEASES));
    }

    /** JavaScript bridge for the home screen's party button. */
    private class PartyBridge {
        @JavascriptInterface
        public void openPartyHub() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.openPartyHub(Uri.parse("umswitch://partyhub"));
                }
            });
        }
    }

    /** Open http(s) · mailto · tel links outside the game (YouTube, Suno, mail …). */
    private void openExternal(Uri url) {
        if (url == null) return;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, url);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
            // no app can handle it — keep the game untouched
        }
    }

    private void enterImmersiveMode() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (pendingFileChooser != null) {
                Uri[] results = null;
                if (resultCode == Activity.RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                pendingFileChooser.onReceiveValue(results);
                pendingFileChooser = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
