// Control de versión centralizado
const APP_VERSION = "v3.14.1";
const APP_BUILD = "Build 2026.22";
const CACHE_KEY = "atenas_directory_cache_v1";
const WORKERS_CACHE_KEY = "atenas_workers_cache_v1";
const STAFF_BIO_CRED_KEY = "atenas_staff_bio_cred_v1";
const STAFF_TERMS_ACCEPTED_KEY = "atenas_staff_terms_accepted_v1";
const PINNED_KEY = "atenas_pinned_extensions_v1";
const AUDIT_KEY = "atenas_audit_log_v1";
const FONT_SIZE_KEY = "atenas_font_size_v1";
const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutos de inactividad o segundo plano

// Credenciales reales de tu proyecto Firebase (directorio-corpoelec)
const PROJECT_ID = "directorio-corpoelec";
const API_KEY = "AIzaSyBDiAT1rFxGcVs6rVxAdF9DFNCViKUo71U";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/extensiones`;
const FIRESTORE_PERSONAL_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/personal`;
const FIRESTORE_CONFIG_APP = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/config/app`;

let directoryData = [];
let workersData = [];
let workerSearchQuery = "";
let currentCentral = "ALL";
let currentStatus = "ALL";
let currentDeptFilter = "";
let searchQuery = "";
let faqSearchQuery = "";
let adminToken = null;
let adminEmailLogged = "";
let activeStaffUser = null;
let pendingTermsWorker = null;
let pendingTermsViaBio = false;
let toastTimer = null;
let inactivityTimer = null;
let lastActivityTimestamp = Date.now();
let backgroundStartedAt = null;
let pendingImportRows = [];
let pendingDeleteId = null;
let currentDeptMode = "CUSTOM";
let remoteUpdateInfo = null;

// Inyectar versión y compilación en la barra lateral
const versionBadgeEl = document.getElementById("appVersionBadge");
const buildNumberEl = document.getElementById("appBuildNumber");
if (versionBadgeEl) versionBadgeEl.textContent = APP_VERSION;
if (buildNumberEl) buildNumberEl.textContent = APP_BUILD;

const listEl = document.getElementById("directoryList");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearch");
const cloudStatus = document.getElementById("cloudStatus");
const segmentedControlEl = document.getElementById("segmentedControl");
const segmentIndicator = document.getElementById("segmentIndicator");
const userFabContainer = document.getElementById("userFabContainer");
const btnUserRefresh = document.getElementById("btnUserRefresh");

// =========================================================
// UTILIDADES DE PRIVACIDAD Y MARCACIÓN EXTERNA DESDE CELULAR
// =========================================================
function censorWorkerName(fullName) {
  const clean = String(fullName || "").trim();
  if (!clean) return "T********r";

  return clean
    .split(/\s+/)
    .map(word => {
      if (word.length <= 1) return "*";
      if (word.length === 2) return word[0] + "*";
      return word[0] + "*".repeat(word.length - 2) + word[word.length - 1];
    })
    .join(" ");
}

function buildExternalDialNumber(tipo, rawExtension) {
  const digits = String(rawExtension || "").replace(/\D/g, "");
  if (!digits) return "";

  const cleanTipo = String(tipo || "VOIP").trim().toUpperCase();

  // Si ya viene con código de área completo (0268...)
  if (digits.startsWith("0268") && digits.length >= 11) {
    return digits;
  }

  if (cleanTipo === "VOIP") {
    // Regla VoIP: 484xx -> 026825084xx
    if (digits.length === 5 && digits.startsWith("4")) {
      return `0268250${digits.slice(1)}`;
    }
    if (digits.length === 4) {
      return `0268250${digits}`;
    }
    return `0268250${digits.slice(-4)}`;
  }

  if (cleanTipo === "BP250") {
    // Regla BP250: 41xx -> 026840041xx | 42xx -> 026840042xx
    if (digits.length === 4) {
      return `0268400${digits}`;
    }
    if (digits.length === 5 && digits.startsWith("4")) {
      return `0268400${digits.slice(1)}`;
    }
    return `0268400${digits.slice(-4)}`;
  }

  if (cleanTipo === "CANTV") {
    // Regla CANTV: 25x xxxx -> 026825xxxxx (7 dígitos empezando en 25)
    if (digits.length === 7 && digits.startsWith("25")) {
      return `0268${digits}`;
    }
    if (digits.length === 4) {
      return `0268251${digits}`;
    }
    return `0268${digits.slice(-7)}`;
  }

  return digits;
}

window.dialExternalExtension = function(tipo, rawExtension) {
  const fullNumber = buildExternalDialNumber(tipo, rawExtension);
  if (!fullNumber) return;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(fullNumber).catch(() => {});
  }

  showToast(`📞 ${fullNumber} copiado • Abriendo teléfono...`);

  setTimeout(() => {
    window.location.href = `tel:${fullNumber}`;
  }, 160);
};

// =========================================================
// CONTROL DE TAMAÑO DE TEXTO (ACCESIBILIDAD ADULTOS MAYORES)
// =========================================================
function applyFontSize(size, notify = false) {
  const validSizes = ["normal", "large", "xlarge"];
  const targetSize = validSizes.includes(size) ? size : "normal";

  if (targetSize === "normal") {
    document.documentElement.removeAttribute("data-font-size");
  } else {
    document.documentElement.setAttribute("data-font-size", targetSize);
  }

  document.querySelectorAll(".font-size-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.size === targetSize);
  });

  try {
    localStorage.setItem(FONT_SIZE_KEY, targetSize);
  } catch (e) {}

  if (notify) {
    const labels = {
      normal: "Tamaño de texto: Normal",
      large: "Tamaño de texto: Grande",
      xlarge: "Tamaño de texto: Extra Grande"
    };
    showToast(labels[targetSize]);
  }
}

const savedFontSize = localStorage.getItem(FONT_SIZE_KEY) || "normal";
applyFontSize(savedFontSize, false);

document.querySelectorAll(".font-size-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    applyFontSize(btn.dataset.size, true);
  });
});

// =========================================================
// BOTÓN DE OJITO AUTOMÁTICO EN TODOS LOS CAMPOS DE CONTRASEÑA
// =========================================================
function attachPasswordToggle(input) {
  if (!input || input.dataset.eyeAttached === "1") return;
  input.dataset.eyeAttached = "1";

  const wrapper = document.createElement("div");
  wrapper.className = "password-field-wrap";
  input.parentNode.insertBefore(wrapper, input);
  wrapper.appendChild(input);

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "password-toggle-btn";
  toggleBtn.setAttribute("aria-label", "Mostrar contraseña");

  const eyeOpenSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
      <circle cx="12" cy="12" r="3"></circle>
    </svg>
  `;
  const eyeClosedSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
      <line x1="1" y1="1" x2="23" y2="23"></line>
    </svg>
  `;

  toggleBtn.innerHTML = eyeOpenSvg;

  toggleBtn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    toggleBtn.innerHTML = isHidden ? eyeClosedSvg : eyeOpenSvg;
    toggleBtn.classList.toggle("visible", isHidden);
    toggleBtn.setAttribute("aria-label", isHidden ? "Ocultar contraseña" : "Mostrar contraseña");
  });

  wrapper.appendChild(toggleBtn);
}

function initPasswordToggles() {
  document.querySelectorAll('input[type="password"]').forEach(attachPasswordToggle);

  const observer = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        if (node.matches && node.matches('input[type="password"]')) {
          attachPasswordToggle(node);
        } else if (node.querySelectorAll) {
          node.querySelectorAll('input[type="password"]').forEach(attachPasswordToggle);
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

initPasswordToggles();

// Petición Fetch con tiempo límite (evita congelamientos en redes sin salida a internet)
async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Notificación flotante estilo Dynamic Island
function showToast(message) {
  const toast = document.getElementById("iosToast");
  const text = document.getElementById("iosToastText");
  if (!toast || !text) return;
  text.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

window.copyTextValue = function(value, label = "Dato") {
  if (!value) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).catch(() => {});
  }
  showToast(`${label} ${value} copiado`);
};

window.copyExtension = function(extNumber) {
  if (!extNumber) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(extNumber).catch(() => {});
  }
  showToast(`Extensión ${extNumber} copiada`);
};

function getStatus(item) {
  const dept = (item.departamento || "").toUpperCase();
  if (dept.includes("DISPONIBLE")) return "DISPONIBLE";
  if (dept.includes("SIN CONECTOR") || dept.includes("SIN CONECTAR")) return "SIN_CONECTOR";
  return "ASIGNADA";
}

function makeUniqueKey(tipo, extension) {
  const cleanTipo = String(tipo || "VOIP").trim().toUpperCase();
  const cleanExt = String(extension || "").trim().replace(/^0+/, "") || String(extension || "").trim();
  return `${cleanTipo}::${cleanExt}`;
}

// =========================================================
// AUTO-ACTUALIZACIÓN (FIRESTORE config/app + INSTALADOR NATIVO)
// =========================================================
const appUpdateModal = document.getElementById("appUpdateModal");
const updateMandatoryPill = document.getElementById("updateMandatoryPill");
const updateCurrentVerText = document.getElementById("updateCurrentVerText");
const updateLatestVerText = document.getElementById("updateLatestVerText");
const updateReleaseNotesBox = document.getElementById("updateReleaseNotesBox");
const updateProgressWrap = document.getElementById("updateProgressWrap");
const updateProgressLabel = document.getElementById("updateProgressLabel");
const btnLaterUpdate = document.getElementById("btnLaterUpdate");
const btnStartUpdate = document.getElementById("btnStartUpdate");
const btnCheckUpdatesManual = document.getElementById("btnCheckUpdatesManual");

function compareSemver(currentVer, latestVer) {
  const parse = v => String(v || "0.0.0")
    .replace(/^v/i, "")
    .split(".")
    .map(n => parseInt(n, 10) || 0);

  const a = parse(currentVer);
  const b = parse(latestVer);
  const len = Math.max(a.length, b.length);

  for (let i = 0; i < len; i++) {
    const numA = a[i] || 0;
    const numB = b[i] || 0;
    if (numB > numA) return 1;  // Hay versión más nueva
    if (numB < numA) return -1; // Local es mayor
  }
  return 0; // Son iguales
}

function openUpdatePromptModal(info) {
  remoteUpdateInfo = info;
  if (updateCurrentVerText) updateCurrentVerText.textContent = APP_VERSION;
  if (updateLatestVerText) updateLatestVerText.textContent = info.latestVersion;
  if (updateReleaseNotesBox) {
    updateReleaseNotesBox.textContent = info.releaseNotes || "• Mejoras de rendimiento y seguridad institucional.";
  }
  if (updateProgressWrap) updateProgressWrap.style.display = "none";
  if (btnStartUpdate) {
    btnStartUpdate.disabled = false;
    btnStartUpdate.textContent = "Actualizar Ahora";
  }

  if (info.mandatory) {
    if (updateMandatoryPill) updateMandatoryPill.textContent = "ACTUALIZACIÓN OBLIGATORIA";
    if (btnLaterUpdate) btnLaterUpdate.style.display = "none";
  } else {
    if (updateMandatoryPill) updateMandatoryPill.textContent = "ACTUALIZACIÓN DISPONIBLE";
    if (btnLaterUpdate) btnLaterUpdate.style.display = "block";
  }

  if (appUpdateModal) appUpdateModal.style.display = "flex";
}

async function checkForAppUpdates(manualTrigger = false) {
  const btnLabel = document.getElementById("btnCheckUpdatesLabel");

  if (!navigator.onLine) {
    if (manualTrigger) showToast("Sin conexión a internet para buscar actualizaciones");
    return;
  }

  if (manualTrigger && btnCheckUpdatesManual) {
    btnCheckUpdatesManual.disabled = true;
    btnCheckUpdatesManual.classList.add("checking");
    if (btnLabel) btnLabel.textContent = "Verificando versión...";
  }

  try {
    const res = await fetchWithTimeout(`${FIRESTORE_CONFIG_APP}?t=${Date.now()}`, {}, 4500);
    if (!res.ok) {
      if (manualTrigger) showToast("Ya tienes la última versión (" + APP_VERSION + ")");
      return;
    }

    const data = await res.json();
    const f = data.fields || {};
    const latestVersion = (f.latestVersion?.stringValue || "").trim();
    const apkUrl = (f.apkUrl?.stringValue || "").trim();
    const releaseNotes = (f.releaseNotes?.stringValue || "").replace(/\\n/g, "\n").trim();
    const mandatory = Boolean(f.mandatory?.booleanValue);

    if (latestVersion && apkUrl && compareSemver(APP_VERSION, latestVersion) > 0) {
      if (manualTrigger) closeDrawer();
      openUpdatePromptModal({ latestVersion, apkUrl, releaseNotes, mandatory });
    } else if (manualTrigger) {
      showToast(`ATENAS ${APP_VERSION} está al día`);
    }
  } catch (err) {
    if (manualTrigger) showToast("No se pudo verificar actualizaciones");
  } finally {
    if (manualTrigger && btnCheckUpdatesManual) {
      btnCheckUpdatesManual.disabled = false;
      btnCheckUpdatesManual.classList.remove("checking");
      if (btnLabel) btnLabel.textContent = "Buscar actualizaciones";
    }
  }
}

if (btnCheckUpdatesManual) {
  btnCheckUpdatesManual.addEventListener("click", () => {
    checkForAppUpdates(true);
  });
}

if (btnLaterUpdate) {
  btnLaterUpdate.addEventListener("click", () => {
    if (remoteUpdateInfo?.mandatory) return;
    if (appUpdateModal) appUpdateModal.style.display = "none";
  });
}

if (btnStartUpdate) {
  btnStartUpdate.addEventListener("click", async () => {
    if (!remoteUpdateInfo || !remoteUpdateInfo.apkUrl) return;

    const apkUrl = remoteUpdateInfo.apkUrl;
    const targetVer = remoteUpdateInfo.latestVersion || "nueva";
    const fileName = `ATENAS-${targetVer}.apk`;

    const progressBar = document.getElementById("updateProgressBar");
    const progressPct = document.getElementById("updateProgressPct");
    const progressBytes = document.getElementById("updateProgressBytes");
    const progressState = document.getElementById("updateProgressState");

    const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

    btnStartUpdate.disabled = true;
    btnStartUpdate.textContent = "Descargando...";
    if (btnLaterUpdate) btnLaterUpdate.disabled = true;
    if (updateProgressWrap) updateProgressWrap.style.display = "flex";
    if (progressBar) {
      progressBar.classList.remove("completed");
      progressBar.style.width = "4%";
    }
    if (progressPct) progressPct.textContent = "4%";
    if (progressBytes) progressBytes.textContent = "0.0 MB";
    if (progressState) progressState.textContent = "Conectando...";
    if (updateProgressLabel) updateProgressLabel.textContent = `Descargando ${fileName}...`;

    const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
    const Filesystem = window.Capacitor?.Plugins?.Filesystem;
    const FileOpener = window.Capacitor?.Plugins?.FileOpener;

    if (isNative && Filesystem && typeof Filesystem.downloadFile === "function") {
      let progressListener = null;
      try {
        const notifId = Math.floor(Date.now() % 100000);
        await sendNativeSystemNotification(
          `ATENAS ${targetVer} • Descargando`,
          "Descargando paquete de actualización...",
          notifId
        );

        if (typeof Filesystem.addListener === "function") {
          progressListener = await Filesystem.addListener("progress", (status) => {
            if (!status) return;
            const downloaded = Number(status.bytes || 0);
            const total = Number(status.contentLength || 0);

            let pct = 5;
            if (total > 0) {
              pct = Math.min(99, Math.max(5, Math.round((downloaded / total) * 100)));
              if (progressBytes) {
                progressBytes.textContent = `${formatMB(downloaded)} / ${formatMB(total)}`;
              }
            } else if (downloaded > 0) {
              // Curva progresiva fluida cuando el CDN no envía Content-Length (estimado ~6.5 MB)
              const estimatedTotal = Math.max(downloaded * 1.15, 6.5 * 1024 * 1024);
              pct = Math.min(96, Math.max(6, Math.round((downloaded / estimatedTotal) * 100)));
              if (progressBytes) {
                progressBytes.textContent = `${formatMB(downloaded)} descargados`;
              }
            }

            if (progressBar) progressBar.style.width = `${pct}%`;
            if (progressPct) progressPct.textContent = `${pct}%`;
            if (progressState) progressState.textContent = "Descargando paquete...";
          });
        }

        const dlResult = await Filesystem.downloadFile({
          url: apkUrl,
          path: fileName,
          directory: "CACHE",
          progress: true
        });

        // Estado 100% completado antes de abrir el instalador Android
        if (progressBar) {
          progressBar.style.width = "100%";
          progressBar.classList.add("completed");
        }
        if (progressPct) progressPct.textContent = "100%";
        if (progressState) progressState.textContent = "¡Descarga completa!";
        if (updateProgressLabel) {
          updateProgressLabel.textContent = "Abriendo instalador del sistema...";
        }

        await sendNativeSystemNotification(
          `ATENAS ${targetVer} • Lista para instalar`,
          "Confirma la instalación en pantalla.",
          notifId + 1
        );

        await new Promise(resolve => setTimeout(resolve, 450));

        const fileUri = dlResult?.path || "";
        if (fileUri && FileOpener && typeof FileOpener.open === "function") {
          await FileOpener.open({
            filePath: fileUri,
            contentType: "application/vnd.android.package-archive",
            openWithDefault: true
          });
        } else {
          alert("El plugin instalador no respondió. Revisa que hayas ejecutado 'npx cap sync android'.");
        }
      } catch (err) {
        alert("No se pudo descargar la actualización: " + (err?.message || "Verifica tu conexión"));
      } finally {
        if (progressListener && typeof progressListener.remove === "function") {
          progressListener.remove().catch(() => {});
        }
        btnStartUpdate.disabled = false;
        btnStartUpdate.textContent = "Actualizar Ahora";
        if (btnLaterUpdate) btnLaterUpdate.disabled = false;
        if (updateProgressWrap) updateProgressWrap.style.display = "none";
      }
    } else {
      window.open(apkUrl, "_blank");
      btnStartUpdate.disabled = false;
      btnStartUpdate.textContent = "Actualizar Ahora";
      if (btnLaterUpdate) btnLaterUpdate.disabled = false;
      if (updateProgressWrap) updateProgressWrap.style.display = "none";
    }
  });
}

// =========================================================
// RESALTADO DE TEXTO (SPOTLIGHT HIGHLIGHT SIN SENSIBILIDAD A TILDES)
// =========================================================
function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeSearchText(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function highlightMatch(text, query) {
  const rawText = String(text || "");
  const cleanQuery = normalizeSearchText(query).trim();
  if (!cleanQuery) return escapeHtml(rawText);

  const normText = normalizeSearchText(rawText);
  let result = "";
  let cursor = 0;
  let matchIdx = normText.indexOf(cleanQuery, cursor);

  while (matchIdx !== -1) {
    result += escapeHtml(rawText.slice(cursor, matchIdx));
    result += `<mark class="hl">${escapeHtml(rawText.slice(matchIdx, matchIdx + cleanQuery.length))}</mark>`;
    cursor = matchIdx + cleanQuery.length;
    matchIdx = normText.indexOf(cleanQuery, cursor);
  }

  result += escapeHtml(rawText.slice(cursor));
  return result;
}

// =========================================================
// CIERRE AUTOMÁTICO POR INACTIVIDAD O SEGUNDO PLANO (3 MINUTOS)
// =========================================================
function stopInactivityMonitor() {
  clearTimeout(inactivityTimer);
  inactivityTimer = null;
  backgroundStartedAt = null;
}

async function lockSessionForInactivity() {
  stopInactivityMonitor();
  if (!activeStaffUser && !adminToken) return;

  closeDrawer();
  closeFabMenu();

  // Cerrar cualquier modal abierto (excepto actualización obligatoria)
  document.querySelectorAll(".modal").forEach(m => {
    if (m.id === "appUpdateModal" && remoteUpdateInfo?.mandatory) return;
    m.style.display = "none";
  });
  if (termsConsentGate) termsConsentGate.style.display = "none";
  pendingTermsWorker = null;

  if (adminToken) {
    adminToken = null;
    adminEmailLogged = "";
    syncAdminUIState();
  }

  activeStaffUser = null;
  if (staffLoginCedulaInput) staffLoginCedulaInput.value = "";
  if (staffLoginIdInput) staffLoginIdInput.value = "";
  resetPasswordVisibility(staffAuthGate);
  await refreshBiometricGateUI();

  if (staffAuthGate) {
    staffAuthGate.classList.remove("unlocked");
  }

  showToast("Sesión cerrada por inactividad (3 min)");
}

function resetInactivityTimer() {
  lastActivityTimestamp = Date.now();
  clearTimeout(inactivityTimer);

  if (!activeStaffUser) return;

  inactivityTimer = setTimeout(() => {
    lockSessionForInactivity();
  }, INACTIVITY_TIMEOUT_MS);
}

function initInactivitySecurity() {
  const activityEvents = ["touchstart", "touchmove", "click", "keydown", "input", "scroll"];
  activityEvents.forEach(evtName => {
    window.addEventListener(evtName, () => {
      if (activeStaffUser) {
        resetInactivityTimer();
      }
    }, { passive: true, capture: true });
  });

  // Control cuando la aplicación pasa a segundo plano o se apaga la pantalla
  document.addEventListener("visibilitychange", () => {
    if (!activeStaffUser) return;

    if (document.hidden) {
      backgroundStartedAt = Date.now();
      clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        lockSessionForInactivity();
      }, INACTIVITY_TIMEOUT_MS);
    } else {
      const elapsedBg = backgroundStartedAt ? Date.now() - backgroundStartedAt : 0;
      const elapsedTotal = Date.now() - lastActivityTimestamp;
      backgroundStartedAt = null;

      if (elapsedBg >= INACTIVITY_TIMEOUT_MS || elapsedTotal >= INACTIVITY_TIMEOUT_MS) {
        lockSessionForInactivity();
      } else {
        resetInactivityTimer();
      }
    }
  });

  // Eventos nativos de Capacitor Android (appStateChange)
  const capApp = window.Capacitor?.Plugins?.App;
  if (capApp && typeof capApp.addListener === "function") {
    capApp.addListener("appStateChange", ({ isActive }) => {
      if (!activeStaffUser) return;

      if (!isActive) {
        backgroundStartedAt = Date.now();
        clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(() => {
          lockSessionForInactivity();
        }, INACTIVITY_TIMEOUT_MS);
      } else {
        const elapsedBg = backgroundStartedAt ? Date.now() - backgroundStartedAt : 0;
        const elapsedTotal = Date.now() - lastActivityTimestamp;
        backgroundStartedAt = null;

        if (elapsedBg >= INACTIVITY_TIMEOUT_MS || elapsedTotal >= INACTIVITY_TIMEOUT_MS) {
          lockSessionForInactivity();
        } else {
          resetInactivityTimer();
        }
      }
    });
  }
}

initInactivitySecurity();

// =========================================================
// CONSENTIMIENTO OBLIGATORIO DE CONFIDENCIALIDAD (PRIMERA VEZ)
// =========================================================
const termsConsentGate = document.getElementById("termsConsentGate");
const termsWorkerGreeting = document.getElementById("termsWorkerGreeting");
const termsScrollBox = document.getElementById("termsScrollBox");
const termsAcceptCheckbox = document.getElementById("termsAcceptCheckbox");
const btnAcceptTerms = document.getElementById("btnAcceptTerms");
const btnDeclineTerms = document.getElementById("btnDeclineTerms");

function getLocalAcceptedTermsMap() {
  try {
    const raw = localStorage.getItem(STAFF_TERMS_ACCEPTED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveLocalAcceptedTerms(cedula, timestamp) {
  try {
    const map = getLocalAcceptedTermsMap();
    map[String(cedula).trim()] = {
      accepted: true,
      version: APP_VERSION,
      acceptedAt: timestamp
    };
    localStorage.setItem(STAFF_TERMS_ACCEPTED_KEY, JSON.stringify(map));
  } catch (e) {}
}

function hasWorkerAcceptedTerms(worker) {
  if (!worker || !worker.cedula) return false;
  if (worker.terminosAceptados === true) return true;
  const localMap = getLocalAcceptedTermsMap();
  return Boolean(localMap[String(worker.cedula).trim()]?.accepted);
}

async function persistWorkerTermsAcceptance(worker) {
  const acceptedAt = new Date().toISOString();
  saveLocalAcceptedTerms(worker.cedula, acceptedAt);

  if (worker.docId && navigator.onLine) {
    try {
      const patchUrl = `${FIRESTORE_PERSONAL_BASE}/${worker.docId}?updateMask.fieldPaths=terminosAceptados&updateMask.fieldPaths=fechaAceptacionTerminos&updateMask.fieldPaths=versionTerminos`;
      await fetchWithTimeout(patchUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            terminosAceptados: { booleanValue: true },
            fechaAceptacionTerminos: { stringValue: acceptedAt },
            versionTerminos: { stringValue: APP_VERSION }
          }
        })
      }, 5000);
    } catch (e) {}
  }

  worker.terminosAceptados = true;
  const idx = workersData.findIndex(w => w.cedula === worker.cedula);
  if (idx !== -1) {
    workersData[idx].terminosAceptados = true;
    try {
      localStorage.setItem(WORKERS_CACHE_KEY, JSON.stringify(workersData));
    } catch (e) {}
  }
}

function showTermsConsentModal(worker, viaBiometrics = false) {
  pendingTermsWorker = worker;
  pendingTermsViaBio = viaBiometrics;
  if (termsWorkerGreeting) {
    termsWorkerGreeting.textContent = `${worker.nombre} • CI: ${worker.cedula}`;
  }
  if (termsAcceptCheckbox) {
    termsAcceptCheckbox.checked = false;
  }
  if (btnAcceptTerms) {
    btnAcceptTerms.disabled = true;
    btnAcceptTerms.textContent = "Aceptar y Continuar";
  }
  if (termsScrollBox) {
    termsScrollBox.scrollTop = 0;
  }
  if (termsConsentGate) {
    termsConsentGate.style.display = "flex";
  }
}

if (termsAcceptCheckbox && btnAcceptTerms) {
  termsAcceptCheckbox.addEventListener("change", () => {
    btnAcceptTerms.disabled = !termsAcceptCheckbox.checked;
  });
}

if (btnAcceptTerms) {
  btnAcceptTerms.addEventListener("click", async () => {
    if (!pendingTermsWorker || !termsAcceptCheckbox?.checked) return;

    btnAcceptTerms.disabled = true;
    btnAcceptTerms.textContent = "Registrando consentimiento...";

    const worker = pendingTermsWorker;
    const viaBio = pendingTermsViaBio;
    await persistWorkerTermsAcceptance(worker);

    pendingTermsWorker = null;
    if (termsConsentGate) {
      termsConsentGate.style.display = "none";
    }
    completeWorkerUnlock(worker, viaBio);
  });
}

if (btnDeclineTerms) {
  btnDeclineTerms.addEventListener("click", async () => {
    stopInactivityMonitor();
    pendingTermsWorker = null;
    if (termsConsentGate) {
      termsConsentGate.style.display = "none";
    }
    activeStaffUser = null;
    if (staffLoginIdInput) staffLoginIdInput.value = "";
    resetPasswordVisibility(staffAuthGate);
    await refreshBiometricGateUI();
    if (staffAuthGate) {
      staffAuthGate.classList.remove("unlocked");
    }
    showToast("Debes aceptar los términos institucionales para ingresar");
  });
}

// =========================================================
// ACCESO OBLIGATORIO DE PERSONAL Y BIOMETRÍA (HUELLA / ROSTRO)
// =========================================================
const staffAuthGate = document.getElementById("staffAuthGate");
const staffLoginForm = document.getElementById("staffLoginForm");
const staffLoginCedulaInput = document.getElementById("staffLoginCedula");
const staffLoginIdInput = document.getElementById("staffLoginId");
const enableBiometricCheck = document.getElementById("enableBiometricCheck");
const btnStaffLoginSubmit = document.getElementById("btnStaffLoginSubmit");
const gateConnectionStatus = document.getElementById("gateConnectionStatus");

const biometricQuickBox = document.getElementById("biometricQuickBox");
const bioSavedNameEl = document.getElementById("bioSavedName");
const btnBiometricUnlock = document.getElementById("btnBiometricUnlock");
const bioUnlockBtnText = document.getElementById("bioUnlockBtnText");

const drawerWorkerNameEl = document.getElementById("drawerWorkerName");
const drawerWorkerMetaEl = document.getElementById("drawerWorkerMeta");
const drawerBiometricToggle = document.getElementById("drawerBiometricToggle");
const drawerBioStatusDesc = document.getElementById("drawerBioStatusDesc");
const btnStaffLogout = document.getElementById("btnStaffLogout");

if (staffLoginCedulaInput) {
  staffLoginCedulaInput.addEventListener("input", () => {
    staffLoginCedulaInput.value = staffLoginCedulaInput.value.replace(/\D/g, "");
  });
}

if (staffLoginIdInput) {
  staffLoginIdInput.addEventListener("input", () => {
    staffLoginIdInput.value = staffLoginIdInput.value.replace(/[^a-zA-Z0-9\-]/g, "");
  });
}

function getBiometricPlugin() {
  const plugins = window.Capacitor?.Plugins || {};
  return plugins.BiometricAuthNative || plugins.BiometricAuth || null;
}

function getSavedBiometricProfile() {
  try {
    const raw = localStorage.getItem(STAFF_BIO_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.cedula && parsed.idPersonal && parsed.nombre) {
      return parsed;
    }
  } catch (e) {}
  return null;
}

function saveBiometricProfile(worker) {
  try {
    localStorage.setItem(STAFF_BIO_CRED_KEY, JSON.stringify({
      docId: worker.docId || "",
      nombre: worker.nombre,
      cedula: worker.cedula,
      idPersonal: worker.idPersonal,
      terminosAceptados: hasWorkerAcceptedTerms(worker)
    }));
  } catch (e) {}
}

function clearBiometricProfile() {
  try {
    localStorage.removeItem(STAFF_BIO_CRED_KEY);
  } catch (e) {}
}

function loadWorkersFromOfflineCache() {
  try {
    const raw = localStorage.getItem(WORKERS_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      workersData = parsed;
      updateWorkersBadge();
      return true;
    }
  } catch (e) {}
  return false;
}

async function fetchWorkersDirectory() {
  const hasLocalWorkers = workersData.length > 0 || loadWorkersFromOfflineCache();

  if (!navigator.onLine) {
    if (gateConnectionStatus) {
      gateConnectionStatus.textContent = hasLocalWorkers
        ? "Modo Offline • Validación con respaldo local"
        : "Sin conexión a internet";
    }
    return workersData;
  }

  if (gateConnectionStatus) {
    gateConnectionStatus.textContent = "Conectando con padrón CORPOELEC...";
  }

  try {
    const headers = adminToken ? { "Authorization": `Bearer ${adminToken}` } : {};
    const res = await fetchWithTimeout(`${FIRESTORE_PERSONAL_BASE}?pageSize=500`, { headers }, 5000);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);

    workersData = (data.documents || []).map(doc => {
      const f = doc.fields || {};
      return {
        docId: doc.name.split("/").pop(),
        nombre: f.nombre?.stringValue || "",
        cedula: String(f.cedula?.stringValue || "").replace(/\D/g, "").trim(),
        idPersonal: String(f.idPersonal?.stringValue || "").trim().toUpperCase(),
        registradoPor: f.registradoPor?.stringValue || "",
        terminosAceptados: Boolean(f.terminosAceptados?.booleanValue)
      };
    });

    workersData.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

    try {
      localStorage.setItem(WORKERS_CACHE_KEY, JSON.stringify(workersData));
    } catch (e) {}

    updateWorkersBadge();
    if (gateConnectionStatus) {
      gateConnectionStatus.textContent = `Servidor en línea • ${workersData.length} trabajadores activos`;
    }
  } catch (err) {
    if (gateConnectionStatus) {
      gateConnectionStatus.textContent = hasLocalWorkers
        ? "Modo Offline • Respaldo local disponible"
        : "No se pudo conectar con Firebase";
    }
  }
  return workersData;
}

async function refreshBiometricGateUI() {
  const savedBio = getSavedBiometricProfile();
  if (!savedBio) {
    if (biometricQuickBox) biometricQuickBox.style.display = "none";
    return;
  }

  if (bioSavedNameEl) bioSavedNameEl.textContent = censorWorkerName(savedBio.nombre);
  if (biometricQuickBox) biometricQuickBox.style.display = "flex";

  const bioPlugin = getBiometricPlugin();
  if (bioPlugin && typeof bioPlugin.checkBiometry === "function") {
    try {
      const info = await bioPlugin.checkBiometry();
      if (!info.isAvailable && !info.strongBiometryIsAvailable) {
        if (biometricQuickBox) biometricQuickBox.style.display = "none";
        return;
      }
      if (bioUnlockBtnText) {
        bioUnlockBtnText.textContent = "Entrar con Huella / Rostro";
      }
    } catch (e) {}
  }
}

function updateActiveWorkerDrawerUI() {
  if (!activeStaffUser) return;
  if (drawerWorkerNameEl) drawerWorkerNameEl.textContent = activeStaffUser.nombre;
  if (drawerWorkerMetaEl) {
    drawerWorkerMetaEl.textContent = `CI: ${activeStaffUser.cedula} • ID: ${activeStaffUser.idPersonal}`;
  }

  const savedBio = getSavedBiometricProfile();
  const isBioEnabledForCurrent = Boolean(
    savedBio &&
    savedBio.cedula === activeStaffUser.cedula &&
    savedBio.idPersonal === activeStaffUser.idPersonal
  );

  if (drawerBiometricToggle) {
    drawerBiometricToggle.checked = isBioEnabledForCurrent;
  }
  if (drawerBioStatusDesc) {
    drawerBioStatusDesc.textContent = isBioEnabledForCurrent
      ? "Activo para este dispositivo"
      : "Desactivado (pedirá Usuario y Clave)";
  }
}

function completeWorkerUnlock(worker, viaBiometrics = false) {
  activeStaffUser = worker;
  updateActiveWorkerDrawerUI();
  resetPasswordVisibility(staffAuthGate);
  if (staffLoginIdInput) staffLoginIdInput.value = "";
  if (staffAuthGate) {
    staffAuthGate.classList.add("unlocked");
  }
  resetInactivityTimer();
  cargarDesdeFirebase();
  showToast(
    viaBiometrics
      ? `Acceso biométrico • Bienvenido, ${worker.nombre.split(" ")[0]}`
      : `Bienvenido, ${worker.nombre.split(" ")[0]}`
  );
}

function unlockApplicationForWorker(worker, viaBiometrics = false) {
  if (!hasWorkerAcceptedTerms(worker)) {
    showTermsConsentModal(worker, viaBiometrics);
    return;
  }
  completeWorkerUnlock(worker, viaBiometrics);
}

async function triggerBiometricLogin(autoTriggered = false) {
  const savedBio = getSavedBiometricProfile();
  if (!savedBio) return;

  const bioPlugin = getBiometricPlugin();
  const authFn = bioPlugin?.internalAuthenticate || bioPlugin?.authenticate;

  if (!bioPlugin || typeof authFn !== "function") {
    if (!autoTriggered) {
      alert("El sensor biométrico nativo solo está disponible en la aplicación instalada en Android.");
    }
    return;
  }

  try {
    await authFn.call(bioPlugin, {
      reason: `Verifica tu identidad para entrar como ${censorWorkerName(savedBio.nombre)}`,
      cancelTitle: "Usar Usuario y Clave",
      allowDeviceCredential: true,
      iosFallbackTitle: "Usar Código"
    });

    // Verificar en segundo plano que el trabajador siga vigente si hay red
    if (navigator.onLine) {
      await fetchWorkersDirectory();
      if (workersData.length > 0) {
        const stillValid = workersData.find(
          w => w.cedula === savedBio.cedula && w.idPersonal === savedBio.idPersonal
        );
        if (!stillValid) {
          clearBiometricProfile();
          await refreshBiometricGateUI();
          alert("Tus credenciales ya no están activas en el padrón de Firebase. Inicia sesión manualmente.");
          return;
        }
        saveBiometricProfile(stillValid);
        unlockApplicationForWorker(stillValid, true);
        return;
      }
    }

    unlockApplicationForWorker(savedBio, true);
  } catch (err) {
    if (!autoTriggered) {
      showToast("Autenticación biométrica cancelada");
    }
  }
}

if (btnBiometricUnlock) {
  btnBiometricUnlock.addEventListener("click", () => {
    triggerBiometricLogin(false);
  });
}

if (staffLoginForm) {
  staffLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cedula = (staffLoginCedulaInput?.value || "").replace(/\D/g, "").trim();
    const idPersonal = (staffLoginIdInput?.value || "").trim().toUpperCase();

    if (!cedula) return alert("Ingresa tu usuario.");
    if (!idPersonal) return alert("Ingresa tu contraseña.");

    if (btnStaffLoginSubmit) {
      btnStaffLoginSubmit.disabled = true;
      btnStaffLoginSubmit.textContent = "Verificando...";
    }

    try {
      await fetchWorkersDirectory();

      if (workersData.length === 0) {
        alert("No se pudo obtener el padrón de trabajadores. Verifica tu conexión a internet o pide al Administrador registrar tu usuario.");
        return;
      }

      const matchedWorker = workersData.find(
        w => w.cedula === cedula && w.idPersonal === idPersonal
      );

      if (!matchedWorker) {
        alert("Usuario o contraseña incorrectos. Verifica tus datos con el área de Telecomunicaciones (ATIT).");
        return;
      }

      if (enableBiometricCheck && enableBiometricCheck.checked) {
        saveBiometricProfile(matchedWorker);
      } else {
        const existingBio = getSavedBiometricProfile();
        if (existingBio && existingBio.cedula === matchedWorker.cedula) {
          clearBiometricProfile();
        }
      }

      unlockApplicationForWorker(matchedWorker, false);
    } finally {
      if (btnStaffLoginSubmit) {
        btnStaffLoginSubmit.disabled = false;
        btnStaffLoginSubmit.textContent = "Iniciar Sesión";
      }
    }
  });
}

if (drawerBiometricToggle) {
  drawerBiometricToggle.addEventListener("change", (e) => {
    if (!activeStaffUser) return;
    if (e.target.checked) {
      saveBiometricProfile(activeStaffUser);
      updateActiveWorkerDrawerUI();
      showToast("Huella / Rostro habilitado para próximo inicio");
    } else {
      clearBiometricProfile();
      updateActiveWorkerDrawerUI();
      showToast("Acceso biométrico desactivado");
    }
  });
}

if (btnStaffLogout) {
  btnStaffLogout.addEventListener("click", async () => {
    stopInactivityMonitor();
    closeDrawer();
    if (adminToken) {
      adminToken = null;
      adminEmailLogged = "";
      syncAdminUIState();
    }
    activeStaffUser = null;
    if (staffLoginCedulaInput) staffLoginCedulaInput.value = "";
    if (staffLoginIdInput) staffLoginIdInput.value = "";
    resetPasswordVisibility(staffAuthGate);
    await refreshBiometricGateUI();
    if (staffAuthGate) {
      staffAuthGate.classList.remove("unlocked");
    }
    showToast("Sesión cerrada");
  });
}

async function initStaffAuthGate() {
  loadWorkersFromOfflineCache();
  await refreshBiometricGateUI();
  fetchWorkersDirectory();
  checkForAppUpdates(false);

  const savedBio = getSavedBiometricProfile();
  if (savedBio) {
    setTimeout(() => {
      triggerBiometricLogin(true);
    }, 380);
  }
}

// =========================================================
// EXTENSIONES FIJADAS / FAVORITOS (LOCALSTORAGE)
// =========================================================
function getPinnedKeys() {
  try {
    const raw = localStorage.getItem(PINNED_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function savePinnedKeys(keys) {
  try {
    localStorage.setItem(PINNED_KEY, JSON.stringify(keys));
  } catch (e) {}
}

window.togglePinExtension = function(tipo, extension) {
  const key = makeUniqueKey(tipo, extension);
  let keys = getPinnedKeys();
  if (keys.includes(key)) {
    keys = keys.filter(k => k !== key);
    showToast(`Ext. ${extension} quitada de destacadas`);
  } else {
    keys.unshift(key);
    if (keys.length > 8) keys = keys.slice(0, 8);
    showToast(`★ Ext. ${extension} fijada arriba`);
  }
  savePinnedKeys(keys);
  renderPinnedSection();
  renderList();
};

function renderPinnedSection() {
  const section = document.getElementById("pinnedSection");
  const strip = document.getElementById("pinnedStrip");
  if (!section || !strip) return;

  const keys = getPinnedKeys();
  if (keys.length === 0 || directoryData.length === 0) {
    section.style.display = "none";
    return;
  }

  const pinnedItems = keys
    .map(k => directoryData.find(d => makeUniqueKey(d.tipo, d.extension) === k))
    .filter(item => item && (adminToken || getStatus(item) !== "SIN_CONECTOR"));

  if (pinnedItems.length === 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  strip.innerHTML = pinnedItems.map(item => `
    <div class="pinned-card" onclick="copyExtension('${escapeHtml(item.extension)}')">
      <div class="pinned-ext">
        <span>${escapeHtml(item.extension)}</span>
        <span class="pinned-star">★</span>
      </div>
      <div class="pinned-dept">${escapeHtml(item.departamento)}</div>
    </div>
  `).join("");
}

// =========================================================
// ATAJOS INTELIGENTES POR GERENCIA / ÁREA
// =========================================================
function renderDeptShortcuts() {
  const bar = document.getElementById("deptShortcutBar");
  if (!bar) return;

  const visibleData = adminToken
    ? directoryData
    : directoryData.filter(d => getStatus(d) !== "SIN_CONECTOR");

  const counts = {};
  visibleData.forEach(item => {
    const status = getStatus(item);
    if (status !== "ASIGNADA") return;
    const cleanPrefix = (item.departamento || "")
      .trim()
      .toUpperCase()
      .replace(/[0-9\-_]+$/, "")
      .trim();
    if (cleanPrefix.length >= 3) {
      counts[cleanPrefix] = (counts[cleanPrefix] || 0) + 1;
    }
  });

  const topDepts = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name]) => name);

  if (topDepts.length === 0) {
    bar.style.display = "none";
    return;
  }

  bar.style.display = "flex";
  bar.innerHTML = topDepts.map(dept => {
    const activeClass = currentDeptFilter === dept ? "active" : "";
    return `<button type="button" class="dept-pill ${activeClass}" onclick="toggleDeptShortcut('${escapeHtml(dept)}')">${escapeHtml(dept)}</button>`;
  }).join("");
}

window.toggleDeptShortcut = function(dept) {
  currentDeptFilter = currentDeptFilter === dept ? "" : dept;
  renderDeptShortcuts();
  renderList(true);
};

// =========================================================
// REGISTRO DE AUDITORÍA ADMINISTRATIVA
// =========================================================
function getAuditLog() {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function logAuditAction(type, label, detail) {
  const entries = getAuditLog();
  const now = new Date();
  const timeStr = now.toLocaleDateString("es-VE", { day: "2-digit", month: "short" }) +
    " • " + now.toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" });

  entries.unshift({
    type,
    label,
    detail,
    actor: adminEmailLogged || "Administrador",
    time: timeStr
  });

  try {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch (e) {}
  updateAuditBadge();
}

function updateAuditBadge() {
  const badge = document.getElementById("auditCountBadge");
  if (badge) badge.textContent = getAuditLog().length;
}

function updateWorkersBadge() {
  const badge = document.getElementById("workersCountBadge");
  if (badge) badge.textContent = workersData.length;
}

// =========================================================
// CONTADORES Y ESTADÍSTICAS
// =========================================================
function updateCounts() {
  const visibleData = adminToken
    ? directoryData
    : directoryData.filter(d => getStatus(d) !== "SIN_CONECTOR");

  const countVoipEl = document.getElementById("count-voip");
  const countBp250El = document.getElementById("count-bp250");
  const countCantvEl = document.getElementById("count-cantv");
  const countAllEl = document.getElementById("count-all");

  if (countVoipEl) countVoipEl.textContent = visibleData.filter(d => d.tipo === "VOIP").length;
  if (countBp250El) countBp250El.textContent = visibleData.filter(d => d.tipo === "BP250").length;
  if (countCantvEl) countCantvEl.textContent = visibleData.filter(d => d.tipo === "CANTV").length;
  if (countAllEl) countAllEl.textContent = visibleData.length;
  updateAdminStats();
}

function updateAdminStats() {
  const statsSection = document.getElementById("adminStatsSection");
  if (!statsSection) return;

  if (!adminToken) {
    statsSection.style.display = "none";
    return;
  }

  statsSection.style.display = "block";
  updateAuditBadge();
  updateWorkersBadge();

  const scopeData = currentCentral === "ALL"
    ? directoryData
    : directoryData.filter(d => d.tipo === currentCentral);

  const total = scopeData.length;
  const assigned = scopeData.filter(d => getStatus(d) === "ASIGNADA").length;
  const available = scopeData.filter(d => getStatus(d) === "DISPONIBLE").length;
  const noConnector = scopeData.filter(d => getStatus(d) === "SIN_CONECTOR").length;
  const pct = total > 0 ? Math.round((assigned / total) * 100) : 0;

  document.getElementById("statOccupancyPct").textContent = `${pct}%`;
  document.getElementById("statOccupancyBar").style.width = `${pct}%`;
  document.getElementById("statAssigned").textContent = assigned;
  document.getElementById("statAvailable").textContent = available;
  document.getElementById("statNoConnector").textContent = noConnector;
}

function loadFromOfflineCache(keepBadge = false) {
  const cachedRaw = localStorage.getItem(CACHE_KEY);
  if (!cachedRaw) return false;
  try {
    const cached = JSON.parse(cachedRaw);
    if (Array.isArray(cached.items) && cached.items.length > 0) {
      directoryData = cached.items;
      if (!keepBadge) {
        cloudStatus.textContent = "Modo Offline";
        cloudStatus.className = "cloud-badge offline";
      }
      updateCounts();
      renderDeptShortcuts();
      renderPinnedSection();
      renderList(true);
      return true;
    }
  } catch (e) {}
  return false;
}

function renderOfflineEmptyState() {
  listEl.innerHTML = `
    <div class="offline-empty-box">
      <div class="offline-empty-icon">📡</div>
      <h3>Sin conexión con el servidor</h3>
      <p>Tu dispositivo está conectado a una red sin salida a internet y aún no hay datos guardados en caché local.</p>
      <button type="button" class="btn-primary retry-conn-btn" onclick="cargarDesdeFirebase(true)">Reintentar conexión</button>
    </div>
  `;
}

// 1. Obtener registros desde Firestore con carga instantánea desde caché y timeout de reconexión
async function cargarDesdeFirebase(manualTrigger = false) {
  const hasCache = directoryData.length > 0 || loadFromOfflineCache(true);

  if (!navigator.onLine) {
    if (hasCache) {
      cloudStatus.textContent = "Modo Offline";
      cloudStatus.className = "cloud-badge offline";
      if (manualTrigger) showToast("Sin red • Modo Offline activo");
    } else {
      cloudStatus.textContent = "Sin red";
      cloudStatus.className = "cloud-badge error";
      renderOfflineEmptyState();
    }
    return;
  }

  cloudStatus.textContent = "Reconectando...";
  cloudStatus.className = "cloud-badge reconnecting";
  if (btnUserRefresh) btnUserRefresh.classList.add("spinning");

  if (!hasCache) {
    listEl.innerHTML = `
      <div class="reconnecting-banner">
        <span class="reconnect-spinner"></span>
        <span>Conectando con servidor CORPOELEC...</span>
      </div>
      <div class="skeleton-card"><div class="skel-icon"></div><div class="skel-lines"><div class="skel-line w-40"></div><div class="skel-line w-75"></div><div class="skel-line w-55"></div></div></div>
      <div class="skeleton-card"><div class="skel-icon"></div><div class="skel-lines"><div class="skel-line w-40"></div><div class="skel-line w-80"></div><div class="skel-line w-50"></div></div></div>
      <div class="skeleton-card"><div class="skel-icon"></div><div class="skel-lines"><div class="skel-line w-40"></div><div class="skel-line w-70"></div><div class="skel-line w-60"></div></div></div>
    `;
  }

  try {
    const res = await fetchWithTimeout(`${FIRESTORE_BASE}?pageSize=500`, {}, 4500);
    const data = await res.json();

    if (data.error) {
      throw new Error(data.error.message);
    }

    directoryData = (data.documents || []).map(doc => {
      const f = doc.fields || {};
      return {
        id: doc.name.split("/").pop(),
        extension: f.extension?.stringValue || "",
        departamento: f.departamento?.stringValue || "SIN DEPARTAMENTO",
        usuario: f.usuario?.stringValue || "Sin asignar",
        tipo: (f.tipo?.stringValue || "VOIP").toUpperCase()
      };
    });

    directoryData.sort((a, b) => a.extension.localeCompare(b.extension, undefined, { numeric: true }));

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        updatedAt: Date.now(),
        items: directoryData
      }));
    } catch (e) {}

    cloudStatus.textContent = "En línea";
    cloudStatus.className = "cloud-badge";
    updateCounts();
    renderDeptShortcuts();
    renderPinnedSection();
    renderList(true);

    if (manualTrigger) {
      showToast("Directorio actualizado");
    }
  } catch (err) {
    if (directoryData.length > 0 || loadFromOfflineCache(false)) {
      cloudStatus.textContent = "Modo Offline";
      cloudStatus.className = "cloud-badge offline";
      showToast("Sin salida a internet • Modo Offline");
    } else {
      cloudStatus.textContent = "Sin internet";
      cloudStatus.className = "cloud-badge error";
      renderOfflineEmptyState();
      if (manualTrigger) showToast("No se pudo conectar con el servidor");
    }
  } finally {
    if (btnUserRefresh) btnUserRefresh.classList.remove("spinning");
  }
}

if (btnUserRefresh) {
  btnUserRefresh.addEventListener("click", () => {
    cargarDesdeFirebase(true);
  });
}

window.addEventListener("offline", () => {
  if (directoryData.length > 0 || loadFromOfflineCache()) {
    cloudStatus.textContent = "Modo Offline";
    cloudStatus.className = "cloud-badge offline";
    showToast("Conexión perdida • Modo Offline activo");
  } else {
    cloudStatus.textContent = "Sin red";
    cloudStatus.className = "cloud-badge error";
    renderOfflineEmptyState();
  }
});

window.addEventListener("online", () => {
  showToast("Red detectada • Reconectando...");
  fetchWorkersDirectory();
  checkForAppUpdates(false);
  if (activeStaffUser) {
    cargarDesdeFirebase();
  }
});

// =========================================================
// RENDERIZADO FLUIDO CON SWIPE GESTURES & HIGHLIGHT
// =========================================================
function renderList(resetScroll = false) {
  const pinnedKeys = getPinnedKeys();

  if (resetScroll && listEl) {
    listEl.scrollTop = 0;
  }

  const effectiveCentral = adminToken ? currentCentral : "ALL";

  const filtered = directoryData.filter(item => {
    const status = getStatus(item);
    if (!adminToken && status === "SIN_CONECTOR") return false;

    const matchCentral = effectiveCentral === "ALL" || item.tipo === effectiveCentral;
    const matchStatus = currentStatus === "ALL" || status === currentStatus;
    const matchDept = !currentDeptFilter || (item.departamento || "").toUpperCase().startsWith(currentDeptFilter);

    const q = normalizeSearchText(searchQuery).trim();
    const matchSearch =
      !q ||
      normalizeSearchText(item.extension).includes(q) ||
      normalizeSearchText(item.departamento).includes(q) ||
      normalizeSearchText(item.usuario).includes(q);
    return matchCentral && matchStatus && matchDept && matchSearch;
  });

  if (directoryData.length === 0) {
    listEl.innerHTML = `<div style="text-align:center;color:var(--text-secondary);margin-top:48px;font-size:13px;padding:0 20px;">
      <p><b>Base de datos conectada y vacía.</b></p>
      <p style="margin-top:8px;">Abre el menú lateral (☰) e inicia sesión como Administrador para agregar o importar extensiones.</p>
    </div>`;
    return;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="text-align:center;color:var(--text-secondary);margin-top:48px;font-size:13px;">No se encontraron extensiones con ese filtro.</p>`;
    return;
  }

  listEl.innerHTML = filtered.map(item => {
    const status = getStatus(item);
    let cardClass = "";
    let pillClass = "pill-asignada";
    let pillText = "Asignada";

    if (status === "DISPONIBLE") {
      cardClass = "status-disponible";
      pillClass = "pill-disponible";
      pillText = "Disponible";
    } else if (status === "SIN_CONECTOR") {
      cardClass = "status-sin-conector";
      pillClass = "pill-sin-conector";
      pillText = "Sin Conector";
    }

    const isPinned = pinnedKeys.includes(makeUniqueKey(item.tipo, item.extension));
    const centralTag = adminToken ? ` • ${item.tipo}` : "";

    return `
      <div class="swipe-wrapper">
        <div class="swipe-bg-left">📞 Llamar</div>
        ${adminToken ? `
          <div class="swipe-bg-right">
            <button type="button" class="swipe-action-pill edit" onclick="openEditModal('${item.id}')">Editar</button>
            <button type="button" class="swipe-action-pill del" onclick="openDeleteModal('${item.id}')">Borrar</button>
          </div>
        ` : ""}
        <div class="ext-card ${cardClass}" data-ext="${escapeHtml(item.extension)}" data-tipo="${escapeHtml(item.tipo)}" data-id="${item.id}">
          <div class="phone-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
          </div>
          <div class="ext-info">
            <div class="ext-top-row">
              <span class="ext-number">EXT. ${highlightMatch(item.extension || "S/N", searchQuery)}${centralTag}</span>
              <span class="status-pill ${pillClass}">${pillText}</span>
            </div>
            <div class="ext-dept">${highlightMatch(item.departamento, searchQuery)}</div>
            <div class="ext-user">${highlightMatch(item.usuario, searchQuery)}</div>
          </div>
          <div class="card-right-controls" onclick="event.stopPropagation()">
            <button type="button" class="star-btn ${isPinned ? "pinned" : ""}" onclick="togglePinExtension('${item.tipo}', '${escapeHtml(item.extension)}')" aria-label="Fijar extensión">
              ${isPinned ? "★" : "☆"}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  attachSwipeHandlers();
}

function attachSwipeHandlers() {
  document.querySelectorAll(".ext-card").forEach(card => {
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let isSwiping = false;
    let moved = false;

    card.addEventListener("touchstart", e => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      currentX = 0;
      isSwiping = true;
      moved = false;
      card.classList.add("swiping");
    }, { passive: true });

    card.addEventListener("touchmove", e => {
      if (!isSwiping) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dx) < 12) {
        isSwiping = false;
        card.classList.remove("swiping");
        card.style.transform = "";
        return;
      }

      moved = true;
      const maxLeft = adminToken ? -136 : 0;
      const maxRight = 105;
      currentX = Math.max(maxLeft, Math.min(maxRight, dx));
      card.style.transform = `translateX(${currentX}px)`;
    }, { passive: true });

    card.addEventListener("touchend", () => {
      card.classList.remove("swiping");
      if (!isSwiping) return;
      isSwiping = false;

      if (currentX > 65) {
        dialExternalExtension(card.dataset.tipo, card.dataset.ext);
        card.style.transform = "translateX(0px)";
      } else if (adminToken && currentX < -65) {
        card.style.transform = "translateX(-132px)";
      } else {
        card.style.transform = "translateX(0px)";
      }
    });

    card.addEventListener("click", () => {
      if (moved) return;
      if (card.style.transform && card.style.transform !== "translateX(0px)") {
        card.style.transform = "translateX(0px)";
        return;
      }
      copyExtension(card.dataset.ext);
    });
  });
}

searchInput.addEventListener("input", e => {
  searchQuery = e.target.value;
  clearSearchBtn.style.display = searchQuery ? "flex" : "none";
  renderList(true);
});

clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchQuery = "";
  clearSearchBtn.style.display = "none";
  renderList(true);
});

function setActiveCentralTab(central) {
  currentCentral = central;
  document.querySelectorAll(".tab").forEach(t => {
    const isMatch = t.dataset.central === central;
    t.classList.toggle("active", isMatch);
    if (isMatch && segmentIndicator) {
      const index = Number(t.dataset.index || 0);
      segmentIndicator.style.transform = `translateX(${index * 100}%)`;
    }
  });
}

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    setActiveCentralTab(tab.dataset.central);
    updateAdminStats();
    renderList(true);
  });
});

document.querySelectorAll(".chip").forEach(chip => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    chip.classList.add("active");
    currentStatus = chip.dataset.status;
    renderList(true);
  });
});

// Control de Barra Lateral (Drawer) y Modo Oscuro
const openDrawerBtn = document.getElementById("openDrawerBtn");
const closeDrawerBtn = document.getElementById("closeDrawerBtn");
const sideDrawer = document.getElementById("sideDrawer");
const drawerOverlay = document.getElementById("drawerOverlay");
const darkModeToggle = document.getElementById("darkModeToggle");

function openDrawer() {
  closeFabMenu();
  updateActiveWorkerDrawerUI();
  updateAdminStats();
  if (adminToken) {
    loadWorkersFromFirebase();
  }
  sideDrawer.classList.add("open");
  drawerOverlay.classList.add("active");
}

function closeDrawer() {
  sideDrawer.classList.remove("open");
  drawerOverlay.classList.remove("active");
}

if (openDrawerBtn) openDrawerBtn.addEventListener("click", openDrawer);
if (closeDrawerBtn) closeDrawerBtn.addEventListener("click", closeDrawer);
if (drawerOverlay) drawerOverlay.addEventListener("click", closeDrawer);

const savedTheme = localStorage.getItem("atenas_theme");
if (savedTheme === "dark") {
  document.documentElement.setAttribute("data-theme", "dark");
  if (darkModeToggle) darkModeToggle.checked = true;
}

if (darkModeToggle) {
  darkModeToggle.addEventListener("change", (e) => {
    if (e.target.checked) {
      document.documentElement.setAttribute("data-theme", "dark");
      localStorage.setItem("atenas_theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
      localStorage.setItem("atenas_theme", "light");
    }
  });
}

// =========================================================
// PREGUNTAS FRECUENTES (FAQ) Y TUTORIALES POR ROL (PERSONAL vs ADMIN)
// =========================================================
const USER_FAQ_ITEMS = [
  {
    q: "¿Cómo llamo directamente desde mi celular a una extensión del directorio?",
    a: "Desliza la tarjeta de la extensión hacia la <strong>derecha</strong> (gesto <em>📞 Llamar</em>). La app transforma automáticamente la extensión interna a su formato externo correspondiente, copia el número al portapapeles y abre la aplicación de llamadas de tu teléfono lista para marcar."
  },
  {
    q: "¿Cómo copio solo el número corto de la extensión interna?",
    a: "Toca una sola vez sobre la tarjeta (o sobre una extensión fijada en <strong>Destacadas</strong>). El número corto se copiará al instante y aparecerá un aviso de confirmación en la parte superior."
  },
  {
    q: "¿Por qué la aplicación se cierra sola después de unos minutos?",
    a: "Por políticas de seguridad institucional y protección de confidencialidad, <strong>ATENAS bloquea automáticamente la sesión tras 3 minutos</strong> de inactividad o al dejarla en segundo plano. Al volver, podrás entrar en segundos usando tu <strong>Huella / Rostro</strong>."
  },
  {
    q: "¿Puedo consultar el directorio si no tengo datos móviles o internet?",
    a: "Sí. Cada vez que abres la aplicación con conexión, el listado se guarda automáticamente en la memoria segura de tu teléfono. Si entras a una zona sin cobertura, verás el indicador <strong>Modo Offline</strong> y podrás seguir buscando y llamando sin problemas."
  },
  {
    q: "¿Cómo activo o desactivo el desbloqueo con Huella o Rostro?",
    a: "Abre el menú lateral (<strong>☰</strong>) y en la tarjeta <strong>Sesión Activa</strong> activa o desactiva el interruptor <strong>Huella / Rostro</strong>. Por tu privacidad, en la pantalla de bloqueo tu nombre aparece parcialmente censurado y tu cédula nunca queda expuesta."
  },
  {
    q: "¿Cómo agrando el tamaño de las letras para leer mejor?",
    a: "Abre el menú lateral (<strong>☰</strong>), ubica la sección <strong>Apariencia → Tamaño de Texto</strong> y elige entre <strong>A</strong> (Normal), <strong>A+</strong> (Grande) o <strong>A++</strong> (Extra Grande). El cambio se guarda automáticamente."
  },
  {
    q: "¿Cómo actualizo ATENAS cuando sale una nueva versión?",
    a: "La app te avisará automáticamente al abrirla si existe una versión nueva. También puedes ir al menú lateral (<strong>☰</strong>) y tocar <strong>Buscar actualizaciones</strong> para descargar e instalar el paquete más reciente sin salir de la aplicación."
  }
];

const ADMIN_FAQ_ITEMS = [
  {
    q: "¿Cómo debe estructurarse el archivo Excel (.xlsx) para importarlo?",
    a: "El libro de Excel debe contener las pestañas nombradas exactamente como <strong>VoIP</strong>, <strong>BP250</strong> y/o <strong>CANTV</strong>. Dentro de cada hoja deben existir exactamente tres columnas con encabezado: <strong>Extension</strong>, <strong>Departamento</strong> y <strong>Usuario</strong>. Puedes descargar una plantilla lista desde el modal de <em>Importar Excel</em>."
  },
  {
    q: "¿Qué ocurre si importo un Excel con extensiones que ya existen en Firebase?",
    a: "El sistema compara cada registro por la combinación <strong>Central + Número de Extensión</strong>. Si ya existe en la nube, actualiza su departamento y usuario automáticamente sin duplicarlo; si es nueva, la crea desde cero."
  },
  {
    q: "¿Dónde se guardan los archivos exportados en Excel o CSV?",
    a: "Al tocar <strong>Exportar Excel / CSV</strong>, la aplicación genera el archivo en el teléfono, envía una <strong>notificación nativa del sistema Android</strong> y lo guarda directamente en la carpeta <strong>Descargas</strong> (o <em>Documentos/ATENAS</em> según la versión de Android)."
  },
  {
    q: "¿Cómo registro o edito a un trabajador autorizado para entrar a la app?",
    a: "Toca el botón flotante <strong>(+)</strong> y elige <strong>Nuevo personal</strong> (o entra en <em>Menú Lateral → Personal Registrado</em>). Ingresa su nombre completo, cédula (usuario) e ID de trabajador (contraseña). También podrás ver la etiqueta <strong>✓ Términos</strong> cuando haya aceptado el acuerdo de confidencialidad."
  },
  {
    q: "¿Para qué sirve el filtro 'Sin Conector' en el modo Administrador?",
    a: "Las extensiones marcadas como <strong>Sin Conector</strong> permanecen ocultas para los empleados estándar para evitar llamadas fallidas, pero son visibles en el panel del Administrador para control técnico, mantenimiento de pares y estadísticas de ocupación."
  },
  {
    q: "¿Cómo edito o elimino rápidamente una extensión desde el listado?",
    a: "En modo Administrador, desliza cualquier tarjeta hacia la <strong>izquierda</strong> para desplegar los botones rápidos de <strong>Editar</strong> y <strong>Borrar</strong>. Cada movimiento queda asentado automáticamente en el <strong>Historial de Auditoría</strong>."
  },
  {
    q: "¿Cómo funciona el vaciado completo de la base de datos?",
    a: "En el menú lateral (<strong>☰</strong>), la opción <strong>Vaciar Base de Datos</strong> exige re-autenticación obligatoria con tu contraseña de Administrador de Firebase antes de eliminar los registros en lote."
  }
];

const USER_TUTORIAL_ITEMS = [
  {
    icon: "📞",
    title: "Llamar desde tu celular en un solo gesto",
    subtitle: "Conversión automática a número externo",
    steps: [
      "Busca el departamento, persona o número corto en la barra superior.",
      "Coloca el dedo sobre la tarjeta y <strong>deslízala hacia la derecha</strong> hasta ver el indicador verde <strong>📞 Llamar</strong>.",
      "Suelta el dedo: ATENAS convertirá la extensión al formato externo completo, la copiará y abrirá el teclado de llamadas de tu teléfono."
    ]
  },
  {
    icon: "★",
    title: "Fijar tus extensiones más frecuentes",
    subtitle: "Acceso rápido en la barra superior Destacadas",
    steps: [
      "Ubica la tarjeta de la extensión que llamas todos los días.",
      "Toca el ícono de la estrella <strong>☆</strong> en el borde derecho de la tarjeta hasta que se ilumine en dorado (<strong>★</strong>).",
      "La extensión aparecerá fijada arriba en la sección <strong>★ DESTACADAS</strong> (hasta 8 favoritos) para copiarla con un solo toque."
    ]
  },
  {
    icon: "🔍",
    title: "Filtrar por gerencia o disponibilidad",
    subtitle: "Búsqueda Spotlight sin importar tildes o mayúsculas",
    steps: [
      "Usa las píldoras superiores (<strong>Todos</strong>, <strong>Asignadas</strong>, <strong>Disponibles</strong>) para filtrar por estado.",
      "Toca cualquiera de las etiquetas azules de gerencia (ej. <strong>ATIT</strong>, <strong>DISTRIBUCION</strong>) para ver solo esa área.",
      "También puedes escribir directamente el nombre del trabajador, gerencia o extensión en el buscador."
    ]
  },
  {
    icon: "🔐",
    title: "Acceso biométrico y seguridad automática",
    subtitle: "Protección de sesión y privacidad",
    steps: [
      "Al iniciar sesión con tu usuario y contraseña, deja marcada la casilla <strong>Habilitar acceso rápido con Huella / Rostro</strong>.",
      "En tus próximos ingresos, toca <strong>Entrar con Huella / Rostro</strong> para desbloquear al instante.",
      "Si dejas la app inactiva o en segundo plano durante <strong>3 minutos</strong>, la sesión se bloqueará automáticamente por seguridad."
    ]
  }
];

const ADMIN_TUTORIAL_ITEMS = [
  {
    icon: "📊",
    title: "Carga masiva desde Excel (.xlsx)",
    subtitle: "Sincronización por hojas VoIP, BP250 y CANTV",
    steps: [
      "Prepara tu libro de Excel con las pestañas llamadas <strong>VoIP</strong>, <strong>BP250</strong> y/o <strong>CANTV</strong>.",
      "Verifica que cada pestaña tenga las columnas exactas: <strong>Extension</strong>, <strong>Departamento</strong> y <strong>Usuario</strong>.",
      "Abre el menú flotante <strong>(+) → Importar Excel / CSV</strong>, selecciona el archivo, revisa el resumen de nuevas/reemplazadas y pulsa <strong>Sincronizar con Nube</strong>."
    ]
  },
  {
    icon: "👥",
    title: "Registrar y auditar personal autorizado",
    subtitle: "Control de acceso a la aplicación",
    steps: [
      "En el menú flotante <strong>(+)</strong>, selecciona <strong>Nuevo personal</strong> e ingresa Nombre Completo, Cédula y ID de Trabajador.",
      "Para consultar, editar o dar de baja a un trabajador, abre el menú lateral (<strong>☰</strong>) y entra en <strong>Personal Registrado</strong>.",
      "Desde esa lista puedes tocar la cédula o el ID para copiarlos y verificar si el trabajador ya aceptó los términos (<strong>✓ Términos</strong>)."
    ]
  },
  {
    icon: "✏️",
    title: "Crear, editar o eliminar extensiones",
    subtitle: "Gestión individual en tiempo real",
    steps: [
      "Usa las pestañas superiores (<strong>VoIP</strong>, <strong>BP250</strong>, <strong>CANTV</strong>, <strong>Todos</strong>) para auditar cada central y sus estadísticas en el menú lateral.",
      "Toca <strong>(+) → Nueva extensión</strong> para agregar un punto nuevo, usando los botones rápidos <em>Disponible</em>, <em>Sin Conector</em> o <em>Personalizado</em>.",
      "Para modificar o borrar un registro existente, <strong>desliza su tarjeta hacia la izquierda</strong>."
    ]
  },
  {
    icon: "🛡️",
    title: "Respaldos, Auditoría y Vaciado Seguro",
    subtitle: "Trazabilidad administrativa completa",
    steps: [
      "Usa <strong>(+) → Exportar Excel / CSV</strong> para guardar un respaldo completo en la carpeta <strong>Descargas</strong> de tu teléfono con notificación del sistema.",
      "Consulta el <strong>Historial de Auditoría</strong> en el menú lateral (<strong>☰</strong>) para revisar quién creó, modificó o eliminó registros.",
      "Si necesitas reiniciar la base de datos por completo, utiliza <strong>Vaciar Base de Datos</strong> confirmando con tu contraseña de administrador."
    ]
  }
];

const faqModal = document.getElementById("faqModal");
const faqRoleBadge = document.getElementById("faqRoleBadge");
const faqSearchInput = document.getElementById("faqSearchInput");
const faqListContainer = document.getElementById("faqListContainer");

const tutorialsModal = document.getElementById("tutorialsModal");
const tutorialRoleBadge = document.getElementById("tutorialRoleBadge");
const tutorialsListContainer = document.getElementById("tutorialsListContainer");

window.toggleFaqAccordion = function(btn) {
  const currentItem = btn.parentElement;
  const wasOpen = currentItem.classList.contains("open");
  document.querySelectorAll("#faqListContainer .faq-item").forEach(el => {
    el.classList.remove("open");
  });
  if (!wasOpen) {
    currentItem.classList.add("open");
  }
};

function renderFaqModalList() {
  if (!faqListContainer) return;
  const isAdmin = Boolean(adminToken);
  const sourceList = isAdmin ? ADMIN_FAQ_ITEMS : USER_FAQ_ITEMS;

  if (faqRoleBadge) {
    faqRoleBadge.textContent = isAdmin ? "Modo Administrador" : "Modo Personal";
    faqRoleBadge.classList.toggle("admin", isAdmin);
  }

  const q = normalizeSearchText(faqSearchQuery).trim();
  const filtered = sourceList.filter(item =>
    !q ||
    normalizeSearchText(item.q).includes(q) ||
    normalizeSearchText(item.a).includes(q)
  );

  if (filtered.length === 0) {
    faqListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 10px;font-size:12.5px;">No se encontraron preguntas con esa palabra clave.</p>`;
    return;
  }

  faqListContainer.innerHTML = filtered.map((item, index) => `
    <div class="faq-item ${index === 0 ? "open" : ""}">
      <button type="button" class="faq-question-btn" onclick="toggleFaqAccordion(this)">
        <span>${escapeHtml(item.q)}</span>
        <span class="faq-chevron">›</span>
      </button>
      <div class="faq-answer-body">${item.a}</div>
    </div>
  `).join("");
}

