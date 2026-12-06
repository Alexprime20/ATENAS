# 📡 ATENAS — Institutional Telephone Directory (CORPOELEC Falcón)

**ATENAS** (`v3.9.0`) is a cross-platform mobile application built to streamline lookup, external dialing, management, and technical support for internal telephone extensions (**VoIP** and **BP250**) at **CORPOELEC Falcón** (*Automation, Information Technology, and Telecommunications Division — ATIT*).

Designed with a minimalist, iOS-inspired interface and custom native Android branding, it combines mandatory staff authentication, privacy-masked biometric lock screens, automatic 3-minute inactivity session lock, first-login confidentiality consent tracking, one-swipe external phone dialing, offline-first local caching, accessibility tools, and a full administrative dashboard with session auditing.

---

## ✨ Key Features

### 🔐 Staff Authentication, Privacy Masking & Session Security
- **Mandatory Institutional Access Gate:** Staff members authenticate against the Cloud Firestore `personal` directory using their institutional credentials, backed by local offline cache validation.
- **Privacy-Masked Lock Screen (`v3.9.0`):** On the biometric quick-unlock screen, the worker's full name is masked with asterisks (e.g., `A*******o`) and their National ID (`Cédula`) is hidden from view to prevent shoulder-surfing.
- **Automatic 3-Minute Inactivity & Background Lock (`v3.9.0`):** Monitors user interaction (`touch`, `scroll`, `keydown`) and Android app lifecycle states (`visibilitychange` / `appStateChange`), automatically locking the session and requiring re-authentication after 3 minutes of inactivity or background suspension.
- **First-Login Confidentiality & Non-Disclosure Consent (`v3.8.0`):** On a worker's first login, the app displays a mandatory institutional confidentiality agreement prohibiting unauthorized external disclosure of internal extensions, node structures, or personnel assignments. Acceptance (`terminosAceptados`, `fechaAceptacionTerminos`, and `versionTerminos`) is persisted directly to their Cloud Firestore record and cached locally.
- **Native Fingerprint & Face Unlock:** Powered by `@aparajita/capacitor-biometric-auth`, users can opt in after their first credential login to unlock the app instantaneously using their Android device's native fingerprint sensor or facial recognition.

### 📞 Lookup & One-Swipe External Dialing
- **Swipe-to-Dial External Translation (`v3.9.0`):** While cards display concise internal extensions (`484xx`, `41xx`, `42xx`), swiping right on any card automatically translates the extension into its full external PSTN/cellular dial number (**VoIP** `484xx` → `026825084xx`; **BP250** `41xx`/`42xx` → `026840041xx` / `026840042xx`), copies it to the clipboard, and launches the native Android phone dialer (`tel:`). Tapping the card copies the short internal extension.
- **Instant Spotlight Search:** Real-time, accent- and case-insensitive filtering by extension number, department/management area, or assigned personnel.
- **Role-Aware Interface:** Standard staff users see a unified, streamlined directory with status filter chips (*All*, *Assigned*, *Available*) and dynamic department shortcuts, while PBX central tabs (*VoIP*, *BP250*, *All*) and *No Connector* entries remain reserved for administrators.
- **Pinned Favorites & Smart Offline Fallback:** Pin up to 8 frequently used extensions at the top and operate seamlessly on internal intranets without external internet access via local caching.

### ♿ Accessibility & Customization
- **OLED Dark Mode:** High-contrast pure-black dark theme persisted across sessions.
- **Font Size Scaling (`A` / `A+` / `A++`):** Dynamic typography scaling designed for comfortable reading by older adults.
- **Password Visibility Toggle:** Automatic show/hide eye button built into all credential inputs.

### 🛠️ Administrative Management (Firebase Auth + Cloud Firestore)
- **Full Extension CRUD with Swipe Actions:** Create, edit (featuring a quick selector for *Available*, *No Connector*, or *Custom Department*), and delete individual records protected by institutional Firebase authentication.
- **Staff Roster Management (`personal` Collection):** Register, search, edit, and remove authorized CORPOELEC personnel (Full Name, National ID, Employee ID, and confidentiality acceptance status badge) directly from the admin floating menu and sidebar drawer.
- **Bulk Excel / CSV Import & Export:** Read and generate `.xlsx` workbooks (with separate `VoIP` and `BP250` sheets) via SheetJS, including a downloadable sample template and `.csv` export.
- **Real-Time Stats & Audit Log:** Live central occupancy metrics and a local audit trail tracking all administrative actions (creations, updates, staff changes, bulk imports, and deletions).
- **Protected Database Wipe:** Batch deletion of the Firestore extensions collection requiring mandatory administrator password re-authentication.

---

## 🛠️ Tech Stack
- **Frontend:** HTML5, CSS3 (CSS Variables, Flexbox/Grid, Glassmorphism), Vanilla JavaScript (ES6+).
- **Native Wrapper & Plugins:** Capacitor (Android) + `@aparajita/capacitor-biometric-auth` (`v10.0.0`).
- **Backend & Cloud:** Firebase Authentication REST API & Cloud Firestore REST API (with field-scoped security rules for worker consent updates).
- **Spreadsheet Processing:** SheetJS (`xlsx`).

---

## 📂 Project Structure

```text
corpodirect-app/
├── android/                 # Native Android project (ATENAS branding & adaptive mipmap icons)
├── www/
│   ├── index.html           # App layout, masked auth gate, confidentiality modal, and sidebar drawer
│   ├── styles.css           # Design system, light/dark OLED themes, consent modal, and font scaling
│   ├── app.js               # Core logic, swipe-to-dial, inactivity lock, biometrics, and Firebase sync
│   └── logo-corpoelec.png   # Institutional branding asset
├── capacitor.config.json    # Capacitor configuration (ve.gob.corpoelec.falcon.corpodirect)
├── package.json             # Project dependencies and Capacitor plugins
└── .gitignore               # Build artifacts and node_modules exclusions