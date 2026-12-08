package app.safetyzone.technician;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineSyncPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