function renderTutorialsModalList() {
  if (!tutorialsListContainer) return;
  const isAdmin = Boolean(adminToken);
  const sourceList = isAdmin ? ADMIN_TUTORIAL_ITEMS : USER_TUTORIAL_ITEMS;

  if (tutorialRoleBadge) {
    tutorialRoleBadge.textContent = isAdmin ? "Guía Administrador" : "Guía Personal";
    tutorialRoleBadge.classList.toggle("admin", isAdmin);
    tutorialRoleBadge.classList.toggle("green", !isAdmin);
  }

  tutorialsListContainer.innerHTML = sourceList.map(tut => `
    <div class="tutorial-card">
      <div class="tutorial-card-top">
        <div class="tutorial-icon-badge">${tut.icon}</div>
        <div class="tutorial-card-title-wrap">
          <span class="tutorial-card-title">${escapeHtml(tut.title)}</span>
          <span class="tutorial-card-sub">${escapeHtml(tut.subtitle)}</span>
        </div>
      </div>
      <div class="tutorial-steps-list">
        ${tut.steps.map((step, idx) => `
          <div class="tutorial-step-row">
            <span class="tutorial-step-num">${idx + 1}</span>
            <span>${step}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `).join("");
}

const btnOpenFaq = document.getElementById("btnOpenFaq");
const closeFaqModal = document.getElementById("closeFaqModal");
if (btnOpenFaq) {
  btnOpenFaq.addEventListener("click", () => {
    closeDrawer();
    faqSearchQuery = "";
    if (faqSearchInput) faqSearchInput.value = "";
    renderFaqModalList();
    if (faqModal) faqModal.style.display = "flex";
  });
}
if (faqSearchInput) {
  faqSearchInput.addEventListener("input", (e) => {
    faqSearchQuery = e.target.value;
    renderFaqModalList();
  });
}
if (closeFaqModal) {
  closeFaqModal.addEventListener("click", () => {
    if (faqModal) faqModal.style.display = "none";
  });
}

const btnOpenTutorials = document.getElementById("btnOpenTutorials");
const closeTutorialsModal = document.getElementById("closeTutorialsModal");
if (btnOpenTutorials) {
  btnOpenTutorials.addEventListener("click", () => {
    closeDrawer();
    renderTutorialsModalList();
    if (tutorialsModal) tutorialsModal.style.display = "flex";
  });
}
if (closeTutorialsModal) {
  closeTutorialsModal.addEventListener("click", () => {
    if (tutorialsModal) tutorialsModal.style.display = "none";
  });
}

// Modales Legales
const legalModal = document.getElementById("legalModal");
const legalModalTitle = document.getElementById("legalModalTitle");
const legalModalBody = document.getElementById("legalModalBody");

document.getElementById("openPrivacyBtn").addEventListener("click", () => {
  closeDrawer();
  legalModalTitle.textContent = "Política de Privacidad";
  legalModalBody.innerHTML = `
    <p><strong>1. Alcance Institucional:</strong> ATENAS es una herramienta de consulta interna desarrollada para optimizar la comunicación operativa de CORPOELEC Falcón.</p>
    <p><strong>2. Tratamiento de Datos:</strong> La información mostrada corresponde exclusivamente a extensiones telefónicas institucionales (VoIP, BP250 y CANTV), departamentos y asignaciones de cargo autorizadas por el área de Telecomunicaciones (ATIT).</p>
    <p><strong>3. Seguridad y Almacenamiento:</strong> Los registros se sincronizan mediante conexión cifrada con Cloud Firestore y respaldo local en el dispositivo para consulta sin conexión.</p>
  `;
  legalModal.style.display = "flex";
});

document.getElementById("openTermsBtn").addEventListener("click", () => {
  closeDrawer();
  legalModalTitle.textContent = "Aviso Legal y Condiciones";
  legalModalBody.innerHTML = `
    <p><strong>1. Uso Exclusivo Institucional:</strong> La información mostrada en ATENAS es estrictamente confidencial y propiedad de CORPOELEC Falcón. Queda prohibida su divulgación externa, captura para difusión no autorizada o entrega a terceros.</p>
    <p><strong>2. Modificación de Registros:</strong> La creación, edición o eliminación de extensiones está restringida exclusivamente al personal administrador debidamente autenticado.</p>
    <p><strong>3. Propiedad del Desarrollo:</strong> Proyecto desarrollado bajo estándares de ingeniería de sistemas para la gestión de telecomunicaciones internas (${APP_VERSION}).</p>
  `;
  legalModal.style.display = "flex";
});

document.getElementById("closeLegalModal").addEventListener("click", () => {
  legalModal.style.display = "none";
});

// =========================================================
// MODAL DE HISTORIAL DE AUDITORÍA (SOLO ADMIN)
// =========================================================
const auditModal = document.getElementById("auditModal");
const auditListContainer = document.getElementById("auditListContainer");

document.getElementById("btnOpenAudit").addEventListener("click", () => {
  closeDrawer();
  const logs = getAuditLog();
  if (logs.length === 0) {
    auditListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 0;font-size:12.5px;">Aún no hay movimientos registrados.</p>`;
  } else {
    auditListContainer.innerHTML = logs.map(entry => `
      <div class="audit-entry">
        <div class="audit-entry-top">
          <span class="audit-tag ${entry.type}">${escapeHtml(entry.label)}</span>
          <span class="audit-time">${escapeHtml(entry.time)}</span>
        </div>
        <div class="audit-detail">${escapeHtml(entry.detail)}</div>
        <div class="audit-actor">Por: ${escapeHtml(entry.actor)}</div>
      </div>
    `).join("");
  }
  auditModal.style.display = "flex";
});

