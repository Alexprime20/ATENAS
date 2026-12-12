# 📡 ATENAS — Institutional Telephone Directory (CORPOELEC Falcón)

**ATENAS** (`v3.14.1`) is a cross-platform mobile application built to streamline lookup, external dialing, management, and technical support for internal telephone extensions (**VoIP**, **BP250**, and **CANTV**) at **CORPOELEC Falcón** (*Automation, Information Technology, and Telecommunications Division — ATIT*).

Designed with a minimalist, iOS-inspired interface and custom native Android branding, it combines mandatory staff authentication, privacy-masked biometric lock screens, automatic 3-minute inactivity session lock, first-login confidentiality consent tracking, one-swipe external phone dialing, offline-first local caching, role-aware help & tutorials, native Android downloads with system notifications, seamless in-app APK auto-updates with real-time progress tracking, and a full administrative dashboard with session auditing.

---

## ✨ Key Features

### 🔐 Staff Authentication, Privacy Masking & Session Security
- **Mandatory Institutional Access Gate:** Staff members authenticate against the Cloud Firestore `personal` directory using their institutional credentials, backed by local offline cache validation.
- **Privacy-Masked Lock Screen (`v3.9.0`):** On the biometric quick-unlock screen, the worker's full name is masked with asterisks (e.g., `A*******o`) and their National ID (`Cédula`) is hidden from view to prevent shoulder-surfing.
- **Automatic 3-Minute Inactivity & Background Lock (`v3.9.0`):** Monitors user interaction (`touch`, `scroll`, `keydown`) and Android app lifecycle states (`visibilitychange` / `appStateChange`), automatically locking the session and requiring re-authentication after 3 minutes of inactivity or background suspension.
- **First-Login Confidentiality & Non-Disclosure Consent (`v3.8.0`):** On a worker's first login, the app displays a mandatory institutional confidentiality agreement prohibiting unauthorized external disclosure of internal extensions, node structures, or personnel assignments. Acceptance (`terminosAceptados`, `fechaAceptacionTerminos`, and `versionTerminos`) is persisted directly to their Cloud Firestore record and cached locally.
- **Native Fingerprint & Face Unlock:** Powered by `@aparajita/capacitor-biometric-auth`, users can opt in after their first credential login to unlock the app instantaneously using their Android device's native fingerprint sensor or facial recognition.

### 📞 Multi-Central Lookup & One-Swipe External Dialing
- **Unified VoIP, BP250 & CANTV Support (`v3.10.0`):** Manages and routes internal extensions across **VoIP**, **BP250**, and **CANTV** lines from a single interface.
- **Swipe-to-Dial External Translation (`v3.9.0` – `v3.10.0`):** While directory cards display concise internal extensions, swiping right on any card automatically maps the extension to its corresponding external PSTN/cellular routing prefix based on the central type (**VoIP**, **BP250**, or **CANTV**), copies the full number to the clipboard, and launches the native Android phone dialer (`tel:`). Tapping the card copies the short internal extension.
- **Instant Spotlight Search:** Real-time, accent- and case-insensitive filtering by extension number, department/management area, or assigned personnel.
- **Role-Aware Interface:** Standard staff users see a unified, streamlined directory with status filter chips (*All*, *Assigned*, *Available*) and dynamic department shortcuts, while PBX central tabs (*VoIP*, *BP250*, *CANTV*, *All*) and *No Connector* entries remain reserved for administrators.
- **Pinned Favorites & Smart Offline Fallback:** Pin up to 8 frequently used extensions at the top and operate seamlessly on internal intranets without external internet access via local caching.

### 📖 Role-Aware Help Center, Accessibility & Customization
- **Interactive FAQ & Step-by-Step Tutorials (`v3.11.0`):** Built-in searchable **Frequently Asked Questions** accordion and **Usage Tutorials** that dynamically adapt their content based on the active role (Standard Staff vs. Administrator).
- **OLED Dark Mode:** High-contrast pure-black dark theme persisted across sessions.
- **Font Size Scaling (`A` / `A+` / `A++`):** Dynamic typography scaling designed for comfortable reading by older adults.
- **Password Visibility Toggle:** Automatic show/hide eye button built into all credential inputs.

