import UIKit
import Capacitor

class SafetyZoneViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(OfflineSyncPlugin())
    }
}