document.getElementById("clearAuditBtn").addEventListener("click", () => {
  localStorage.removeItem(AUDIT_KEY);
  updateAuditBadge();
  auditListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 0;font-size:12.5px;">Historial limpiado.</p>`;
  showToast("Historial de auditoría limpiado");
});

document.getElementById("closeAuditModal").addEventListener("click", () => {
  auditModal.style.display = "none";
});

// =========================================================
// VACIAR TODA LA BASE DE DATOS (CON RE-AUTENTICACIÓN OBLIGATORIA)
// =========================================================
const wipeDbModal = document.getElementById("wipeDbModal");
const wipeDbSummary = document.getElementById("wipeDbSummary");
const wipeAdminEmailDisplay = document.getElementById("wipeAdminEmailDisplay");
const wipeConfirmPassword = document.getElementById("wipeConfirmPassword");
const confirmWipeDbBtn = document.getElementById("confirmWipeDb");
const cancelWipeDbBtn = document.getElementById("cancelWipeDb");

document.getElementById("btnOpenWipeDb").addEventListener("click", () => {
  if (!adminToken || !adminEmailLogged) {
    return alert("Debes tener sesión activa de Administrador.");
  }
  if (directoryData.length === 0) {
    closeDrawer();
    return showToast("La base de datos ya está vacía");
  }

  closeDrawer();
  wipeAdminEmailDisplay.textContent = adminEmailLogged;
  wipeDbSummary.innerHTML = `Estás a punto de eliminar <b>${directoryData.length} registros</b> de Firebase Firestore. Ingresa tu contraseña para confirmar.`;
  wipeConfirmPassword.value = "";
  resetPasswordVisibility(wipeDbModal);
  confirmWipeDbBtn.textContent = "Borrar Todo";
  confirmWipeDbBtn.disabled = false;
  cancelWipeDbBtn.disabled = false;
  wipeDbModal.style.display = "flex";
});

