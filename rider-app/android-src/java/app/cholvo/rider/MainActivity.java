package app.cholvo.rider;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CholvoDiagPlugin.class);   // phone checks for the Diagnostics screen
        super.onCreate(savedInstanceState);
    }
}
