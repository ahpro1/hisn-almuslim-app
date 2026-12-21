package com.hisnalmuslim.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Keep the layout as designed: ignore the system font-size setting, which the
        // WebView would otherwise apply on top of the page's own sizes. The app has its
        // own text-size control in settings.
        getBridge().getWebView().getSettings().setTextZoom(100);
    }
}