cancelWipeDbBtn.addEventListener("click", () => {
  wipeConfirmPassword.value = "";
  resetPasswordVisibility(wipeDbModal);
  wipeDbModal.style.display = "none";
});

confirmWipeDbBtn.addEventListener("click", async () => {
  const password = wipeConfirmPassword.value.trim();
  if (!password) {
    return alert("Debes escribir tu contraseña de administrador para confirmar.");
  }
  if (!navigator.onLine) {
    return alert("Necesitas conexión a internet para vaciar la base de datos en Firebase.");
  }

  confirmWipeDbBtn.disabled = true;
  cancelWipeDbBtn.disabled = true;
  confirmWipeDbBtn.textContent = "Verificando clave...";

  try {
    // 1. Re-autenticación obligatoria contra Firebase Auth
    const authRes = await fetchWithTimeout(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: adminEmailLogged,
        password,
        returnSecureToken: true
      })
    }, 6000);
    const authData = await authRes.json();

    if (!authData.idToken) {
      alert("Contraseña incorrecta. Operación cancelada.");
      return;
    }

    adminToken = authData.idToken;

    // 2. Obtener lista actualizada de documentos en Firestore
    confirmWipeDbBtn.textContent = "Consultando registros...";
    const listRes = await fetchWithTimeout(`${FIRESTORE_BASE}?pageSize=1000`, {}, 6000);
    const listData = await listRes.json();
    const docs = listData.documents || [];

    if (docs.length === 0) {
      wipeDbModal.style.display = "none";
      localStorage.removeItem(CACHE_KEY);
      directoryData = [];
      updateCounts();
      renderDeptShortcuts();
      renderPinnedSection();
      renderList(true);
      showToast("La base de datos ya estaba vacía");
      return;
    }

    // 3. Eliminar todos los documentos de Firestore
    let deletedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < docs.length; i++) {
      const docId = docs[i].name.split("/").pop();
      confirmWipeDbBtn.textContent = `Borrando ${i + 1} de ${docs.length}...`;

      try {
        const delRes = await fetchWithTimeout(`${FIRESTORE_BASE}/${docId}`, {
          method: "DELETE",
          headers: { "Authorization": `Bearer ${adminToken}` }
        }, 6000);

        if (delRes.ok) deletedCount++;
        else errorCount++;
      } catch (e) {
        errorCount++;
      }
    }

    logAuditAction(
      "delete",
      "VACIADO DE BASE DE DATOS",
      `${deletedCount} registros eliminados de Firebase`
    );

    localStorage.removeItem(CACHE_KEY);
    wipeConfirmPassword.value = "";
    resetPasswordVisibility(wipeDbModal);
    wipeDbModal.style.display = "none";
    await cargarDesdeFirebase();

    if (errorCount === 0) {
      showToast(`Base de datos vaciada (${deletedCount} eliminados)`);
    } else {
      alert(`Proceso finalizado: ${deletedCount} eliminados, ${errorCount} con error.`);
    }
  } catch (err) {
    alert("Error de conexión con Firebase al verificar o borrar registros.");
  } finally {
    confirmWipeDbBtn.textContent = "Borrar Todo";
    confirmWipeDbBtn.disabled = false;
    cancelWipeDbBtn.disabled = false;
  }
});

