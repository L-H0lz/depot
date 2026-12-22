package io.github.lh0lz.depot;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DateiPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
