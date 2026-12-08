# Safety Zone Technician — Free iPhone (.ipa) Build & Install Guide (No Mac Needed)

Everything for iOS (`ios/` Xcode project + `OfflineSyncPlugin.swift` background upload via `URLSessionConfiguration.background` + native WhatsApp sharing) is ready inside `/home/osama/Coding projects/safety-zone-android`.

## Step 1: Compile the `.ipa` for Free in the Cloud (No Mac Needed)

### Option A — GitHub Actions (Recommended)
1. Create a GitHub repository (public or private) and upload/push `/home/osama/Coding projects/safety-zone-android`.
   *(Important: do NOT push `safety-zone-release.keystore` to a public repo! Keep `safety-zone-release.keystore` private or in `.gitignore` if using a public repo.)*
2. Open the **Actions** tab on GitHub → select **Build iOS IPA (Unsigned Free)** → click **Run workflow**.
3. Wait ~3 minutes, then download the **`SafetyZone-Technician-iOS-IPA`** artifact (`SafetyZone-Technician-iOS.ipa`).

### Option B — Codemagic (Free macOS M2 Tier)
1. Sign in at [codemagic.io](https://codemagic.io) with GitHub/GitLab/Bitbucket and select the repository.
2. Codemagic automatically reads `codemagic.yaml` → click **Start new build** → download **`SafetyZone-Technician-iOS.ipa`**.

---

## Step 2: Install on an iPhone for Free (Sideloadly on Windows)
Because there is no paid Apple Developer ($99/year) certificate, iPhones require signing the `.ipa` with a free Apple ID before installing:

1. Download **Sideloadly** on your Windows PC ([sideloadly.io](https://sideloadly.io)) and make sure **iTunes (non-Microsoft Store version)** is installed for USB drivers.
2. Plug the technician's iPhone into the Windows PC via USB and tap **Trust This Computer** on the iPhone.
3. Open Sideloadly, drag **`SafetyZone-Technician-iOS.ipa`** into it, enter any free Apple ID email, and click **Start**.
4. Once installed on the iPhone, open **Settings → General → VPN & Device Management** → tap your Apple ID → **Trust**.
5. *(Note: Apple's free signing expires every **7 days**; Sideloadly can auto-refresh over Wi-Fi when the PC & iPhone are on the same network, or reconnect USB for ~30 seconds weekly.)*