// =========================================================
// CONTROL DEL BOTÓN FLOTANTE DESPLEGABLE (FAB SPEED DIAL)
// =========================================================
const adminFabContainer = document.getElementById("adminFabContainer");
const fabMainBtn = document.getElementById("fabMainBtn");
const fabBackdrop = document.getElementById("fabBackdrop");

function toggleFabMenu() {
  if (!adminFabContainer) return;
  const isOpen = adminFabContainer.classList.toggle("open");
  if (fabBackdrop) fabBackdrop.classList.toggle("active", isOpen);
}

function closeFabMenu() {
  if (adminFabContainer) adminFabContainer.classList.remove("open");
  if (fabBackdrop) fabBackdrop.classList.remove("active");
}

if (fabMainBtn) fabMainBtn.addEventListener("click", toggleFabMenu);
if (fabBackdrop) fabBackdrop.addEventListener("click", closeFabMenu);

// 2. Autenticación Administrador con Firebase Auth REST API
const adminToggleBtn = document.getElementById("adminToggleBtn");
const loginModal = document.getElementById("loginModal");
const chipSinConector = document.getElementById("chipSinConector");

function syncAdminUIState() {
  closeFabMenu();
  if (adminToken) {
    if (segmentedControlEl) segmentedControlEl.style.display = "flex";
    setActiveCentralTab("VOIP");
    if (userFabContainer) userFabContainer.style.display = "none";
    if (adminFabContainer) adminFabContainer.style.display = "flex";
    if (chipSinConector) chipSinConector.style.display = "inline-flex";
    adminToggleBtn.innerHTML = "<span>🔓 Cerrar Sesión Admin</span>";
    adminToggleBtn.classList.add("logged-in");
    loadWorkersFromFirebase();
  } else {
    if (segmentedControlEl) segmentedControlEl.style.display = "none";
    currentCentral = "ALL";
    if (adminFabContainer) adminFabContainer.style.display = "none";
    if (userFabContainer) userFabContainer.style.display = "flex";
    if (chipSinConector) chipSinConector.style.display = "none";
    if (currentStatus === "SIN_CONECTOR") {
      currentStatus = "ALL";
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      const allChip = document.querySelector('.chip[data-status="ALL"]');
      if (allChip) allChip.classList.add("active");
    }
    adminToggleBtn.innerHTML = "<span>🔒 Acceso Administrador</span>";
    adminToggleBtn.classList.remove("logged-in");
  }
  updateCounts();
  renderDeptShortcuts();
  renderPinnedSection();
  renderList(true);
}

