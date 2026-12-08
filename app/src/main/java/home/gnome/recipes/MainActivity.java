package home.gnome.recipes;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public final class MainActivity extends Activity {
    private static final String SITE = "https://marilenkusha.github.io/GNOME-Recipes/";
    private WebView book;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        book = new WebView(this);
        book.setBackgroundColor(Color.rgb(5, 9, 22));
        WebSettings settings = book.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        book.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme())
                    && "marilenkusha.github.io".equals(uri.getHost())
                    && uri.getPath() != null
                    && uri.getPath().startsWith("/GNOME-Recipes/")) {
                    return false;
                }
                if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                }
                return true;
            }
        });
        setContentView(book);
        if (saved != null) book.restoreState(saved);
        else book.loadUrl(SITE);
    }
    @Override protected void onSaveInstanceState(Bundle outState) {
        book.saveState(outState);
        super.onSaveInstanceState(outState);
    }
    @Override public void onBackPressed() {
        if (book != null && book.canGoBack()) book.goBack();
        else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        if (book != null) { book.destroy(); book = null; }
        super.onDestroy();
    }
}