### 🔄 In-App OTA / APK Auto-Update System (`v3.13.0` – `v3.14.1`)
- **Remote Version Checking:** Automatically queries Cloud Firestore (`config/app`) on startup—and manually via an iOS-styled **Check for Updates** button in the sidebar—comparing local semantic versioning against the latest published release.
- **App Store-Style Update Modal (`v3.14.0`):** Features a centered update sheet displaying version comparison badges (`v3.14.0 → v3.14.1`), structured release notes, and support for optional or mandatory update enforcement.
- **In-App Download with Real-Time Progress & Native Installer (`v3.14.1`):** Downloads the `.apk` binary directly inside the app via `@capacitor/filesystem` with a live animated shimmer progress bar (`0%` → `100%` and megabyte counter), triggers native status-bar notifications, and launches the native Android package installer (`@capacitor-community/file-opener`) without external browser redirects.

### 🛠️ Administrative Management (Firebase Auth + Cloud Firestore)
- **Full Extension CRUD with Swipe Actions:** Create, edit (featuring a quick selector for *Available*, *No Connector*, or *Custom Department*), and delete individual records across **VoIP**, **BP250**, and **CANTV**, protected by institutional Firebase authentication.
- **Staff Roster Management (`personal` Collection):** Register, search, edit, and remove authorized CORPOELEC personnel (Full Name, National ID, Employee ID, and confidentiality acceptance status badge) directly from the admin floating menu and sidebar drawer.
- **Bulk Excel / CSV Import & Native Android Downloads (`v3.11.0`):**
  - Read and synchronize `.xlsx` workbooks with dedicated `VoIP`, `BP250`, and `CANTV` sheets via SheetJS, including a downloadable sample template.
  - Export `.xlsx` and `.csv` backups directly into the Android device's public **Downloads** (`Download/`) folder using `@capacitor/filesystem` and native status-bar notifications via `@capacitor/local-notifications`.
- **Real-Time Stats & Audit Log:** Live central occupancy metrics and a local audit trail tracking all administrative actions (creations, updates, staff changes, bulk imports, and deletions).
- **Protected Database Wipe:** Batch deletion of the Firestore extensions collection requiring mandatory administrator password re-authentication.

---

## 🛠️ Tech Stack
- **Frontend:** HTML5, CSS3 (CSS Variables, Flexbox/Grid, Glassmorphism, Shimmer Animations), Vanilla JavaScript (ES6+).
- **Native Wrapper & Plugins:** Capacitor 8 (Android) + `@capacitor/filesystem@8`, `@capacitor/local-notifications@8`, `@capacitor-community/file-opener@8`, and `@aparajita/capacitor-biometric-auth`.
- **Backend & Cloud:** Firebase Authentication REST API & Cloud Firestore REST API (`extensiones`, `personal`, and `config/app` collections with field-scoped security rules).
- **Spreadsheet Processing:** SheetJS (`xlsx`).

---

## 📂 Project Structure

```text
corpodirect-app/
├── android/                           # Native Android project (ATENAS branding, permissions & adaptive icons)
│   └── app/src/main/
│       └── AndroidManifest.xml        # Network, biometric, storage, notifications & APK install permissions
├── www/
│   ├── index.html                     # App layout, masked auth gate, consent modal, help & update modals
│   ├── styles.css                     # Design system, light/dark OLED themes, progress shimmer & font scaling
│   ├── app.js                         # Core logic, swipe-to-dial, in-app APK updater & Firebase sync
│   └── logo-corpoelec.png             # Institutional branding asset
├── capacitor.config.json              # Capacitor configuration (ve.gob.corpoelec.falcon.corpodirect)
├── package.json                       # Project dependencies and Capacitor plugins
└── .gitignore                         # Build artifacts and node_modules exclusions