function resetPasswordVisibility(modalEl) {
  if (!modalEl) return;
  modalEl.querySelectorAll(".password-field-wrap input").forEach(inp => {
    inp.type = "password";
    const btn = inp.parentNode.querySelector(".password-toggle-btn");
    if (btn) {
      btn.classList.remove("visible");
      btn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      `;
    }
  });
}

adminToggleBtn.addEventListener("click", () => {
  closeDrawer();
  if (adminToken) {
    adminToken = null;
    adminEmailLogged = "";
    syncAdminUIState();
    showToast("Sesión de administrador cerrada");
  } else {
    resetPasswordVisibility(loginModal);
    loginModal.style.display = "flex";
  }
});

document.getElementById("cancelLogin").addEventListener("click", () => {
  resetPasswordVisibility(loginModal);
  loginModal.style.display = "none";
});

document.getElementById("confirmLogin").addEventListener("click", async () => {
  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value.trim();
  if (!email || !password) return alert("Ingresa correo y contraseña.");

  const btn = document.getElementById("confirmLogin");
  btn.textContent = "Verificando...";
  btn.disabled = true;

  try {
    const res = await fetchWithTimeout(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    }, 6000);
    const data = await res.json();

    if (data.idToken) {
      adminToken = data.idToken;
      adminEmailLogged = email;
      resetPasswordVisibility(loginModal);
      loginModal.style.display = "none";
      document.getElementById("adminPassword").value = "";
      syncAdminUIState();
      showToast("Modo Administrador activo");
    } else {
      alert("Error de acceso: " + (data.error?.message || "Credenciales inválidas"));
    }
  } catch (err) {
    alert("Sin salida a internet para autenticar en el servidor.");
  } finally {
    btn.textContent = "Continuar";
    btn.disabled = false;
  }
});

// =========================================================
// GESTIÓN DE PERSONAL / USUARIOS EN FIREBASE (COLECCIÓN: personal)
// =========================================================
const workerModal = document.getElementById("workerModal");
const workerModalTitle = document.getElementById("workerModalTitle");
const workerDocIdInput = document.getElementById("workerDocId");
const workerNombreInput = document.getElementById("workerNombre");
const workerCedulaInput = document.getElementById("workerCedula");
const workerIdPersonalInput = document.getElementById("workerIdPersonal");
const registeredWorkersSummary = document.getElementById("registeredWorkersSummary");
const saveWorkerBtn = document.getElementById("saveWorker");

const workersListModal = document.getElementById("workersListModal");
const workersListContainer = document.getElementById("workersListContainer");
const workerSearchInput = document.getElementById("workerSearchInput");

workerCedulaInput.addEventListener("input", () => {
  workerCedulaInput.value = workerCedulaInput.value.replace(/\D/g, "");
});

workerIdPersonalInput.addEventListener("input", () => {
  workerIdPersonalInput.value = workerIdPersonalInput.value.replace(/[^a-zA-Z0-9\-]/g, "");
});

async function loadWorkersFromFirebase() {
  if (!navigator.onLine) return;

  if (registeredWorkersSummary) {
    registeredWorkersSummary.textContent = "Consultando personal en la nube...";
  }

  try {
    const headers = adminToken ? { "Authorization": `Bearer ${adminToken}` } : {};
    const res = await fetchWithTimeout(`${FIRESTORE_PERSONAL_BASE}?pageSize=500`, { headers }, 5000);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);

    workersData = (data.documents || []).map(doc => {
      const f = doc.fields || {};
      return {
        docId: doc.name.split("/").pop(),
        nombre: f.nombre?.stringValue || "",
        cedula: String(f.cedula?.stringValue || "").replace(/\D/g, "").trim(),
        idPersonal: String(f.idPersonal?.stringValue || "").trim().toUpperCase(),
        registradoPor: f.registradoPor?.stringValue || "",
        terminosAceptados: Boolean(f.terminosAceptados?.booleanValue)
      };
    });

    workersData.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
    try {
      localStorage.setItem(WORKERS_CACHE_KEY, JSON.stringify(workersData));
    } catch (e) {}
    updateWorkersBadge();

    if (registeredWorkersSummary) {
      registeredWorkersSummary.textContent = `👥 Ver ${workersData.length} ${workersData.length === 1 ? "trabajador registrado" : "trabajadores registrados"}`;
    }
  } catch (err) {
    if (registeredWorkersSummary) {
      registeredWorkersSummary.textContent = "👥 Ver personal registrado en Firebase";
    }
  }
}

function renderWorkersList() {
  if (!workersListContainer) return;

  const q = normalizeSearchText(workerSearchQuery).trim();
  const filtered = workersData.filter(w =>
    !q ||
    normalizeSearchText(w.nombre).includes(q) ||
    normalizeSearchText(w.cedula).includes(q) ||
    normalizeSearchText(w.idPersonal).includes(q)
  );

  if (workersData.length === 0) {
    workersListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 10px;font-size:12.5px;">Aún no hay personal o usuarios registrados en Firebase.</p>`;
    return;
  }

  if (filtered.length === 0) {
    workersListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 10px;font-size:12.5px;">No se encontraron coincidencias con esa búsqueda.</p>`;
    return;
  }

  workersListContainer.innerHTML = filtered.map(w => `
    <div class="worker-card">
      <div class="worker-card-info">
        <div class="worker-card-name">${highlightMatch(w.nombre, workerSearchQuery)}</div>
        <div class="worker-card-meta">
          <span class="worker-meta-tag" onclick="copyTextValue('${escapeHtml(w.cedula)}', 'Usuario')">CI: ${highlightMatch(w.cedula, workerSearchQuery)}</span>
          <span class="worker-meta-tag" onclick="copyTextValue('${escapeHtml(w.idPersonal)}', 'ID')">ID: ${highlightMatch(w.idPersonal, workerSearchQuery)}</span>
          <span class="worker-meta-tag">${w.terminosAceptados ? "✓ Términos" : "Pendiente"}</span>
        </div>
      </div>
      <div class="worker-card-actions">
        <button type="button" class="worker-icon-btn edit" onclick="openEditWorkerModal('${w.docId}')" aria-label="Editar personal">✎</button>
        <button type="button" class="worker-icon-btn del" onclick="deleteWorkerRecord('${w.docId}')" aria-label="Eliminar personal">✕</button>
      </div>
    </div>
  `).join("");
}

async function openWorkersListModal() {
  closeDrawer();
  closeFabMenu();
  workerSearchQuery = "";
  if (workerSearchInput) workerSearchInput.value = "";
  workersListContainer.innerHTML = `<p style="text-align:center;color:var(--text-secondary);padding:24px 0;font-size:12.5px;">Cargando personal desde Firebase...</p>`;
  workersListModal.style.display = "flex";
  await loadWorkersFromFirebase();
  renderWorkersList();
}

document.getElementById("btnOpenWorkersList").addEventListener("click", openWorkersListModal);

registeredWorkersSummary.addEventListener("click", () => {
  workerModal.style.display = "none";
  openWorkersListModal();
});

document.getElementById("closeWorkersListModal").addEventListener("click", () => {
  workersListModal.style.display = "none";
});

if (workerSearchInput) {
  workerSearchInput.addEventListener("input", (e) => {
    workerSearchQuery = e.target.value;
    renderWorkersList();
  });
}

document.getElementById("btnNewWorkerFromList").addEventListener("click", () => {
  workersListModal.style.display = "none";
  openCreateWorkerModal();
});

function openCreateWorkerModal() {
  workerModalTitle.textContent = "Registrar Nuevo Personal";
  workerDocIdInput.value = "";
  workerNombreInput.value = "";
  workerCedulaInput.value = "";
  workerIdPersonalInput.value = "";
  saveWorkerBtn.textContent = "Guardar Personal";
  saveWorkerBtn.disabled = false;
  workerModal.style.display = "flex";
  loadWorkersFromFirebase();
}

window.openEditWorkerModal = function(docId) {
  const worker = workersData.find(w => w.docId === docId);
  if (!worker) return;
  workersListModal.style.display = "none";
  workerModalTitle.textContent = "Editar Personal";
  workerDocIdInput.value = worker.docId;
  workerNombreInput.value = worker.nombre;
  workerCedulaInput.value = worker.cedula;
  workerIdPersonalInput.value = worker.idPersonal;
  saveWorkerBtn.textContent = "Actualizar Personal";
  saveWorkerBtn.disabled = false;
  workerModal.style.display = "flex";
};

window.deleteWorkerRecord = async function(docId) {
  if (!adminToken) return alert("Debes iniciar sesión como Administrador.");
  const worker = workersData.find(w => w.docId === docId);
  if (!worker) return;

  if (!confirm(`¿Eliminar a ${worker.nombre} de Firebase?`)) {
    return;
  }

  try {
    const res = await fetchWithTimeout(`${FIRESTORE_PERSONAL_BASE}/${docId}`, {
      method: "DELETE",
      headers: { "Authorization": `Bearer ${adminToken}` }
    }, 6000);

    if (res.ok) {
      logAuditAction(
        "delete",
        "PERSONAL ELIMINADO",
        `${worker.nombre} • CI: ${worker.cedula} • ID: ${worker.idPersonal}`
      );
      showToast("Personal eliminado de Firebase");
      await loadWorkersFromFirebase();
      renderWorkersList();
    } else {
      alert("No se pudo eliminar el registro de personal.");
    }
  } catch (err) {
    alert("Error de conexión con Firestore al eliminar.");
  }
};

document.getElementById("btnAddWorker").addEventListener("click", () => {
  closeFabMenu();
  openCreateWorkerModal();
});

document.getElementById("cancelWorker").addEventListener("click", () => {
  workerModal.style.display = "none";
});

saveWorkerBtn.addEventListener("click", async () => {
  if (!adminToken) return alert("Debes iniciar sesión como Administrador.");
  if (!navigator.onLine) return alert("Necesitas conexión a internet para guardar en Firebase.");

  const editingDocId = workerDocIdInput.value.trim();
  const nombre = workerNombreInput.value.trim();
  const cedula = workerCedulaInput.value.replace(/\D/g, "").trim();
  const idPersonal = workerIdPersonalInput.value.trim().toUpperCase();

  if (!nombre) return alert("Ingresa el nombre completo de la persona.");
  if (!cedula) return alert("Ingresa el usuario (solo números).");
  if (!idPersonal) return alert("Ingresa la contraseña o ID del trabajador.");

  let targetDocId = editingDocId;
  let existingAccepted = false;
  if (!targetDocId) {
    const duplicate = workersData.find(
      w => w.cedula === cedula || w.idPersonal.toUpperCase() === idPersonal
    );
    if (duplicate) {
      targetDocId = duplicate.docId;
      existingAccepted = Boolean(duplicate.terminosAceptados);
    }
  } else {
    const currentRecord = workersData.find(w => w.docId === targetDocId);
    existingAccepted = Boolean(currentRecord?.terminosAceptados);
  }

  saveWorkerBtn.textContent = "Guardando...";
  saveWorkerBtn.disabled = true;

  const url = targetDocId
    ? `${FIRESTORE_PERSONAL_BASE}/${targetDocId}`
    : FIRESTORE_PERSONAL_BASE;

  const payload = {
    fields: {
      nombre: { stringValue: nombre },
      cedula: { stringValue: cedula },
      idPersonal: { stringValue: idPersonal },
      registradoPor: { stringValue: adminEmailLogged || "Administrador" },
      fechaRegistro: { stringValue: new Date().toISOString() },
      terminosAceptados: { booleanValue: existingAccepted }
    }
  };

  try {
    const res = await fetchWithTimeout(url, {
      method: targetDocId ? "PATCH" : "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${adminToken}`
      },
      body: JSON.stringify(payload)
    }, 6000);

    if (!res.ok) {
      const errData = await res.json();
      if (res.status === 403) {
        alert("Permisos insuficientes en Firestore. Publica las reglas de la colección 'personal' en Firebase Console.");
      } else {
        alert("Error al guardar personal en Firebase: " + (errData.error?.message || res.statusText));
      }
    } else {
      logAuditAction(
        targetDocId ? "update" : "create",
        targetDocId ? "PERSONAL ACTUALIZADO" : "NUEVO PERSONAL",
        `${nombre} • CI: ${cedula} • ID: ${idPersonal}`
      );
      workerModal.style.display = "none";
      await loadWorkersFromFirebase();
      showToast(targetDocId ? `Datos de ${nombre} actualizados` : `Personal ${nombre} registrado en Firebase`);
    }
  } catch (err) {
    alert("Error de conexión con Firestore. Verifica tu salida a internet.");
  } finally {
    saveWorkerBtn.textContent = "Guardar Personal";
    saveWorkerBtn.disabled = false;
  }
});

// 3. Crear, Editar y Eliminar Extensiones en Firestore (Con selector de 3 opciones de Departamento)
const editModal = document.getElementById("editModal");
const customDeptWrap = document.getElementById("customDeptWrap");
const editDepartamentoInput = document.getElementById("editDepartamento");

function setDeptMode(mode, customValue = "") {
  currentDeptMode = mode;
  document.querySelectorAll(".dept-mode-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });

  if (mode === "CUSTOM") {
    customDeptWrap.style.display = "flex";
    editDepartamentoInput.value = customValue;
  } else {
    customDeptWrap.style.display = "none";
    editDepartamentoInput.value = "";
  }
}

document.querySelectorAll(".dept-mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    setDeptMode(btn.dataset.mode, editDepartamentoInput.value);
    if (btn.dataset.mode === "CUSTOM") {
      editDepartamentoInput.focus();
    }
  });
});

document.getElementById("btnAddNew").addEventListener("click", () => {
  closeFabMenu();
  document.getElementById("editModalTitle").textContent = "Nueva Extensión";
  document.getElementById("editId").value = "";
  document.getElementById("editTipo").value = currentCentral === "ALL" ? "VOIP" : currentCentral;
  document.getElementById("editExtension").value = "";
  document.getElementById("editUsuario").value = "";
  setDeptMode("DISPONIBLE");
  editModal.style.display = "flex";
});

window.openEditModal = function(id) {
  closeFabMenu();
  const item = directoryData.find(d => d.id === id);
  if (!item) return;
  document.getElementById("editModalTitle").textContent = "Editar Extensión";
  document.getElementById("editId").value = item.id;
  document.getElementById("editTipo").value = item.tipo;
  document.getElementById("editExtension").value = item.extension;
  document.getElementById("editUsuario").value = item.usuario;

  const upperDept = (item.departamento || "").trim().toUpperCase();
  if (upperDept === "DISPONIBLE") {
    setDeptMode("DISPONIBLE");
  } else if (upperDept === "SIN CONECTOR" || upperDept === "SIN CONECTAR") {
    setDeptMode("SIN_CONECTOR");
  } else {
    setDeptMode("CUSTOM", item.departamento || "");
  }

  editModal.style.display = "flex";
};

document.getElementById("cancelEdit").addEventListener("click", () => {
  editModal.style.display = "none";
});

document.getElementById("saveEdit").addEventListener("click", async () => {
  let id = document.getElementById("editId").value;
  const tipo = document.getElementById("editTipo").value;
  const extension = document.getElementById("editExtension").value.trim();

  let departamento = "";
  if (currentDeptMode === "DISPONIBLE") {
    departamento = "DISPONIBLE";
  } else if (currentDeptMode === "SIN_CONECTOR") {
    departamento = "SIN CONECTOR";
  } else {
    departamento = editDepartamentoInput.value.trim();
  }

  const usuario = document.getElementById("editUsuario").value.trim() || "Sin personal asignado";

  if (!extension) return alert("Ingresa el número de extensión.");
  if (!departamento) return alert("Escribe el nombre del departamento personalizado.");

  if (!id) {
    const duplicate = directoryData.find(
      d => makeUniqueKey(d.tipo, d.extension) === makeUniqueKey(tipo, extension)
    );
    if (duplicate) {
      id = duplicate.id;
    }
  }

  const btn = document.getElementById("saveEdit");
  btn.textContent = "Guardando...";
  btn.disabled = true;

  const url = id ? `${FIRESTORE_BASE}/${id}` : FIRESTORE_BASE;
  const payload = {
    fields: {
      extension: { stringValue: extension },
      departamento: { stringValue: departamento },
      usuario: { stringValue: usuario },
      tipo: { stringValue: tipo }
    }
  };

  try {
    const res = await fetchWithTimeout(url, {
      method: id ? "PATCH" : "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${adminToken}`
      },
      body: JSON.stringify(payload)
    }, 6000);

    if (!res.ok) {
      const errData = await res.json();
      alert("Error al guardar: " + (errData.error?.message || res.statusText));
    } else {
      logAuditAction(
        id ? "update" : "create",
        id ? "ACTUALIZACIÓN" : "NUEVO REGISTRO",
        `Ext. ${extension} (${tipo}) → ${departamento}`
      );
      editModal.style.display = "none";
      showToast(id ? "Extensión actualizada" : "Extensión guardada");
      await cargarDesdeFirebase();
    }
  } catch (err) {
    alert("Error de conexión con Firestore. Verifica tu salida a internet.");
  } finally {
    btn.textContent = "Guardar";
    btn.disabled = false;
  }
});

// Modal Estilizado para Confirmar Eliminación
const deleteModal = document.getElementById("deleteModal");
const deleteTargetPreview = document.getElementById("deleteTargetPreview");
const confirmDeleteBtn = document.getElementById("confirmDelete");

window.openDeleteModal = function(id) {
  closeFabMenu();
  const item = directoryData.find(d => d.id === id);
  if (!item) return;
  pendingDeleteId = id;
  deleteTargetPreview.innerHTML = `
    <span class="delete-target-ext">EXT. ${escapeHtml(item.extension || "S/N")} • ${item.tipo}</span>
    <span class="delete-target-dept">${escapeHtml(item.departamento)}</span>
    <span class="delete-target-user">${escapeHtml(item.usuario)}</span>
  `;
  confirmDeleteBtn.textContent = "Eliminar";
  confirmDeleteBtn.disabled = false;
  deleteModal.style.display = "flex";
};

document.getElementById("cancelDelete").addEventListener("click", () => {
  pendingDeleteId = null;
  deleteModal.style.display = "none";
});

confirmDeleteBtn.addEventListener("click", async () => {
  if (!pendingDeleteId) return;
  const targetItem = directoryData.find(d => d.id === pendingDeleteId);
  confirmDeleteBtn.textContent = "Eliminando...";
  confirmDeleteBtn.disabled = true;

  try {
    const res = await fetchWithTimeout(`${FIRESTORE_BASE}/${pendingDeleteId}`, {
      method: "DELETE",
      headers: { "Authorization": `Bearer ${adminToken}` }
    }, 6000);
    if (res.ok) {
      if (targetItem) {
        logAuditAction(
          "delete",
          "ELIMINACIÓN",
          `Ext. ${targetItem.extension} (${targetItem.tipo}) — ${targetItem.departamento}`
        );
      }
      deleteModal.style.display = "none";
      pendingDeleteId = null;
      showToast("Extensión eliminada");
      await cargarDesdeFirebase();
    } else {
      alert("No se pudo eliminar el registro.");
    }
  } catch (err) {
    alert("Error de red al eliminar. Verifica tu salida a internet.");
  } finally {
    confirmDeleteBtn.textContent = "Eliminar";
    confirmDeleteBtn.disabled = false;
  }
});

document.getElementById("btnRefreshCloud").addEventListener("click", async () => {
  closeFabMenu();
  await cargarDesdeFirebase(true);
});

// =========================================================
// 4. EXPORTAR BASE DE DATOS (NATIVO ANDROID DESCARGAS + NOTIFICACIÓN)
// =========================================================
const exportModal = document.getElementById("exportModal");

document.getElementById("btnOpenExport").addEventListener("click", () => {
  closeFabMenu();
  exportModal.style.display = "flex";
});

document.getElementById("cancelExport").addEventListener("click", () => {
  exportModal.style.display = "none";
});

async function sendNativeSystemNotification(title, body, id = 101) {
  const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
  if (!LocalNotifications) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") {
      await LocalNotifications.requestPermissions();
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          schedule: { at: new Date(Date.now() + 150) },
          smallIcon: "ic_launcher"
        }
      ]
    });
  } catch (e) {}
}

async function saveFileToAndroidDownloads(fileName, base64Data, mimeType) {
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const Filesystem = window.Capacitor?.Plugins?.Filesystem;

  if (isNative && Filesystem) {
    const notifId = Math.floor(Date.now() % 100000);
    await sendNativeSystemNotification(
      "ATENAS • Descargando respaldo",
      `Guardando ${fileName} en Descargas...`,
      notifId
    );

    let savedLocationText = "en la carpeta Descargas";
    try {
      await Filesystem.writeFile({
        path: `Download/${fileName}`,
        data: base64Data,
        directory: "EXTERNAL_STORAGE",
        recursive: true
      });
    } catch (err) {
      await Filesystem.writeFile({
        path: `ATENAS/${fileName}`,
        data: base64Data,
        directory: "DOCUMENTS",
        recursive: true
      });
      savedLocationText = "en Documentos/ATENAS";
    }

    await sendNativeSystemNotification(
      "ATENAS • Descarga completada",
      `${fileName} guardado ${savedLocationText}.`,
      notifId + 1
    );
    return true;
  }

  // Fallback para navegador web en PC
  const byteCharacters = atob(base64Data);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return false;
}

function buildWorkbookObject() {
  const voipRows = directoryData
    .filter(d => d.tipo === "VOIP")
    .map(d => ({
      Extension: d.extension,
      Departamento: d.departamento,
      Usuario: d.usuario
    }));

  const bp250Rows = directoryData
    .filter(d => d.tipo === "BP250")
    .map(d => ({
      Extension: d.extension,
      Departamento: d.departamento,
      Usuario: d.usuario
    }));

  const cantvRows = directoryData
    .filter(d => d.tipo === "CANTV")
    .map(d => ({
      Extension: d.extension,
      Departamento: d.departamento,
      Usuario: d.usuario
    }));

  const wsVoip = XLSX.utils.json_to_sheet(
    voipRows.length ? voipRows : [{ Extension: "", Departamento: "", Usuario: "" }]
  );
  wsVoip["!cols"] = [{ wch: 14 }, { wch: 32 }, { wch: 32 }];

  const wsBp = XLSX.utils.json_to_sheet(
    bp250Rows.length ? bp250Rows : [{ Extension: "", Departamento: "", Usuario: "" }]
  );
  wsBp["!cols"] = [{ wch: 14 }, { wch: 32 }, { wch: 32 }];

  const wsCantv = XLSX.utils.json_to_sheet(
    cantvRows.length ? cantvRows : [{ Extension: "", Departamento: "", Usuario: "" }]
  );
  wsCantv["!cols"] = [{ wch: 14 }, { wch: 32 }, { wch: 32 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, wsVoip, "VoIP");
  XLSX.utils.book_append_sheet(workbook, wsBp, "BP250");
  XLSX.utils.book_append_sheet(workbook, wsCantv, "CANTV");
  return workbook;
}

document.getElementById("btnDoExportXLSX").addEventListener("click", async () => {
  if (typeof XLSX === "undefined") {
    return alert("No se pudo cargar el generador de Excel. Verifica tu conexión a internet.");
  }

  try {
    const workbook = buildWorkbookObject();
    const base64Xlsx = XLSX.write(workbook, { bookType: "xlsx", type: "base64" });
    const fileName = `atenas_corpoelec_falcon_${new Date().toISOString().slice(0, 10)}.xlsx`;

    exportModal.style.display = "none";
    await saveFileToAndroidDownloads(
      fileName,
      base64Xlsx,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  } catch (err) {
    alert("Error al exportar Excel: " + (err.message || err));
  }
});

document.getElementById("btnDoExportCSV").addEventListener("click", async () => {
  try {
    const rows = [["Central", "Extension", "Departamento", "Usuario"]];
    directoryData.forEach(d => {
      rows.push([
        d.tipo,
        d.extension,
        `"${(d.departamento || "").replace(/"/g, '""')}"`,
        `"${(d.usuario || "").replace(/"/g, '""')}"`
      ]);
    });

    const csvString = "\uFEFF" + rows.map(e => e.join(",")).join("\n");
    const base64Csv = btoa(unescape(encodeURIComponent(csvString)));
    const fileName = `atenas_corpoelec_falcon_${new Date().toISOString().slice(0, 10)}.csv`;

    exportModal.style.display = "none";
    await saveFileToAndroidDownloads(fileName, base64Csv, "text/csv;charset=utf-8;");
  } catch (err) {
    alert("Error al exportar CSV: " + (err.message || err));
  }
});

// =========================================================
// 5. IMPORTAR EXCEL POR HOJAS (VoIP, BP250 y CANTV) CON 3 COLUMNAS
// =========================================================
const importModal = document.getElementById("importModal");
const fileImportInput = document.getElementById("fileImportInput");
const fileDropLabel = document.getElementById("fileDropLabel");
const importPreviewBox = document.getElementById("importPreviewBox");
const confirmImportBtn = document.getElementById("confirmImport");

function resetImportModal() {
  pendingImportRows = [];
  fileImportInput.value = "";
  fileDropLabel.textContent = "Toca aquí para elegir archivo Excel";
  importPreviewBox.style.display = "none";
  importPreviewBox.innerHTML = "";
  confirmImportBtn.disabled = true;
  confirmImportBtn.textContent = "Sincronizar con Nube";
}

document.getElementById("btnOpenImport").addEventListener("click", () => {
  closeFabMenu();
  resetImportModal();
  importModal.style.display = "flex";
});

document.getElementById("cancelImport").addEventListener("click", () => {
  importModal.style.display = "none";
});

document.getElementById("btnDownloadTemplate").addEventListener("click", async () => {
  if (typeof XLSX === "undefined") {
    return alert("No se pudo cargar el generador de Excel. Verifica tu conexión.");
  }

  const sampleVoip = [
    { Extension: "48401", Departamento: "ATIT01", Usuario: "TELEFONIA" },
    { Extension: "48402", Departamento: "DISPONIBLE", Usuario: "Sin personal asignado" }
  ];

  const sampleBp250 = [
    { Extension: "4105", Departamento: "DISTRIBUCION", Usuario: "SALA DE CONTROL" },
    { Extension: "4206", Departamento: "SIN CONECTOR", Usuario: "Por revisar" }
  ];

  const sampleCantv = [
    { Extension: "2511465", Departamento: "CAR OPERADOR", Usuario: "OPERADOR DE GUARDIA" }
  ];

  const wsVoip = XLSX.utils.json_to_sheet(sampleVoip);
  wsVoip["!cols"] = [{ wch: 14 }, { wch: 24 }, { wch: 26 }];

  const wsBp250 = XLSX.utils.json_to_sheet(sampleBp250);
  wsBp250["!cols"] = [{ wch: 14 }, { wch: 24 }, { wch: 26 }];

  const wsCantv = XLSX.utils.json_to_sheet(sampleCantv);
  wsCantv["!cols"] = [{ wch: 14 }, { wch: 24 }, { wch: 26 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsVoip, "VoIP");
  XLSX.utils.book_append_sheet(wb, wsBp250, "BP250");
  XLSX.utils.book_append_sheet(wb, wsCantv, "CANTV");

  const base64Template = XLSX.write(wb, { bookType: "xlsx", type: "base64" });
  await saveFileToAndroidDownloads(
    "plantilla_atenas.xlsx",
    base64Template,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
});

function normalizeColumnKey(key) {
  return String(key || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

function resolveSheetCentral(sheetName) {
  const clean = normalizeColumnKey(sheetName).replace(/[\s\-_]/g, "");
  if (clean === "VOIP") return "VOIP";
  if (clean === "BP250") return "BP250";
  if (clean === "CANTV") return "CANTV";
  return null;
}

fileImportInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (typeof XLSX === "undefined") {
    alert("La librería de lectura Excel aún no ha cargado. Verifica tu internet.");
    return;
  }

  fileDropLabel.textContent = file.name;
  const reader = new FileReader();

  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const uniqueMap = new Map();

      workbook.SheetNames.forEach(sheetName => {
        const tipo = resolveSheetCentral(sheetName);
        if (!tipo) return;

        const sheet = workbook.Sheets[sheetName];
        const rawJson = XLSX.utils.sheet_to_json(sheet, { defval: "" });

        rawJson.forEach(row => {
          const normalized = {};
          Object.keys(row).forEach(k => {
            normalized[normalizeColumnKey(k)] = String(row[k] ?? "").trim();
          });

          const ext = normalized["EXTENSION"] || "";
          const dept = normalized["DEPARTAMENTO"] || "";
          const user = normalized["USUARIO"] || "Sin personal asignado";

          if (ext && dept) {
            const uKey = makeUniqueKey(tipo, ext);
            uniqueMap.set(uKey, {
              tipo,
              extension: ext,
              departamento: dept,
              usuario: user || "Sin personal asignado"
            });
          }
        });
      });

      const parsed = Array.from(uniqueMap.values());
      pendingImportRows = parsed;

      if (parsed.length === 0) {
        importPreviewBox.style.display = "block";
        importPreviewBox.innerHTML = `<span style="color:var(--accent-red);font-weight:700;">No se detectaron registros válidos.</span><br>Asegúrate de que el Excel tenga las pestañas <b>VoIP</b>, <b>BP250</b> y/o <b>CANTV</b> con las columnas: <b>Extension</b>, <b>Departamento</b> y <b>Usuario</b>.`;
        confirmImportBtn.disabled = true;
      } else {
        const existingKeys = new Set(directoryData.map(d => makeUniqueKey(d.tipo, d.extension)));
        const replaceCount = parsed.filter(r => existingKeys.has(makeUniqueKey(r.tipo, r.extension))).length;
        const newCount = parsed.length - replaceCount;
        const voipCount = parsed.filter(r => r.tipo === "VOIP").length;
        const bp250Count = parsed.filter(r => r.tipo === "BP250").length;
        const cantvCount = parsed.filter(r => r.tipo === "CANTV").length;

        importPreviewBox.style.display = "block";
        importPreviewBox.innerHTML = `
          <strong>✓ ${parsed.length} extensiones únicas detectadas</strong><br>
          • VoIP: <b>${voipCount}</b> • BP250: <b>${bp250Count}</b> • CANTV: <b>${cantvCount}</b><br>
          • A reemplazar (ya existen): <b>${replaceCount}</b><br>
          • Nuevas a crear: <b>${newCount}</b>
        `;
        confirmImportBtn.disabled = false;
      }
    } catch (err) {
      alert("No se pudo leer el archivo seleccionado: " + err.message);
      resetImportModal();
    }
  };

  reader.readAsArrayBuffer(file);
});

confirmImportBtn.addEventListener("click", async () => {
  if (!adminToken) return alert("Debes iniciar sesión como Administrador.");
  if (pendingImportRows.length === 0) return;

  confirmImportBtn.disabled = true;
  let replacedCount = 0;
  let createdCount = 0;
  let errorCount = 0;

  const currentIndex = new Map();
  directoryData.forEach(d => {
    currentIndex.set(makeUniqueKey(d.tipo, d.extension), d);
  });

  for (let i = 0; i < pendingImportRows.length; i++) {
    const row = pendingImportRows[i];
    confirmImportBtn.textContent = `Procesando ${i + 1} de ${pendingImportRows.length}...`;

    const existing = currentIndex.get(makeUniqueKey(row.tipo, row.extension));
    const url = existing ? `${FIRESTORE_BASE}/${existing.id}` : FIRESTORE_BASE;

    const payload = {
      fields: {
        extension: { stringValue: row.extension },
        departamento: { stringValue: row.departamento },
        usuario: { stringValue: row.usuario },
        tipo: { stringValue: row.tipo }
      }
    };

    try {
      const res = await fetchWithTimeout(url, {
        method: existing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${adminToken}`
        },
        body: JSON.stringify(payload)
      }, 6000);

      if (res.ok) {
        if (existing) replacedCount++;
        else createdCount++;
      } else {
        errorCount++;
      }
    } catch (e) {
      errorCount++;
    }
  }

  logAuditAction(
    "import",
    "IMPORTACIÓN MASIVA",
    `${replacedCount} reemplazadas • ${createdCount} nuevas`
  );

  importModal.style.display = "none";
  resetImportModal();
  await cargarDesdeFirebase();

  if (errorCount === 0) {
    showToast(`${replacedCount} reemplazadas • ${createdCount} nuevas`);
  } else {
    alert(`Sincronización finalizada: ${replacedCount} reemplazadas, ${createdCount} nuevas, ${errorCount} con error.`);
  }
});

// =========================================================
// EASTER EGG: 7 TOQUES EN COMPILACIÓN
// =========================================================
const buildTriggerRow = document.getElementById("buildTriggerRow");
const easterSongModal = document.getElementById("easterSongModal");
const easterAudio = document.getElementById("easterAudio");
const closeEasterModal = document.getElementById("closeEasterModal");

let buildTapCount = 0;
let buildTapTimer = null;

if (buildTriggerRow && easterSongModal) {
  buildTriggerRow.addEventListener("click", () => {
    buildTapCount++;
    clearTimeout(buildTapTimer);

    if (buildTapCount >= 7) {
      buildTapCount = 0;
      closeDrawer();
      easterSongModal.style.display = "flex";
      if (easterAudio) {
        easterAudio.currentTime = 0;
        easterAudio.play().catch(() => {});
      }
    } else {
      if (buildTapCount >= 4) {
        const remaining = 7 - buildTapCount;
        showToast(`Estás a ${remaining} ${remaining === 1 ? "toque" : "toques"}...`);
      }
      buildTapTimer = setTimeout(() => {
        buildTapCount = 0;
      }, 2000);
    }
  });
}

if (closeEasterModal) {
  closeEasterModal.addEventListener("click", () => {
    easterSongModal.style.display = "none";
    if (easterAudio) {
      easterAudio.pause();
      easterAudio.currentTime = 0;
    }
  });
}

initStaffAuthGate();