(function () {
  "use strict";

  const STORAGE_KEY = "odomo_data_v1";
  const IDB_NAME = "odomo_pwa_db";
  const IDB_VERSION = 1;
  const IDB_STORE = "app_state";
  const IDB_RECORD_KEY = "main";
  const SAVE_DEBOUNCE_MS = 300;
  const TOAST_DURATION_MS = 2600;
  const DELETE_ARM_TIMEOUT_MS = 5000;

  const MONTHS_NOMINATIVE = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь"
  ];

  const MONTHS_SHORT_GEN = [
    "янв",
    "фев",
    "мар",
    "апр",
    "май",
    "июн",
    "июл",
    "авг",
    "сен",
    "окт",
    "ноя",
    "дек"
  ];

  const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const STATUS_CLASSES = [
    "status-neutral",
    "status-good",
    "status-warn",
    "status-danger"
  ];

  // ---------------------------------------------------------------------------
  // Utility & Formatting Helpers
  // ---------------------------------------------------------------------------

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function roundTo(num, decimals) {
    if (!Number.isFinite(num)) return 0;
    const factor = Math.pow(10, decimals);
    const rounded = Math.round((num + Number.EPSILON) * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function parseNumberInput(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim().replace(/\s+/g, "").replace(",", ".");
    if (str === "") return null;
    const num = Number(str);
    return Number.isFinite(num) ? num : null;
  }

  function toFiniteNonNeg(val, fallback) {
    const num = typeof val === "number" ? val : parseNumberInput(val);
    if (num === null || !Number.isFinite(num) || num < 0) {
      return fallback;
    }
    return num;
  }

  function toFiniteNumber(val, fallback) {
    const num = typeof val === "number" ? val : parseNumberInput(val);
    if (num === null || !Number.isFinite(num)) {
      return fallback;
    }
    return num;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function getTodayDateStr() {
    const now = new Date();
    return (
      now.getFullYear() +
      "-" +
      pad2(now.getMonth() + 1) +
      "-" +
      pad2(now.getDate())
    );
  }

  function getCurrentMonthKey() {
    return getTodayDateStr().slice(0, 7);
  }

  function isValidDateStr(str) {
    if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return false;
    }
    const parts = str.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return (
      d.getFullYear() === parts[0] &&
      d.getMonth() === parts[1] - 1 &&
      d.getDate() === parts[2]
    );
  }

  function isValidMonthKey(str) {
    if (typeof str !== "string" || !/^\d{4}-\d{2}$/.test(str)) {
      return false;
    }
    const month = Number(str.slice(5, 7));
    return month >= 1 && month <= 12;
  }

  function shiftMonthKey(monthKey, delta) {
    const year = Number(monthKey.slice(0, 4));
    const month = Number(monthKey.slice(5, 7)) - 1;
    const d = new Date(year, month + delta, 1);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
  }

  function getDaysInMonth(monthKey) {
    const year = Number(monthKey.slice(0, 4));
    const month = Number(monthKey.slice(5, 7));
    return new Date(year, month, 0).getDate();
  }

  function formatMonthTitle(monthKey) {
    if (!isValidMonthKey(monthKey)) return monthKey;
    const year = Number(monthKey.slice(0, 4));
    const monthIdx = Number(monthKey.slice(5, 7)) - 1;
    return MONTHS_NOMINATIVE[monthIdx] + " " + year;
  }

  function formatShiftDate(dateStr) {
    if (!isValidDateStr(dateStr)) return dateStr || "";
    const parts = dateStr.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = parts[2];
    const monthShort = MONTHS_SHORT_GEN[parts[1] - 1];
    const weekday = WEEKDAYS_SHORT[d.getDay()];
    return day + " " + monthShort + ", " + weekday;
  }

  function formatDayShort(dateStr) {
    if (!isValidDateStr(dateStr)) return dateStr || "";
    const parts = dateStr.split("-").map(Number);
    return parts[2] + " " + MONTHS_SHORT_GEN[parts[1] - 1];
  }

  function formatNum(value, decimals) {
    const safe = Number.isFinite(value) ? roundTo(value, decimals) : 0;
    const fixed = safe.toFixed(decimals);
    const parts = fixed.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return parts.length > 1 ? parts[0] + "." + parts[1] : parts[0];
  }

  function formatOdoValue(value) {
    const safe = Number.isFinite(value) ? roundTo(value, 1) : 0;
    return formatNum(safe, Number.isInteger(safe) ? 0 : 1);
  }

  function formatKm(value) {
    return formatNum(value, 1) + " км";
  }

  function formatSignedKm(value) {
    const safe = Number.isFinite(value) ? roundTo(value, 1) : 0;
    const prefix = safe > 0 ? "+" : "";
    return prefix + formatNum(safe, 1) + " км";
  }

  function formatLiters(value) {
    return formatNum(value, 2) + " л";
  }

  function formatMoney(value, currency) {
    return formatNum(value, 2) + " " + currency;
  }

  function formatMoneySmart(value, currency) {
    const safe = Number.isFinite(value) ? roundTo(value, 2) : 0;
    const decimals = Math.abs(safe - Math.round(safe)) < 0.005 ? 0 : 2;
    return formatNum(safe, decimals) + " " + currency;
  }

  function formatAxisNumber(value) {
    if (!Number.isFinite(value) || value <= 0) return "0";
    if (value >= 10000) return roundTo(value / 1000, 1) + "k";
    if (value >= 100) return String(Math.round(value));
    return String(roundTo(value, 1));
  }

  function pluralizeShifts(count) {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return "смен";
    if (last === 1) return "смена";
    if (last >= 2 && last <= 4) return "смены";
    return "смен";
  }

  function generateShiftId() {
    return (
      "sh_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function setStatusClass(el, statusClass) {
    if (!el) return;
    for (let i = 0; i < STATUS_CLASSES.length; i++) {
      el.classList.remove(STATUS_CLASSES[i]);
    }
    if (statusClass) {
      el.classList.add(statusClass);
    }
  }

  function getDiscrepancyStatus(discrepancy) {
    if (discrepancy === null || !Number.isFinite(discrepancy)) {
      return "status-neutral";
    }
    if (Math.abs(discrepancy) <= 2) {
      return "status-good";
    }
    if (discrepancy > 15) {
      return "status-danger";
    }
    return "status-warn";
  }

  // ---------------------------------------------------------------------------
  // Data Schema & Normalization
  // ---------------------------------------------------------------------------

  function createDefaultData() {
    return {
      version: 1,
      settings: {
        currency: "₴",
        defaultFuelConsumption: 8.5,
        defaultFuelPrice: 55
      },
      draft: {
        date: "",
        odometerStart: "",
        odometerEnd: "",
        appOdometer: "",
        fuelConsumption: "",
        fuelPrice: "",
        note: ""
      },
      shifts: [],
      salaries: {}
    };
  }

  function normalizeShift(raw, index) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

    const nowIso = new Date().toISOString();
    const id =
      typeof raw.id === "string" && raw.id.trim() !== ""
        ? raw.id.trim()
        : "sh_" + Date.now().toString(36) + "_" + index;

    const date = isValidDateStr(raw.date) ? raw.date : getTodayDateStr();
    const odometerStart = roundTo(toFiniteNonNeg(raw.odometerStart, 0), 2);
    const odometerEnd = roundTo(
      Math.max(odometerStart, toFiniteNonNeg(raw.odometerEnd, odometerStart)),
      2
    );
    const appOdometer = roundTo(toFiniteNonNeg(raw.appOdometer, 0), 2);
    const fuelConsumption = roundTo(toFiniteNonNeg(raw.fuelConsumption, 0), 3);
    const fuelPrice = roundTo(toFiniteNonNeg(raw.fuelPrice, 0), 2);

    const calcDist = roundTo(odometerEnd - odometerStart, 2);
    const actualDistance = roundTo(
      toFiniteNonNeg(raw.actualDistance, calcDist),
      2
    );
    const calcDisc = roundTo(actualDistance - appOdometer, 2);
    const discrepancy = roundTo(toFiniteNumber(raw.discrepancy, calcDisc), 2);
    const calcFuelUsed = roundTo((actualDistance * fuelConsumption) / 100, 3);
    const fuelUsed = roundTo(toFiniteNonNeg(raw.fuelUsed, calcFuelUsed), 3);
    const calcFuelCost = roundTo(fuelUsed * fuelPrice, 2);
    const fuelCost = roundTo(toFiniteNonNeg(raw.fuelCost, calcFuelCost), 2);

    const note =
      typeof raw.note === "string" ? raw.note.slice(0, 140) : "";
    const createdAt =
      typeof raw.createdAt === "string" && raw.createdAt.trim() !== ""
        ? raw.createdAt
        : nowIso;
    const updatedAt =
      typeof raw.updatedAt === "string" && raw.updatedAt.trim() !== ""
        ? raw.updatedAt
        : createdAt;

    return {
      id: id,
      date: date,
      odometerStart: odometerStart,
      odometerEnd: odometerEnd,
      appOdometer: appOdometer,
      actualDistance: actualDistance,
      discrepancy: discrepancy,
      fuelConsumption: fuelConsumption,
      fuelPrice: fuelPrice,
      fuelUsed: fuelUsed,
      fuelCost: fuelCost,
      note: note,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  function normalizeSalaryEntry(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const d7 =
      src.day7 && typeof src.day7 === "object" && !Array.isArray(src.day7)
        ? src.day7
        : {};
    const d22 =
      src.day22 && typeof src.day22 === "object" && !Array.isArray(src.day22)
        ? src.day22
        : {};

    return {
      day7: {
        salary: roundTo(toFiniteNonNeg(d7.salary, 0), 2),
        fuelComp: roundTo(toFiniteNonNeg(d7.fuelComp, 0), 2)
      },
      day22: {
        salary: roundTo(toFiniteNonNeg(d22.salary, 0), 2),
        fuelComp: roundTo(toFiniteNonNeg(d22.fuelComp, 0), 2)
      }
    };
  }

  function normalizeData(raw) {
    const defaults = createDefaultData();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return defaults;
    }

    const rawSettings =
      raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
        ? raw.settings
        : {};

    const currency =
      typeof rawSettings.currency === "string" &&
      rawSettings.currency.trim() !== "" &&
      rawSettings.currency.trim().length <= 6
        ? rawSettings.currency.trim()
        : defaults.settings.currency;

    const settings = {
      currency: currency,
      defaultFuelConsumption: roundTo(
        toFiniteNonNeg(
          rawSettings.defaultFuelConsumption,
          defaults.settings.defaultFuelConsumption
        ),
        3
      ),
      defaultFuelPrice: roundTo(
        toFiniteNonNeg(
          rawSettings.defaultFuelPrice,
          defaults.settings.defaultFuelPrice
        ),
        2
      )
    };

    const rawDraft =
      raw.draft && typeof raw.draft === "object" && !Array.isArray(raw.draft)
        ? raw.draft
        : {};

    const draft = {
      date:
        typeof rawDraft.date === "string" && isValidDateStr(rawDraft.date)
          ? rawDraft.date
          : "",
      odometerStart:
        rawDraft.odometerStart != null ? String(rawDraft.odometerStart) : "",
      odometerEnd:
        rawDraft.odometerEnd != null ? String(rawDraft.odometerEnd) : "",
      appOdometer:
        rawDraft.appOdometer != null ? String(rawDraft.appOdometer) : "",
      fuelConsumption:
        rawDraft.fuelConsumption != null
          ? String(rawDraft.fuelConsumption)
          : "",
      fuelPrice: rawDraft.fuelPrice != null ? String(rawDraft.fuelPrice) : "",
      note:
        typeof rawDraft.note === "string" ? rawDraft.note.slice(0, 140) : ""
    };

    const shifts = [];
    if (Array.isArray(raw.shifts)) {
      for (let i = 0; i < raw.shifts.length; i++) {
        const normalized = normalizeShift(raw.shifts[i], i);
        if (normalized) shifts.push(normalized);
      }
    }

    const salaries = {};
    if (raw.salaries && typeof raw.salaries === "object" && !Array.isArray(raw.salaries)) {
      const keys = Object.keys(raw.salaries);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isValidMonthKey(key)) {
          salaries[key] = normalizeSalaryEntry(raw.salaries[key]);
        }
      }
    }

    return {
      version:
        typeof raw.version === "number" && Number.isFinite(raw.version) && raw.version >= 1
          ? Math.floor(raw.version)
          : 1,
      settings: settings,
      draft: draft,
      shifts: shifts,
      salaries: salaries
    };
  }

  // ---------------------------------------------------------------------------
  // Offline Persistence (IndexedDB + localStorage Fallback)
  // ---------------------------------------------------------------------------

  let uiBound = false;
  let saveDebounceTimer = null;

  const OdomoStorage = (function () {
    let dbPromise = null;
    let writeChain = Promise.resolve();

    function readFromLocalStorage() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return normalizeData(JSON.parse(raw));
      } catch (err) {
        return null;
      }
    }

    function writeToLocalStorage(data) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (err) {
        // Ignore storage quota / private mode errors
      }
    }

    function openDb() {
      if (dbPromise) return dbPromise;

      if (typeof indexedDB === "undefined") {
        return Promise.reject(new Error("IndexedDB unavailable"));
      }

      dbPromise = new Promise(function (resolve, reject) {
        let req;
        try {
          req = indexedDB.open(IDB_NAME, IDB_VERSION);
        } catch (err) {
          dbPromise = null;
          reject(err);
          return;
        }

        req.onupgradeneeded = function (event) {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };

        req.onsuccess = function (event) {
          const db = event.target.result;
          db.onversionchange = function () {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };

        req.onerror = function () {
          dbPromise = null;
          reject(req.error || new Error("IndexedDB open failed"));
        };

        req.onblocked = function () {
          dbPromise = null;
          reject(new Error("IndexedDB blocked"));
        };
      });

      return dbPromise;
    }

    function readFromIdb() {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(IDB_STORE, "readonly");
          const store = tx.objectStore(IDB_STORE);
          const req = store.get(IDB_RECORD_KEY);

          req.onsuccess = function () {
            resolve(req.result === undefined ? null : req.result);
          };
          req.onerror = function () {
            reject(req.error || new Error("IndexedDB read failed"));
          };
        });
      });
    }

    function writeToIdb(snapshot) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(IDB_STORE, "readwrite");
          const store = tx.objectStore(IDB_STORE);
          store.put(snapshot, IDB_RECORD_KEY);

          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            reject(tx.error || new Error("IndexedDB write failed"));
          };
          tx.onabort = function () {
            reject(tx.error || new Error("IndexedDB write aborted"));
          };
        });
      });
    }

    function load() {
      return readFromIdb()
        .then(function (record) {
          if (record !== null) {
            return normalizeData(record);
          }
          const lsData = readFromLocalStorage();
          if (lsData !== null) {
            writeToIdb(lsData).catch(function () {});
            return lsData;
          }
          return createDefaultData();
        })
        .catch(function () {
          return readFromLocalStorage() || createDefaultData();
        });
    }

    function save(data) {
      const snapshot = JSON.parse(JSON.stringify(data));
      writeToLocalStorage(snapshot);

      writeChain = writeChain
        .then(function () {
          return writeToIdb(snapshot);
        })
        .catch(function () {
          // Fallback already written to localStorage
        });

      return writeChain;
    }

    return {
      load: load,
      save: save
    };
  })();

  function saveDataNow() {
    if (saveDebounceTimer !== null) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }
    return OdomoStorage.save(state.data);
  }

  function saveDataDebounced(onSaved) {
    if (saveDebounceTimer !== null) {
      clearTimeout(saveDebounceTimer);
    }
    saveDebounceTimer = setTimeout(function () {
      saveDebounceTimer = null;
      saveDataNow().then(function () {
        if (typeof onSaved === "function") {
          onSaved();
        }
      });
    }, SAVE_DEBOUNCE_MS);
  }

  function copyTextToClipboard(text) {
    const str = String(text == null ? "" : text);
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      return navigator.clipboard.writeText(str).then(
        function () {
          return true;
        },
        function () {
          return copyViaTextareaFallback(str);
        }
      );
    }

    return Promise.resolve(copyViaTextareaFallback(str));
  }

  function copyViaTextareaFallback(str) {
    try {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, str.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (err) {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Application State & DOM References
  // ---------------------------------------------------------------------------

  const state = {
    data: createDefaultData(),
    activeTab: "shift",
    activeMonthKey: getCurrentMonthKey(),
    chartMetric: "distance",
    selectedChartDay: null,
    salaryMonthKey: getCurrentMonthKey(),
    deleteArmed: false,
    deleteArmTimer: null,
    toastTimer: null,
    pendingSettingsCurrency: "₴"
  };

  let dom = {};

  function cacheDom() {
    dom = {
      btnOpenSettings: document.getElementById("btn-open-settings"),
      tabButtons: Array.prototype.slice.call(
        document.querySelectorAll(".tab-btn[data-tab]")
      ),
      screens: {
        shift: document.getElementById("screen-shift"),
        month: document.getElementById("screen-month"),
        salary: document.getElementById("screen-salary")
      },

      // Screen 1: Shift
      calcDistance: document.getElementById("calc-distance"),
      calcDiscrepancy: document.getElementById("calc-discrepancy"),
      calcDiscrepancyNote: document.getElementById("calc-discrepancy-note"),
      calcFuelUsed: document.getElementById("calc-fuel-used"),
      calcFuelCost: document.getElementById("calc-fuel-cost"),
      calcCostPerKm: document.getElementById("calc-cost-per-km"),
      shiftError: document.getElementById("shift-error"),
      shiftForm: document.getElementById("shift-form"),
      inputShiftDate: document.getElementById("input-shift-date"),
      btnFillLastOdo: document.getElementById("btn-fill-last-odo"),
      inputOdoStart: document.getElementById("input-odo-start"),
      inputOdoEnd: document.getElementById("input-odo-end"),
      inputOdoApp: document.getElementById("input-odo-app"),
      inputFuelConsumption: document.getElementById("input-fuel-consumption"),
      inputFuelPrice: document.getElementById("input-fuel-price"),
      labelFuelPriceCurrency: document.getElementById(
        "label-fuel-price-currency"
      ),
      inputShiftNote: document.getElementById("input-shift-note"),
      btnSaveShift: document.getElementById("btn-save-shift"),
      btnResetShift: document.getElementById("btn-reset-shift"),

      // Screen 2: Month
      monthTitle: document.getElementById("month-title"),
      btnOpenArchive: document.getElementById("btn-open-archive"),
      archiveCount: document.getElementById("archive-count"),
      monthArchiveBanner: document.getElementById("month-archive-banner"),
      btnBackCurrentMonth: document.getElementById("btn-back-current-month"),
      monthKpiShifts: document.getElementById("month-kpi-shifts"),
      monthKpiDistance: document.getElementById("month-kpi-distance"),
      monthKpiAppDistance: document.getElementById("month-kpi-app-distance"),
      monthKpiDiscrepancy: document.getElementById("month-kpi-discrepancy"),
      monthKpiFuelCost: document.getElementById("month-kpi-fuel-cost"),
      monthKpiFuelLiters: document.getElementById("month-kpi-fuel-liters"),
      chartToggleBtns: Array.prototype.slice.call(
        document.querySelectorAll(".chart-toggle-btn[data-metric]")
      ),
      chartDayInfo: document.getElementById("chart-day-info"),
      monthChartContainer: document.getElementById("month-chart-container"),
      monthShiftsCount: document.getElementById("month-shifts-count"),
      monthShiftsList: document.getElementById("month-shifts-list"),

      // Screen 3: Salary
      btnSalaryPrevMonth: document.getElementById("btn-salary-prev-month"),
      salaryMonthLabel: document.getElementById("salary-month-label"),
      btnSalaryNextMonth: document.getElementById("btn-salary-next-month"),
      salaryNetIncome: document.getElementById("salary-net-income"),
      salaryTotalReceived: document.getElementById("salary-total-received"),
      salaryTotalSalary: document.getElementById("salary-total-salary"),
      salaryTotalFuelComp: document.getElementById("salary-total-fuel-comp"),
      salaryPerShift: document.getElementById("salary-per-shift"),
      salaryPerKm: document.getElementById("salary-per-km"),
      salaryFuelCoveragePct: document.getElementById(
        "salary-fuel-coverage-pct"
      ),
      salaryFuelProgressBar: document.getElementById(
        "salary-fuel-progress-bar"
      ),
      salaryFuelSpent: document.getElementById("salary-fuel-spent"),
      salaryFuelCompDisplay: document.getElementById(
        "salary-fuel-comp-display"
      ),
      salaryFuelBalance: document.getElementById("salary-fuel-balance"),
      sal7Subtotal: document.getElementById("sal7-subtotal"),
      inputSal7Salary: document.getElementById("input-sal7-salary"),
      inputSal7Fuel: document.getElementById("input-sal7-fuel"),
      sal22Subtotal: document.getElementById("sal22-subtotal"),
      inputSal22Salary: document.getElementById("input-sal22-salary"),
      inputSal22Fuel: document.getElementById("input-sal22-fuel"),
      salarySaveStatus: document.getElementById("salary-save-status"),
      btnSaveSalary: document.getElementById("btn-save-salary"),

      // Modal: Edit Shift
      modalEditShift: document.getElementById("modal-edit-shift"),
      btnCloseEditShift: document.getElementById("btn-close-edit-shift"),
      editShiftForm: document.getElementById("edit-shift-form"),
      editShiftId: document.getElementById("edit-shift-id"),
      editShiftDate: document.getElementById("edit-shift-date"),
      editOdoStart: document.getElementById("edit-odo-start"),
      editOdoEnd: document.getElementById("edit-odo-end"),
      editOdoApp: document.getElementById("edit-odo-app"),
      editFuelConsumption: document.getElementById("edit-fuel-consumption"),
      editFuelPrice: document.getElementById("edit-fuel-price"),
      editShiftNote: document.getElementById("edit-shift-note"),
      editCalcDistance: document.getElementById("edit-calc-distance"),
      editCalcDiscrepancy: document.getElementById("edit-calc-discrepancy"),
      editCalcFuelUsed: document.getElementById("edit-calc-fuel-used"),
      editCalcFuelCost: document.getElementById("edit-calc-fuel-cost"),
      editShiftError: document.getElementById("edit-shift-error"),
      btnSaveEditShift: document.getElementById("btn-save-edit-shift"),
      btnDeleteShift: document.getElementById("btn-delete-shift"),

      // Modal: Archive
      modalArchive: document.getElementById("modal-archive"),
      btnCloseArchive: document.getElementById("btn-close-archive"),
      archiveMonthsList: document.getElementById("archive-months-list"),

      // Modal: Settings
      modalSettings: document.getElementById("modal-settings"),
      btnCloseSettings: document.getElementById("btn-close-settings"),
      settingsCurrencyGroup: document.getElementById("settings-currency-group"),
      currencyPills: Array.prototype.slice.call(
        document.querySelectorAll(".currency-pill[data-currency]")
      ),
      settingsDefaultConsumption: document.getElementById(
        "settings-default-consumption"
      ),
      settingsDefaultPrice: document.getElementById("settings-default-price"),
      btnSaveSettings: document.getElementById("btn-save-settings"),
      btnExportFile: document.getElementById("btn-export-file"),
      btnImportFile: document.getElementById("btn-import-file"),
      importFileInput: document.getElementById("import-file-input"),
      btnExportJson: document.getElementById("btn-export-json"),
      importJsonInput: document.getElementById("import-json-input"),
      btnImportJson: document.getElementById("btn-import-json"),

      // Toast
      toast: document.getElementById("toast")
    };
  }

  // ---------------------------------------------------------------------------
  // Toast & Modals
  // ---------------------------------------------------------------------------

  function showToast(message) {
    if (!dom.toast) return;
    if (state.toastTimer !== null) {
      clearTimeout(state.toastTimer);
    }
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    state.toastTimer = setTimeout(function () {
      state.toastTimer = null;
      dom.toast.classList.remove("is-visible");
    }, TOAST_DURATION_MS);
  }

  function openModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.add("is-open");
    modalEl.setAttribute("aria-hidden", "false");
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove("is-open");
    modalEl.setAttribute("aria-hidden", "true");
    if (modalEl === dom.modalEditShift) {
      resetDeleteArm();
    }
  }

  function closeAllModals() {
    closeModal(dom.modalEditShift);
    closeModal(dom.modalArchive);
    closeModal(dom.modalSettings);
  }

  // ---------------------------------------------------------------------------
  // Domain Queries & Calculations
  // ---------------------------------------------------------------------------

  function sortShiftsDesc(shifts) {
    return shifts.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return a.date < b.date ? 1 : -1;
      }
      const ca = a.createdAt || "";
      const cb = b.createdAt || "";
      if (ca !== cb) {
        return ca < cb ? 1 : -1;
      }
      return a.id < b.id ? 1 : -1;
    });
  }

  function getMostRecentShift() {
    if (!state.data.shifts.length) return null;
    return sortShiftsDesc(state.data.shifts)[0];
  }

  function getShiftsForMonth(monthKey) {
    const filtered = state.data.shifts.filter(function (s) {
      return typeof s.date === "string" && s.date.slice(0, 7) === monthKey;
    });
    return sortShiftsDesc(filtered);
  }

  function getArchiveMonthKeys() {
    const currentKey = getCurrentMonthKey();
    const set = {};
    for (let i = 0; i < state.data.shifts.length; i++) {
      const s = state.data.shifts[i];
      if (typeof s.date === "string" && s.date.length >= 7) {
        const mk = s.date.slice(0, 7);
        if (isValidMonthKey(mk) && mk !== currentKey) {
          set[mk] = true;
        }
      }
    }
    return Object.keys(set).sort(function (a, b) {
      return a < b ? 1 : -1;
    });
  }

  function computeShiftMetrics(odoStart, odoEnd, appOdo, consumption, price) {
    const result = {
      validRange: true,
      rangeError: "",
      hasDistance: false,
      actualDistance: 0,
      hasDiscrepancy: false,
      discrepancy: null,
      discrepancyPct: null,
      fuelUsed: 0,
      fuelCost: 0,
      costPerKm: 0
    };

    if (odoStart !== null && odoEnd !== null) {
      if (odoEnd < odoStart) {
        result.validRange = false;
        result.rangeError = "Одометр в конце меньше, чем в начале";
        return result;
      }
      result.hasDistance = true;
      result.actualDistance = roundTo(odoEnd - odoStart, 2);

      if (appOdo !== null && appOdo >= 0) {
        result.hasDiscrepancy = true;
        result.discrepancy = roundTo(result.actualDistance - appOdo, 2);
        if (appOdo > 0) {
          result.discrepancyPct = roundTo(
            (result.discrepancy / appOdo) * 100,
            1
          );
        }
      }

      const safeCons = consumption !== null && consumption >= 0 ? consumption : 0;
      const safePrice = price !== null && price >= 0 ? price : 0;

      result.fuelUsed = roundTo((result.actualDistance * safeCons) / 100, 3);
      result.fuelCost = roundTo(result.fuelUsed * safePrice, 2);
      result.costPerKm =
        result.actualDistance > 0
          ? roundTo(result.fuelCost / result.actualDistance, 2)
          : 0;
    }

    return result;
  }

  function validateShiftInputs(raw) {
    if (!isValidDateStr(raw.date)) {
      return { ok: false, error: "Укажите корректную дату смены" };
    }
    if (raw.odoStart === null || raw.odoStart < 0) {
      return {
        ok: false,
        error: "Укажите одометр в начале смены (число от 0)"
      };
    }
    if (raw.odoEnd === null || raw.odoEnd < 0) {
      return {
        ok: false,
        error: "Укажите одометр в конце смены (число от 0)"
      };
    }
    if (raw.odoEnd < raw.odoStart) {
      return { ok: false, error: "Одометр в конце меньше, чем в начале" };
    }
    if (raw.appOdo === null || raw.appOdo < 0) {
      return {
        ok: false,
        error: "Укажите пробег по приложению (0 или больше)"
      };
    }
    if (raw.consumption === null || raw.consumption < 0) {
      return { ok: false, error: "Укажите корректный расход топлива (л/100 км)" };
    }
    if (raw.price === null || raw.price < 0) {
      return { ok: false, error: "Укажите корректную цену за литр" };
    }
    return { ok: true, error: "" };
  }

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------

  function switchTab(tabName) {
    if (!dom.screens[tabName]) return;
    state.activeTab = tabName;

    for (let i = 0; i < dom.tabButtons.length; i++) {
      const btn = dom.tabButtons[i];
      const active = btn.getAttribute("data-tab") === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }

    const keys = Object.keys(dom.screens);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (dom.screens[key]) {
        dom.screens[key].classList.toggle("is-active", key === tabName);
      }
    }

    if (tabName === "shift") {
      updateQuickFillButton();
      updateShiftLiveCalc();
    } else if (tabName === "month") {
      renderMonthScreen();
    } else if (tabName === "salary") {
      renderSalaryScreen();
    }
  }

  // ---------------------------------------------------------------------------
  // Screen 1: Shift
  // ---------------------------------------------------------------------------

  function showFormError(el, msg) {
    if (!el) return;
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  }

  function applyDraftToShiftForm() {
    const draft = state.data.draft;
    const settings = state.data.settings;

    if (dom.inputShiftDate) {
      dom.inputShiftDate.value = isValidDateStr(draft.date)
        ? draft.date
        : getTodayDateStr();
    }
    if (dom.inputOdoStart) dom.inputOdoStart.value = draft.odometerStart || "";
    if (dom.inputOdoEnd) dom.inputOdoEnd.value = draft.odometerEnd || "";
    if (dom.inputOdoApp) dom.inputOdoApp.value = draft.appOdometer || "";
    if (dom.inputFuelConsumption) {
      dom.inputFuelConsumption.value =
        draft.fuelConsumption !== ""
          ? draft.fuelConsumption
          : String(settings.defaultFuelConsumption);
    }
    if (dom.inputFuelPrice) {
      dom.inputFuelPrice.value =
        draft.fuelPrice !== ""
          ? draft.fuelPrice
          : String(settings.defaultFuelPrice);
    }
    if (dom.inputShiftNote) dom.inputShiftNote.value = draft.note || "";
    if (dom.labelFuelPriceCurrency) {
      dom.labelFuelPriceCurrency.textContent = settings.currency;
    }

    showFormError(dom.shiftError, "");
    updateQuickFillButton();
    updateShiftLiveCalc();
  }

  function syncDraftFromShiftForm() {
    state.data.draft = {
      date: dom.inputShiftDate ? dom.inputShiftDate.value : "",
      odometerStart: dom.inputOdoStart ? dom.inputOdoStart.value : "",
      odometerEnd: dom.inputOdoEnd ? dom.inputOdoEnd.value : "",
      appOdometer: dom.inputOdoApp ? dom.inputOdoApp.value : "",
      fuelConsumption: dom.inputFuelConsumption
        ? dom.inputFuelConsumption.value
        : "",
      fuelPrice: dom.inputFuelPrice ? dom.inputFuelPrice.value : "",
      note: dom.inputShiftNote ? dom.inputShiftNote.value.slice(0, 140) : ""
    };
  }

  function updateQuickFillButton() {
    if (!dom.btnFillLastOdo) return;
    const last = getMostRecentShift();
    if (last && Number.isFinite(last.odometerEnd)) {
      dom.btnFillLastOdo.textContent =
        "Прошлый конец: " + formatOdoValue(last.odometerEnd) + " км";
      dom.btnFillLastOdo.hidden = false;
    } else {
      dom.btnFillLastOdo.textContent = "";
      dom.btnFillLastOdo.hidden = true;
    }
  }

  function updateShiftLiveCalc() {
    const currency = state.data.settings.currency;
    if (dom.labelFuelPriceCurrency) {
      dom.labelFuelPriceCurrency.textContent = currency;
    }

    const odoStart = parseNumberInput(
      dom.inputOdoStart ? dom.inputOdoStart.value : ""
    );
    const odoEnd = parseNumberInput(
      dom.inputOdoEnd ? dom.inputOdoEnd.value : ""
    );
    const appOdo = parseNumberInput(
      dom.inputOdoApp ? dom.inputOdoApp.value : ""
    );
    const consumption = parseNumberInput(
      dom.inputFuelConsumption ? dom.inputFuelConsumption.value : ""
    );
    const price = parseNumberInput(
      dom.inputFuelPrice ? dom.inputFuelPrice.value : ""
    );

    const metrics = computeShiftMetrics(
      odoStart,
      odoEnd,
      appOdo,
      consumption,
      price
    );

    if (!metrics.validRange) {
      showFormError(dom.shiftError, metrics.rangeError);
    } else {
      showFormError(dom.shiftError, "");
    }

    if (dom.calcDistance) {
      dom.calcDistance.textContent = formatKm(metrics.actualDistance);
    }

    if (dom.calcDiscrepancy) {
      if (metrics.hasDiscrepancy) {
        const pctSuffix =
          metrics.discrepancyPct !== null
            ? " (" +
              (metrics.discrepancyPct > 0 ? "+" : "") +
              formatNum(metrics.discrepancyPct, 1) +
              "%)"
            : "";
        dom.calcDiscrepancy.textContent =
          formatSignedKm(metrics.discrepancy) + pctSuffix;
      } else {
        dom.calcDiscrepancy.textContent = "0.0 км";
      }
    }

    if (dom.calcDiscrepancyNote) {
      if (!metrics.hasDiscrepancy) {
        setStatusClass(dom.calcDiscrepancyNote, "status-neutral");
        dom.calcDiscrepancyNote.textContent = "Введите пробег по приложению";
      } else {
        const disc = metrics.discrepancy;
        const statusClass = getDiscrepancyStatus(disc);
        setStatusClass(dom.calcDiscrepancyNote, statusClass);

        if (Math.abs(disc) <= 2) {
          dom.calcDiscrepancyNote.textContent = "Совпадает с приложением";
        } else if (disc > 15) {
          dom.calcDiscrepancyNote.textContent =
            "Большое расхождение (" + formatSignedKm(disc) + ")";
        } else if (disc > 2) {
          dom.calcDiscrepancyNote.textContent =
            "Факт больше на " + formatKm(disc);
        } else {
          dom.calcDiscrepancyNote.textContent =
            "Факт меньше на " + formatKm(Math.abs(disc));
        }
      }
    }

    if (dom.calcFuelUsed) {
      dom.calcFuelUsed.textContent = formatLiters(metrics.fuelUsed);
    }
    if (dom.calcFuelCost) {
      dom.calcFuelCost.textContent = formatMoney(metrics.fuelCost, currency);
    }
    if (dom.calcCostPerKm) {
      dom.calcCostPerKm.textContent =
        formatMoney(metrics.costPerKm, currency) + "/км";
    }
  }

  function handleShiftInput() {
    syncDraftFromShiftForm();
    updateShiftLiveCalc();
    saveDataDebounced();
  }

  function handleFillLastOdo() {
    const last = getMostRecentShift();
    if (!last || !dom.inputOdoStart) return;
    dom.inputOdoStart.value = String(last.odometerEnd);
    syncDraftFromShiftForm();
    updateShiftLiveCalc();
    saveDataDebounced();
    if (dom.inputOdoEnd) {
      dom.inputOdoEnd.focus();
    }
  }

  function handleShiftSubmit(e) {
    e.preventDefault();

    const raw = {
      date: dom.inputShiftDate ? dom.inputShiftDate.value.trim() : "",
      odoStart: parseNumberInput(
        dom.inputOdoStart ? dom.inputOdoStart.value : ""
      ),
      odoEnd: parseNumberInput(dom.inputOdoEnd ? dom.inputOdoEnd.value : ""),
      appOdo: parseNumberInput(dom.inputOdoApp ? dom.inputOdoApp.value : ""),
      consumption: parseNumberInput(
        dom.inputFuelConsumption ? dom.inputFuelConsumption.value : ""
      ),
      price: parseNumberInput(
        dom.inputFuelPrice ? dom.inputFuelPrice.value : ""
      ),
      note: dom.inputShiftNote ? dom.inputShiftNote.value.trim().slice(0, 140) : ""
    };

    const validation = validateShiftInputs(raw);
    if (!validation.ok) {
      showFormError(dom.shiftError, validation.error);
      return;
    }

    const metrics = computeShiftMetrics(
      raw.odoStart,
      raw.odoEnd,
      raw.appOdo,
      raw.consumption,
      raw.price
    );

    const nowIso = new Date().toISOString();
    const newShift = {
      id: generateShiftId(),
      date: raw.date,
      odometerStart: roundTo(raw.odoStart, 2),
      odometerEnd: roundTo(raw.odoEnd, 2),
      appOdometer: roundTo(raw.appOdo, 2),
      actualDistance: metrics.actualDistance,
      discrepancy: metrics.discrepancy !== null ? metrics.discrepancy : 0,
      fuelConsumption: roundTo(raw.consumption, 3),
      fuelPrice: roundTo(raw.price, 2),
      fuelUsed: metrics.fuelUsed,
      fuelCost: metrics.fuelCost,
      note: raw.note,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    state.data.shifts.push(newShift);
    state.data.settings.defaultFuelConsumption = newShift.fuelConsumption;
    state.data.settings.defaultFuelPrice = newShift.fuelPrice;

    state.data.draft = {
      date: getTodayDateStr(),
      odometerStart: "",
      odometerEnd: "",
      appOdometer: "",
      fuelConsumption: String(state.data.settings.defaultFuelConsumption),
      fuelPrice: String(state.data.settings.defaultFuelPrice),
      note: ""
    };

    saveDataNow();
    applyDraftToShiftForm();
    showToast("Смена сохранена");
  }

  function handleResetShift() {
    state.data.draft = {
      date: getTodayDateStr(),
      odometerStart: "",
      odometerEnd: "",
      appOdometer: "",
      fuelConsumption: String(state.data.settings.defaultFuelConsumption),
      fuelPrice: String(state.data.settings.defaultFuelPrice),
      note: ""
    };

    applyDraftToShiftForm();
    saveDataNow();
    showToast("Поля очищены");
  }

  // ---------------------------------------------------------------------------
  // Screen 2: Month & Inline SVG Chart & Archive
  // ---------------------------------------------------------------------------

  function buildDayBuckets(monthKey, monthShifts) {
    const daysCount = getDaysInMonth(monthKey);
    const buckets = [];
    for (let d = 1; d <= daysCount; d++) {
      buckets.push({
        day: d,
        dateStr: monthKey + "-" + pad2(d),
        shifts: [],
        actualDistance: 0,
        appOdometer: 0,
        discrepancy: 0,
        fuelUsed: 0,
        fuelCost: 0
      });
    }

    for (let i = 0; i < monthShifts.length; i++) {
      const s = monthShifts[i];
      const dayNum = Number(s.date.slice(8, 10));
      if (dayNum >= 1 && dayNum <= daysCount) {
        const b = buckets[dayNum - 1];
        b.shifts.push(s);
        b.actualDistance = roundTo(b.actualDistance + s.actualDistance, 2);
        b.appOdometer = roundTo(b.appOdometer + s.appOdometer, 2);
        b.discrepancy = roundTo(b.discrepancy + s.discrepancy, 2);
        b.fuelUsed = roundTo(b.fuelUsed + s.fuelUsed, 3);
        b.fuelCost = roundTo(b.fuelCost + s.fuelCost, 2);
      }
    }

    return buckets;
  }

  function updateChartDayInfo(buckets) {
    if (!dom.chartDayInfo) return;
    const currency = state.data.settings.currency;

    if (
      state.selectedChartDay !== null &&
      state.selectedChartDay >= 1 &&
      state.selectedChartDay <= buckets.length
    ) {
      const b = buckets[state.selectedChartDay - 1];
      const dayLabel = formatShiftDate(b.dateStr);
      if (b.shifts.length === 0) {
        dom.chartDayInfo.textContent = dayLabel + " — смен не было";
      } else {
        dom.chartDayInfo.textContent =
          dayLabel +
          " · " +
          b.shifts.length +
          " " +
          pluralizeShifts(b.shifts.length) +
          " · Факт " +
          formatKm(b.actualDistance) +
          " (прил. " +
          formatKm(b.appOdometer) +
          ", " +
          formatSignedKm(b.discrepancy) +
          ") · " +
          formatLiters(b.fuelUsed) +
          " (" +
          formatMoney(b.fuelCost, currency) +
          ")";
      }
      return;
    }

    const hasAnyShift = buckets.some(function (b) {
      return b.shifts.length > 0;
    });
    dom.chartDayInfo.textContent = hasAnyShift
      ? "Нажмите на столбик дня для деталей"
      : "В этом месяце пока нет смен";
  }

  function renderMonthChart(monthKey, monthShifts) {
    if (!dom.monthChartContainer) return;

    const buckets = buildDayBuckets(monthKey, monthShifts);
    const daysCount = buckets.length;
    const metric = state.chartMetric;
    const currency = state.data.settings.currency;

    let maxVal = 0;
    for (let i = 0; i < daysCount; i++) {
      const val =
        metric === "fuel" ? buckets[i].fuelCost : buckets[i].actualDistance;
      if (val > maxVal) maxVal = val;
    }

    const safeMax = maxVal > 0 ? maxVal : metric === "fuel" ? 100 : 10;
    const width = 360;
    const height = 170;
    const padLeft = 40;
    const padRight = 10;
    const padTop = 14;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const baseY = padTop + plotH;
    const midY = padTop + plotH / 2;

    const unitSuffix = metric === "fuel" ? " " + currency : "";
    const topLabel = escapeHtml(formatAxisNumber(safeMax) + unitSuffix);
    const midLabel = escapeHtml(formatAxisNumber(safeMax / 2) + unitSuffix);

    const parts = [];
    parts.push(
      '<svg class="month-chart-svg" viewBox="0 0 360 170" role="img" aria-label="График активности за месяц">'
    );

    // Horizontal grid lines & Y axis labels
    parts.push(
      '<line class="chart-grid-line" x1="' +
        padLeft +
        '" y1="' +
        padTop +
        '" x2="' +
        (width - padRight) +
        '" y2="' +
        padTop +
        '"></line>'
    );
    parts.push(
      '<line class="chart-grid-line" x1="' +
        padLeft +
        '" y1="' +
        midY.toFixed(1) +
        '" x2="' +
        (width - padRight) +
        '" y2="' +
        midY.toFixed(1) +
        '"></line>'
    );
    parts.push(
      '<line class="chart-grid-line" x1="' +
        padLeft +
        '" y1="' +
        baseY +
        '" x2="' +
        (width - padRight) +
        '" y2="' +
        baseY +
        '"></line>'
    );

    parts.push(
      '<text class="chart-axis-label" x="' +
        (padLeft - 6) +
        '" y="' +
        (padTop + 4) +
        '" text-anchor="end">' +
        topLabel +
        "</text>"
    );
    parts.push(
      '<text class="chart-axis-label" x="' +
        (padLeft - 6) +
        '" y="' +
        (midY + 4).toFixed(1) +
        '" text-anchor="end">' +
        midLabel +
        "</text>"
    );
    parts.push(
      '<text class="chart-axis-label" x="' +
        (padLeft - 6) +
        '" y="' +
        (baseY + 3) +
        '" text-anchor="end">0</text>'
    );

    // Bars
    const slotW = plotW / daysCount;
    const barW = Math.max(4, Math.min(10, slotW * 0.64));

    for (let i = 0; i < daysCount; i++) {
      const b = buckets[i];
      const val = metric === "fuel" ? b.fuelCost : b.actualDistance;
      const slotX = padLeft + i * slotW;
      const cx = slotX + slotW / 2;
      const bx = cx - barW / 2;
      const isSelected = state.selectedChartDay === b.day;
      const hasData = b.shifts.length > 0 && val > 0;

      let barClass = hasData ? "chart-bar is-active" : "chart-bar chart-bar-empty";
      if (isSelected) {
        barClass += " is-selected";
      }

      let barY;
      let barH;
      if (hasData) {
        barH = Math.max(5, (val / safeMax) * plotH);
        barY = baseY - barH;
      } else {
        barH = 3;
        barY = baseY - 3;
      }

      const ariaLabel = escapeHtml(
        formatDayShort(b.dateStr) +
          ": " +
          (metric === "fuel"
            ? formatMoney(b.fuelCost, currency)
            : formatKm(b.actualDistance))
      );

      parts.push(
        '<g class="chart-day-group" data-day="' +
          b.day +
          '" tabindex="0" role="button" aria-label="' +
          ariaLabel +
          '">'
      );
      parts.push(
        '<rect x="' +
          slotX.toFixed(2) +
          '" y="' +
          padTop +
          '" width="' +
          slotW.toFixed(2) +
          '" height="' +
          (plotH + 18) +
          '" fill="transparent"></rect>'
      );
      parts.push(
        '<rect class="' +
          barClass +
          '" x="' +
          bx.toFixed(2) +
          '" y="' +
          barY.toFixed(2) +
          '" width="' +
          barW.toFixed(2) +
          '" height="' +
          barH.toFixed(2) +
          '" rx="2.5"></rect>'
      );
      parts.push("</g>");
    }

    // X-axis day ticks
    const tickDays = [1, 5, 10, 15, 20, 25];
    if (tickDays[tickDays.length - 1] !== daysCount) {
      tickDays.push(daysCount);
    }

    for (let i = 0; i < tickDays.length; i++) {
      const day = tickDays[i];
      const cx = padLeft + (day - 0.5) * slotW;
      parts.push(
        '<text class="chart-axis-label" x="' +
          cx.toFixed(2) +
          '" y="' +
          (height - 6) +
          '" text-anchor="middle">' +
          day +
          "</text>"
      );
    }

    parts.push("</svg>");

    dom.monthChartContainer.innerHTML = parts.join("");
    updateChartDayInfo(buckets);
  }

  function renderMonthShiftsList(monthShifts) {
    if (!dom.monthShiftsList) return;
    const currency = state.data.settings.currency;

    if (dom.monthShiftsCount) {
      dom.monthShiftsCount.textContent = String(monthShifts.length);
    }

    if (monthShifts.length === 0) {
      dom.monthShiftsList.innerHTML =
        '<div class="empty-state">За этот месяц смен ещё нет</div>';
      return;
    }

    const html = monthShifts.map(function (shift) {
      const discStatus = getDiscrepancyStatus(shift.discrepancy);
      const safeId = escapeHtml(shift.id);
      const safeDate = escapeHtml(formatShiftDate(shift.date));
      const safeDisc = escapeHtml(formatSignedKm(shift.discrepancy));
      const safeFact = escapeHtml(formatKm(shift.actualDistance));
      const safeApp = escapeHtml(formatKm(shift.appOdometer));
      const safeFuel = escapeHtml(
        formatLiters(shift.fuelUsed) +
          " · " +
          formatMoney(shift.fuelCost, currency)
      );
      const safeOdoRange = escapeHtml(
        formatOdoValue(shift.odometerStart) +
          " → " +
          formatOdoValue(shift.odometerEnd) +
          " км"
      );
      const noteHtml = shift.note
        ? '<div class="shift-note">' + escapeHtml(shift.note) + "</div>"
        : "";

      return (
        '<div class="shift-item" role="button" tabindex="0" data-shift-id="' +
        safeId +
        '">' +
        '<div class="shift-item-top">' +
        '<span class="shift-date">' +
        safeDate +
        "</span>" +
        '<span class="shift-discrepancy-badge ' +
        discStatus +
        '">' +
        safeDisc +
        "</span>" +
        "</div>" +
        '<div class="shift-metrics-row">' +
        "<span>Факт: <strong>" +
        safeFact +
        "</strong></span>" +
        "<span>Прил.: " +
        safeApp +
        "</span>" +
        "<span>" +
        safeFuel +
        "</span>" +
        "</div>" +
        '<div class="shift-odo-range">' +
        safeOdoRange +
        "</div>" +
        noteHtml +
        '<span class="shift-edit-hint">Изменить</span>' +
        "</div>"
      );
    });

    dom.monthShiftsList.innerHTML = html.join("");
  }

  function renderMonthScreen() {
    const currentKey = getCurrentMonthKey();
    const activeKey = isValidMonthKey(state.activeMonthKey)
      ? state.activeMonthKey
      : currentKey;
    state.activeMonthKey = activeKey;

    const currency = state.data.settings.currency;
    const monthShifts = getShiftsForMonth(activeKey);
    const archiveKeys = getArchiveMonthKeys();

    if (dom.monthTitle) {
      dom.monthTitle.textContent = formatMonthTitle(activeKey);
    }
    if (dom.archiveCount) {
      dom.archiveCount.textContent = String(archiveKeys.length);
    }
    if (dom.monthArchiveBanner) {
      dom.monthArchiveBanner.hidden = activeKey === currentKey;
    }

    let totalDistance = 0;
    let totalAppDistance = 0;
    let totalDiscrepancy = 0;
    let totalFuelUsed = 0;
    let totalFuelCost = 0;

    for (let i = 0; i < monthShifts.length; i++) {
      const s = monthShifts[i];
      totalDistance += s.actualDistance;
      totalAppDistance += s.appOdometer;
      totalDiscrepancy += s.discrepancy;
      totalFuelUsed += s.fuelUsed;
      totalFuelCost += s.fuelCost;
    }

    totalDistance = roundTo(totalDistance, 2);
    totalAppDistance = roundTo(totalAppDistance, 2);
    totalDiscrepancy = roundTo(totalDiscrepancy, 2);
    totalFuelUsed = roundTo(totalFuelUsed, 3);
    totalFuelCost = roundTo(totalFuelCost, 2);

    if (dom.monthKpiShifts) {
      dom.monthKpiShifts.textContent = String(monthShifts.length);
    }
    if (dom.monthKpiDistance) {
      dom.monthKpiDistance.textContent = formatKm(totalDistance);
    }
    if (dom.monthKpiAppDistance) {
      dom.monthKpiAppDistance.textContent =
        "Прил.: " + formatKm(totalAppDistance);
    }
    if (dom.monthKpiDiscrepancy) {
      dom.monthKpiDiscrepancy.textContent = formatSignedKm(totalDiscrepancy);
      setStatusClass(
        dom.monthKpiDiscrepancy,
        monthShifts.length > 0
          ? getDiscrepancyStatus(totalDiscrepancy)
          : "status-neutral"
      );
    }
    if (dom.monthKpiFuelCost) {
      dom.monthKpiFuelCost.textContent = formatMoney(totalFuelCost, currency);
    }
    if (dom.monthKpiFuelLiters) {
      dom.monthKpiFuelLiters.textContent = formatLiters(totalFuelUsed);
    }

    for (let i = 0; i < dom.chartToggleBtns.length; i++) {
      const btn = dom.chartToggleBtns[i];
      const active = btn.getAttribute("data-metric") === state.chartMetric;
      btn.classList.toggle("is-active", active);
    }

    renderMonthChart(activeKey, monthShifts);
    renderMonthShiftsList(monthShifts);
  }

  function openArchiveModal() {
    if (!dom.archiveMonthsList) return;
    const currency = state.data.settings.currency;
    const keys = getArchiveMonthKeys();

    if (keys.length === 0) {
      dom.archiveMonthsList.innerHTML =
        '<div class="empty-state">Архивных месяцев пока нет</div>';
    } else {
      const items = keys.map(function (mk) {
        const shifts = getShiftsForMonth(mk);
        let dist = 0;
        let disc = 0;
        let fuelCost = 0;
        for (let i = 0; i < shifts.length; i++) {
          dist += shifts[i].actualDistance;
          disc += shifts[i].discrepancy;
          fuelCost += shifts[i].fuelCost;
        }
        const safeMk = escapeHtml(mk);
        const safeTitle = escapeHtml(formatMonthTitle(mk));
        const safeMeta = escapeHtml(
          shifts.length +
            " " +
            pluralizeShifts(shifts.length) +
            " · " +
            formatKm(dist)
        );
        const safeStats = escapeHtml(
          "Расх. " +
            formatSignedKm(disc) +
            " · Бензин " +
            formatMoney(fuelCost, currency)
        );

        return (
          '<button type="button" class="archive-item" data-month="' +
          safeMk +
          '">' +
          '<div class="archive-item-title">' +
          safeTitle +
          "</div>" +
          '<div class="archive-item-meta">' +
          safeMeta +
          "</div>" +
          '<div class="archive-item-stats">' +
          safeStats +
          "</div>" +
          "</button>"
        );
      });
      dom.archiveMonthsList.innerHTML = items.join("");
    }

    openModal(dom.modalArchive);
  }

  // ---------------------------------------------------------------------------
  // Modal: Edit & Delete Shift
  // ---------------------------------------------------------------------------

  function resetDeleteArm() {
    state.deleteArmed = false;
    if (state.deleteArmTimer !== null) {
      clearTimeout(state.deleteArmTimer);
      state.deleteArmTimer = null;
    }
    if (dom.btnDeleteShift) {
      dom.btnDeleteShift.textContent = "Удалить смену";
      dom.btnDeleteShift.classList.remove("is-armed");
    }
  }

  function openEditShiftModal(shiftId) {
    const shift = state.data.shifts.find(function (s) {
      return s.id === shiftId;
    });
    if (!shift) return;

    resetDeleteArm();
    showFormError(dom.editShiftError, "");

    if (dom.editShiftId) dom.editShiftId.value = shift.id;
    if (dom.editShiftDate) dom.editShiftDate.value = shift.date;
    if (dom.editOdoStart) dom.editOdoStart.value = String(shift.odometerStart);
    if (dom.editOdoEnd) dom.editOdoEnd.value = String(shift.odometerEnd);
    if (dom.editOdoApp) dom.editOdoApp.value = String(shift.appOdometer);
    if (dom.editFuelConsumption) {
      dom.editFuelConsumption.value = String(shift.fuelConsumption);
    }
    if (dom.editFuelPrice) dom.editFuelPrice.value = String(shift.fuelPrice);
    if (dom.editShiftNote) dom.editShiftNote.value = shift.note || "";

    updateEditShiftPreview();
    openModal(dom.modalEditShift);
  }

  function updateEditShiftPreview() {
    const currency = state.data.settings.currency;
    const odoStart = parseNumberInput(
      dom.editOdoStart ? dom.editOdoStart.value : ""
    );
    const odoEnd = parseNumberInput(
      dom.editOdoEnd ? dom.editOdoEnd.value : ""
    );
    const appOdo = parseNumberInput(
      dom.editOdoApp ? dom.editOdoApp.value : ""
    );
    const consumption = parseNumberInput(
      dom.editFuelConsumption ? dom.editFuelConsumption.value : ""
    );
    const price = parseNumberInput(
      dom.editFuelPrice ? dom.editFuelPrice.value : ""
    );

    const metrics = computeShiftMetrics(
      odoStart,
      odoEnd,
      appOdo,
      consumption,
      price
    );

    if (!metrics.validRange) {
      showFormError(dom.editShiftError, metrics.rangeError);
    } else {
      showFormError(dom.editShiftError, "");
    }

    if (dom.editCalcDistance) {
      dom.editCalcDistance.textContent = formatKm(metrics.actualDistance);
    }
    if (dom.editCalcDiscrepancy) {
      dom.editCalcDiscrepancy.textContent = metrics.hasDiscrepancy
        ? formatSignedKm(metrics.discrepancy)
        : "0.0 км";
    }
    if (dom.editCalcFuelUsed) {
      dom.editCalcFuelUsed.textContent = formatLiters(metrics.fuelUsed);
    }
    if (dom.editCalcFuelCost) {
      dom.editCalcFuelCost.textContent = formatMoney(
        metrics.fuelCost,
        currency
      );
    }
  }

  function handleEditShiftSubmit(e) {
    e.preventDefault();

    const shiftId = dom.editShiftId ? dom.editShiftId.value : "";
    const idx = state.data.shifts.findIndex(function (s) {
      return s.id === shiftId;
    });
    if (idx === -1) return;

    const raw = {
      date: dom.editShiftDate ? dom.editShiftDate.value.trim() : "",
      odoStart: parseNumberInput(
        dom.editOdoStart ? dom.editOdoStart.value : ""
      ),
      odoEnd: parseNumberInput(dom.editOdoEnd ? dom.editOdoEnd.value : ""),
      appOdo: parseNumberInput(dom.editOdoApp ? dom.editOdoApp.value : ""),
      consumption: parseNumberInput(
        dom.editFuelConsumption ? dom.editFuelConsumption.value : ""
      ),
      price: parseNumberInput(dom.editFuelPrice ? dom.editFuelPrice.value : ""),
      note: dom.editShiftNote
        ? dom.editShiftNote.value.trim().slice(0, 140)
        : ""
    };

    const validation = validateShiftInputs(raw);
    if (!validation.ok) {
      showFormError(dom.editShiftError, validation.error);
      return;
    }

    const metrics = computeShiftMetrics(
      raw.odoStart,
      raw.odoEnd,
      raw.appOdo,
      raw.consumption,
      raw.price
    );

    const existing = state.data.shifts[idx];
    state.data.shifts[idx] = {
      id: existing.id,
      date: raw.date,
      odometerStart: roundTo(raw.odoStart, 2),
      odometerEnd: roundTo(raw.odoEnd, 2),
      appOdometer: roundTo(raw.appOdo, 2),
      actualDistance: metrics.actualDistance,
      discrepancy: metrics.discrepancy !== null ? metrics.discrepancy : 0,
      fuelConsumption: roundTo(raw.consumption, 3),
      fuelPrice: roundTo(raw.price, 2),
      fuelUsed: metrics.fuelUsed,
      fuelCost: metrics.fuelCost,
      note: raw.note,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    };

    saveDataNow();
    closeModal(dom.modalEditShift);
    updateQuickFillButton();
    renderMonthScreen();
    renderSalaryScreen();
    showToast("Смена обновлена");
  }

  function handleDeleteShiftClick() {
    if (!state.deleteArmed) {
      state.deleteArmed = true;
      if (dom.btnDeleteShift) {
        dom.btnDeleteShift.textContent = "Подтвердить удаление?";
        dom.btnDeleteShift.classList.add("is-armed");
      }
      if (state.deleteArmTimer !== null) {
        clearTimeout(state.deleteArmTimer);
      }
      state.deleteArmTimer = setTimeout(function () {
        resetDeleteArm();
      }, DELETE_ARM_TIMEOUT_MS);
      return;
    }

    const shiftId = dom.editShiftId ? dom.editShiftId.value : "";
    const prevLen = state.data.shifts.length;
    state.data.shifts = state.data.shifts.filter(function (s) {
      return s.id !== shiftId;
    });

    if (state.data.shifts.length !== prevLen) {
      saveDataNow();
      closeModal(dom.modalEditShift);
      updateQuickFillButton();
      renderMonthScreen();
      renderSalaryScreen();
      showToast("Смена удалена");
    } else {
      closeModal(dom.modalEditShift);
    }
  }

  // ---------------------------------------------------------------------------
  // Screen 3: Salary (7th & 22nd Payouts + Fuel Coverage + Net Income)
  // ---------------------------------------------------------------------------

  function getSalaryEntry(monthKey) {
    const existing = state.data.salaries[monthKey];
    return normalizeSalaryEntry(existing);
  }

  function formatOptionalInputNumber(num) {
    return num > 0 ? String(num) : "";
  }

  function loadSalaryInputsForMonth(monthKey) {
    const entry = getSalaryEntry(monthKey);
    if (dom.inputSal7Salary) {
      dom.inputSal7Salary.value = formatOptionalInputNumber(entry.day7.salary);
    }
    if (dom.inputSal7Fuel) {
      dom.inputSal7Fuel.value = formatOptionalInputNumber(entry.day7.fuelComp);
    }
    if (dom.inputSal22Salary) {
      dom.inputSal22Salary.value = formatOptionalInputNumber(
        entry.day22.salary
      );
    }
    if (dom.inputSal22Fuel) {
      dom.inputSal22Fuel.value = formatOptionalInputNumber(
        entry.day22.fuelComp
      );
    }
  }

  function syncSalaryFromInputs() {
    const mk = state.salaryMonthKey;
    const sal7Salary = roundTo(
      Math.max(
        0,
        parseNumberInput(dom.inputSal7Salary ? dom.inputSal7Salary.value : "") ||
          0
      ),
      2
    );
    const sal7Fuel = roundTo(
      Math.max(
        0,
        parseNumberInput(dom.inputSal7Fuel ? dom.inputSal7Fuel.value : "") || 0
      ),
      2
    );
    const sal22Salary = roundTo(
      Math.max(
        0,
        parseNumberInput(
          dom.inputSal22Salary ? dom.inputSal22Salary.value : ""
        ) || 0
      ),
      2
    );
    const sal22Fuel = roundTo(
      Math.max(
        0,
        parseNumberInput(dom.inputSal22Fuel ? dom.inputSal22Fuel.value : "") ||
          0
      ),
      2
    );

    state.data.salaries[mk] = {
      day7: { salary: sal7Salary, fuelComp: sal7Fuel },
      day22: { salary: sal22Salary, fuelComp: sal22Fuel }
    };
  }

  function updateSalaryCalculations() {
    const mk = state.salaryMonthKey;
    const currency = state.data.settings.currency;
    const entry = getSalaryEntry(mk);
    const monthShifts = getShiftsForMonth(mk);

    const sal7Total = roundTo(entry.day7.salary + entry.day7.fuelComp, 2);
    const sal22Total = roundTo(entry.day22.salary + entry.day22.fuelComp, 2);
    const totalSalary = roundTo(entry.day7.salary + entry.day22.salary, 2);
    const totalFuelComp = roundTo(
      entry.day7.fuelComp + entry.day22.fuelComp,
      2
    );
    const totalReceived = roundTo(totalSalary + totalFuelComp, 2);

    let monthFuelSpent = 0;
    let monthActualKm = 0;
    for (let i = 0; i < monthShifts.length; i++) {
      monthFuelSpent += monthShifts[i].fuelCost;
      monthActualKm += monthShifts[i].actualDistance;
    }
    monthFuelSpent = roundTo(monthFuelSpent, 2);
    monthActualKm = roundTo(monthActualKm, 2);

    const fuelBalance = roundTo(totalFuelComp - monthFuelSpent, 2);
    const coveragePct =
      monthFuelSpent > 0
        ? Math.round((totalFuelComp / monthFuelSpent) * 100)
        : totalFuelComp > 0
          ? 100
          : 0;

    const netIncome = roundTo(totalReceived - monthFuelSpent, 2);
    const shiftCount = monthShifts.length;
    const perShift = shiftCount > 0 ? roundTo(netIncome / shiftCount, 2) : 0;
    const perKm = monthActualKm > 0 ? roundTo(netIncome / monthActualKm, 2) : 0;

    if (dom.salaryMonthLabel) {
      dom.salaryMonthLabel.textContent = formatMonthTitle(mk);
    }
    if (dom.sal7Subtotal) {
      dom.sal7Subtotal.textContent = formatMoneySmart(sal7Total, currency);
    }
    if (dom.sal22Subtotal) {
      dom.sal22Subtotal.textContent = formatMoneySmart(sal22Total, currency);
    }
    if (dom.salaryTotalSalary) {
      dom.salaryTotalSalary.textContent = formatMoneySmart(
        totalSalary,
        currency
      );
    }
    if (dom.salaryTotalFuelComp) {
      dom.salaryTotalFuelComp.textContent = formatMoneySmart(
        totalFuelComp,
        currency
      );
    }
    if (dom.salaryFuelCompDisplay) {
      dom.salaryFuelCompDisplay.textContent = formatMoneySmart(
        totalFuelComp,
        currency
      );
    }
    if (dom.salaryTotalReceived) {
      dom.salaryTotalReceived.textContent = formatMoneySmart(
        totalReceived,
        currency
      );
    }
    if (dom.salaryFuelSpent) {
      dom.salaryFuelSpent.textContent = formatMoney(monthFuelSpent, currency);
    }
    if (dom.salaryFuelCoveragePct) {
      dom.salaryFuelCoveragePct.textContent = coveragePct + "%";
    }
    if (dom.salaryFuelProgressBar) {
      const clamped = Math.min(100, Math.max(0, coveragePct));
      dom.salaryFuelProgressBar.style.width = clamped + "%";
      if (monthFuelSpent === 0 && totalFuelComp === 0) {
        setStatusClass(dom.salaryFuelProgressBar, null);
      } else if (coveragePct >= 100) {
        setStatusClass(dom.salaryFuelProgressBar, "status-good");
      } else if (coveragePct >= 70) {
        setStatusClass(dom.salaryFuelProgressBar, "status-warn");
      } else {
        setStatusClass(dom.salaryFuelProgressBar, "status-danger");
      }
    }

    if (dom.salaryFuelBalance) {
      if (monthFuelSpent === 0 && totalFuelComp === 0) {
        dom.salaryFuelBalance.textContent = "0 " + currency;
        setStatusClass(dom.salaryFuelBalance, "status-neutral");
      } else if (fuelBalance > 0.009) {
        dom.salaryFuelBalance.textContent =
          "+" +
          formatMoneySmart(fuelBalance, currency) +
          " (покрыто с запасом)";
        setStatusClass(dom.salaryFuelBalance, "status-good");
      } else if (Math.abs(fuelBalance) <= 0.009) {
        dom.salaryFuelBalance.textContent =
          "0 " + currency + " (полностью покрыто)";
        setStatusClass(dom.salaryFuelBalance, "status-good");
      } else {
        dom.salaryFuelBalance.textContent =
          formatMoneySmart(fuelBalance, currency) + " (недоплата)";
        setStatusClass(
          dom.salaryFuelBalance,
          coveragePct >= 70 ? "status-warn" : "status-danger"
        );
      }
    }

    if (dom.salaryNetIncome) {
      dom.salaryNetIncome.textContent = formatMoneySmart(netIncome, currency);
    }
    if (dom.salaryPerShift) {
      dom.salaryPerShift.textContent = formatMoneySmart(perShift, currency);
    }
    if (dom.salaryPerKm) {
      dom.salaryPerKm.textContent =
        formatMoney(perKm, currency) + "/км";
    }
  }

  function renderSalaryScreen() {
    if (!isValidMonthKey(state.salaryMonthKey)) {
      state.salaryMonthKey = getCurrentMonthKey();
    }
    loadSalaryInputsForMonth(state.salaryMonthKey);
    updateSalaryCalculations();
    if (dom.salarySaveStatus) {
      dom.salarySaveStatus.textContent = "Сохраняется автоматически";
    }
  }

  function handleSalaryInput() {
    syncSalaryFromInputs();
    updateSalaryCalculations();
    if (dom.salarySaveStatus) {
      dom.salarySaveStatus.textContent = "Сохранение...";
    }
    saveDataDebounced(function () {
      if (dom.salarySaveStatus) {
        dom.salarySaveStatus.textContent = "Сохранено";
      }
    });
  }

  function handleSaveSalaryClick() {
    syncSalaryFromInputs();
    updateSalaryCalculations();
    saveDataNow();
    if (dom.salarySaveStatus) {
      dom.salarySaveStatus.textContent = "Сохранено";
    }
    showToast("Выплаты сохранены");
  }

  // ---------------------------------------------------------------------------
  // Modal: Settings & JSON Backup (File + Text)
  // ---------------------------------------------------------------------------

  function syncCurrencyPills(activeCurrency) {
    state.pendingSettingsCurrency = activeCurrency;
    for (let i = 0; i < dom.currencyPills.length; i++) {
      const pill = dom.currencyPills[i];
      const match = pill.getAttribute("data-currency") === activeCurrency;
      pill.classList.toggle("is-active", match);
    }
  }

  function openSettingsModal() {
    const settings = state.data.settings;
    syncCurrencyPills(settings.currency);
    if (dom.settingsDefaultConsumption) {
      dom.settingsDefaultConsumption.value = String(
        settings.defaultFuelConsumption
      );
    }
    if (dom.settingsDefaultPrice) {
      dom.settingsDefaultPrice.value = String(settings.defaultFuelPrice);
    }
    openModal(dom.modalSettings);
  }

  function handleSaveSettings() {
    const cons = parseNumberInput(
      dom.settingsDefaultConsumption
        ? dom.settingsDefaultConsumption.value
        : ""
    );
    const price = parseNumberInput(
      dom.settingsDefaultPrice ? dom.settingsDefaultPrice.value : ""
    );

    if (cons === null || cons < 0) {
      showToast("Укажите корректный расход по умолчанию");
      return;
    }
    if (price === null || price < 0) {
      showToast("Укажите корректную цену по умолчанию");
      return;
    }

    const prevCons = String(state.data.settings.defaultFuelConsumption);
    const prevPrice = String(state.data.settings.defaultFuelPrice);

    state.data.settings.currency = state.pendingSettingsCurrency || "₴";
    state.data.settings.defaultFuelConsumption = roundTo(cons, 3);
    state.data.settings.defaultFuelPrice = roundTo(price, 2);

    if (
      dom.inputFuelConsumption &&
      (dom.inputFuelConsumption.value.trim() === "" ||
        dom.inputFuelConsumption.value.trim() === prevCons)
    ) {
      dom.inputFuelConsumption.value = String(
        state.data.settings.defaultFuelConsumption
      );
    }
    if (
      dom.inputFuelPrice &&
      (dom.inputFuelPrice.value.trim() === "" ||
        dom.inputFuelPrice.value.trim() === prevPrice)
    ) {
      dom.inputFuelPrice.value = String(state.data.settings.defaultFuelPrice);
    }

    syncDraftFromShiftForm();
    saveDataNow();
    closeModal(dom.modalSettings);
    updateShiftLiveCalc();
    renderMonthScreen();
    renderSalaryScreen();
    showToast("Настройки сохранены");
  }

  function validateImportedPayload(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
    }
    const hasKnownKey =
      "shifts" in parsed ||
      "settings" in parsed ||
      "salaries" in parsed ||
      "draft" in parsed ||
      "version" in parsed;
    if (!hasKnownKey) return false;

    if ("shifts" in parsed && !Array.isArray(parsed.shifts)) return false;
    if (
      "settings" in parsed &&
      (!parsed.settings ||
        typeof parsed.settings !== "object" ||
        Array.isArray(parsed.settings))
    ) {
      return false;
    }
    if (
      "salaries" in parsed &&
      (!parsed.salaries ||
        typeof parsed.salaries !== "object" ||
        Array.isArray(parsed.salaries))
    ) {
      return false;
    }
    if (
      "draft" in parsed &&
      (!parsed.draft ||
        typeof parsed.draft !== "object" ||
        Array.isArray(parsed.draft))
    ) {
      return false;
    }
    return true;
  }

  function applyImportedData(parsed, successMsg) {
    state.data = normalizeData(parsed);
    state.selectedChartDay = null;

    if (dom.importJsonInput) {
      dom.importJsonInput.value = "";
    }

    return saveDataNow().then(function () {
      closeModal(dom.modalSettings);
      applyDraftToShiftForm();
      renderMonthScreen();
      renderSalaryScreen();
      showToast(successMsg || "Данные импортированы");
    });
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function handleExportFile() {
    const formatted = JSON.stringify(state.data, null, 2);
    const blob = new Blob([formatted], { type: "application/json" });

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof File === "function"
    ) {
      try {
        const file = new File([formatted], "data.json", {
          type: "application/json"
        });
        if (
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [file] })
        ) {
          navigator
            .share({
              files: [file],
              title: "Odomo — data.json"
            })
            .then(function () {
              showToast("Файл data.json готов");
            })
            .catch(function (err) {
              if (err && err.name === "AbortError") return;
              triggerBlobDownload(blob, "data.json");
              showToast("Файл data.json сохранён");
            });
          return;
        }
      } catch (err) {
        // Fallback to Blob download below
      }
    }

    triggerBlobDownload(blob, "data.json");
    showToast("Файл data.json сохранён");
  }

  function readFileAsText(file) {
    if (file && typeof file.text === "function") {
      return file.text();
    }
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        resolve(typeof reader.result === "string" ? reader.result : "");
      };
      reader.onerror = function () {
        reject(reader.error || new Error("File read failed"));
      };
      reader.readAsText(file);
    });
  }

  function handleImportFileChange(e) {
    const input = e.target;
    const file = input && input.files ? input.files[0] : null;
    if (!file) return;

    readFileAsText(file)
      .then(function (rawText) {
        let parsed;
        try {
          parsed = JSON.parse(rawText);
        } catch (err) {
          showToast("Ошибка: некорректный JSON-файл");
          return;
        }

        if (!validateImportedPayload(parsed)) {
          showToast("Ошибка: неверная структура данных Odomo");
          return;
        }

        return applyImportedData(parsed, "Файл data.json импортирован");
      })
      .catch(function () {
        showToast("Не удалось прочитать файл");
      })
      .finally(function () {
        input.value = "";
      });
  }

  function handleExportJson() {
    const formatted = JSON.stringify(state.data, null, 2);
    copyTextToClipboard(formatted).then(function (ok) {
      if (ok) {
        showToast("JSON скопирован в буфер обмена");
      } else {
        showToast("Не удалось скопировать JSON");
      }
    });
  }

  function handleImportJson() {
    const rawText = dom.importJsonInput
      ? dom.importJsonInput.value.trim()
      : "";
    if (!rawText) {
      showToast("Вставьте JSON для импорта");
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      showToast("Ошибка: некорректный JSON");
      return;
    }

    if (!validateImportedPayload(parsed)) {
      showToast("Ошибка: неверная структура данных Odomo");
      return;
    }

    applyImportedData(parsed, "Данные импортированы");
  }

  // ---------------------------------------------------------------------------
  // Event Binding & App Hydration
  // ---------------------------------------------------------------------------

  function bindEvents() {
    if (uiBound) return;
    uiBound = true;

    // Navigation tabs
    for (let i = 0; i < dom.tabButtons.length; i++) {
      dom.tabButtons[i].addEventListener("click", function () {
        const tab = this.getAttribute("data-tab");
        if (tab) switchTab(tab);
      });
    }

    // Settings open
    if (dom.btnOpenSettings) {
      dom.btnOpenSettings.addEventListener("click", openSettingsModal);
    }

    // Screen 1: Shift inputs & actions
    const shiftInputs = [
      dom.inputShiftDate,
      dom.inputOdoStart,
      dom.inputOdoEnd,
      dom.inputOdoApp,
      dom.inputFuelConsumption,
      dom.inputFuelPrice,
      dom.inputShiftNote
    ];
    for (let i = 0; i < shiftInputs.length; i++) {
      if (shiftInputs[i]) {
        shiftInputs[i].addEventListener("input", handleShiftInput);
      }
    }
    if (dom.inputShiftDate) {
      dom.inputShiftDate.addEventListener("change", handleShiftInput);
    }
    if (dom.btnFillLastOdo) {
      dom.btnFillLastOdo.addEventListener("click", handleFillLastOdo);
    }
    if (dom.shiftForm) {
      dom.shiftForm.addEventListener("submit", handleShiftSubmit);
    }
    if (dom.btnResetShift) {
      dom.btnResetShift.addEventListener("click", handleResetShift);
    }

    // Screen 2: Month controls
    if (dom.btnOpenArchive) {
      dom.btnOpenArchive.addEventListener("click", openArchiveModal);
    }
    if (dom.btnBackCurrentMonth) {
      dom.btnBackCurrentMonth.addEventListener("click", function () {
        state.activeMonthKey = getCurrentMonthKey();
        state.selectedChartDay = null;
        renderMonthScreen();
      });
    }
    for (let i = 0; i < dom.chartToggleBtns.length; i++) {
      dom.chartToggleBtns[i].addEventListener("click", function () {
        const metric = this.getAttribute("data-metric");
        if (metric === "distance" || metric === "fuel") {
          state.chartMetric = metric;
          renderMonthScreen();
        }
      });
    }

    if (dom.monthChartContainer) {
      const handleChartSelect = function (target) {
        const group = target.closest(".chart-day-group[data-day]");
        if (!group) return;
        const day = Number(group.getAttribute("data-day"));
        if (!Number.isFinite(day)) return;
        state.selectedChartDay = day;
        renderMonthChart(
          state.activeMonthKey,
          getShiftsForMonth(state.activeMonthKey)
        );
      };

      dom.monthChartContainer.addEventListener("click", function (e) {
        handleChartSelect(e.target);
      });
      dom.monthChartContainer.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          const group = e.target.closest(".chart-day-group[data-day]");
          if (group) {
            e.preventDefault();
            handleChartSelect(group);
          }
        }
      });
    }

    if (dom.monthShiftsList) {
      dom.monthShiftsList.addEventListener("click", function (e) {
        const item = e.target.closest(".shift-item[data-shift-id]");
        if (!item) return;
        openEditShiftModal(item.getAttribute("data-shift-id"));
      });
      dom.monthShiftsList.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          const item = e.target.closest(".shift-item[data-shift-id]");
          if (item) {
            e.preventDefault();
            openEditShiftModal(item.getAttribute("data-shift-id"));
          }
        }
      });
    }

    // Archive modal list selection
    if (dom.archiveMonthsList) {
      dom.archiveMonthsList.addEventListener("click", function (e) {
        const item = e.target.closest(".archive-item[data-month]");
        if (!item) return;
        const mk = item.getAttribute("data-month");
        if (isValidMonthKey(mk)) {
          state.activeMonthKey = mk;
          state.selectedChartDay = null;
          closeModal(dom.modalArchive);
          renderMonthScreen();
        }
      });
    }

    // Screen 3: Salary controls
    if (dom.btnSalaryPrevMonth) {
      dom.btnSalaryPrevMonth.addEventListener("click", function () {
        state.salaryMonthKey = shiftMonthKey(state.salaryMonthKey, -1);
        renderSalaryScreen();
      });
    }
    if (dom.btnSalaryNextMonth) {
      dom.btnSalaryNextMonth.addEventListener("click", function () {
        state.salaryMonthKey = shiftMonthKey(state.salaryMonthKey, 1);
        renderSalaryScreen();
      });
    }
    const salaryInputs = [
      dom.inputSal7Salary,
      dom.inputSal7Fuel,
      dom.inputSal22Salary,
      dom.inputSal22Fuel
    ];
    for (let i = 0; i < salaryInputs.length; i++) {
      if (salaryInputs[i]) {
        salaryInputs[i].addEventListener("input", handleSalaryInput);
      }
    }
    if (dom.btnSaveSalary) {
      dom.btnSaveSalary.addEventListener("click", handleSaveSalaryClick);
    }

    // Modal: Edit Shift
    const editInputs = [
      dom.editShiftDate,
      dom.editOdoStart,
      dom.editOdoEnd,
      dom.editOdoApp,
      dom.editFuelConsumption,
      dom.editFuelPrice,
      dom.editShiftNote
    ];
    for (let i = 0; i < editInputs.length; i++) {
      if (editInputs[i]) {
        editInputs[i].addEventListener("input", updateEditShiftPreview);
      }
    }
    if (dom.editShiftDate) {
      dom.editShiftDate.addEventListener("change", updateEditShiftPreview);
    }
    if (dom.editShiftForm) {
      dom.editShiftForm.addEventListener("submit", handleEditShiftSubmit);
    }
    if (dom.btnDeleteShift) {
      dom.btnDeleteShift.addEventListener("click", handleDeleteShiftClick);
    }
    if (dom.btnCloseEditShift) {
      dom.btnCloseEditShift.addEventListener("click", function () {
        closeModal(dom.modalEditShift);
      });
    }

    // Modal: Archive close
    if (dom.btnCloseArchive) {
      dom.btnCloseArchive.addEventListener("click", function () {
        closeModal(dom.modalArchive);
      });
    }

    // Modal: Settings
    if (dom.btnCloseSettings) {
      dom.btnCloseSettings.addEventListener("click", function () {
        closeModal(dom.modalSettings);
      });
    }
    if (dom.settingsCurrencyGroup) {
      dom.settingsCurrencyGroup.addEventListener("click", function (e) {
        const pill = e.target.closest(".currency-pill[data-currency]");
        if (!pill) return;
        syncCurrencyPills(pill.getAttribute("data-currency"));
      });
    }
    if (dom.btnSaveSettings) {
      dom.btnSaveSettings.addEventListener("click", handleSaveSettings);
    }
    if (dom.btnExportFile) {
      dom.btnExportFile.addEventListener("click", handleExportFile);
    }
    if (dom.btnImportFile && dom.importFileInput) {
      dom.btnImportFile.addEventListener("click", function () {
        dom.importFileInput.click();
      });
    }
    if (dom.importFileInput) {
      dom.importFileInput.addEventListener("change", handleImportFileChange);
    }
    if (dom.btnExportJson) {
      dom.btnExportJson.addEventListener("click", handleExportJson);
    }
    if (dom.btnImportJson) {
      dom.btnImportJson.addEventListener("click", handleImportJson);
    }

    // Backdrop clicks close modals
    const modals = [
      dom.modalEditShift,
      dom.modalArchive,
      dom.modalSettings
    ];
    for (let i = 0; i < modals.length; i++) {
      if (modals[i]) {
        modals[i].addEventListener("click", function (e) {
          if (e.target === this) {
            closeModal(this);
          }
        });
      }
    }

    // Escape closes active modals
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeAllModals();
      }
    });

    // Flush pending debounced writes before iOS suspends the PWA
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden" && saveDebounceTimer !== null) {
        saveDataNow();
      }
    });
    window.addEventListener("pagehide", function () {
      if (saveDebounceTimer !== null) {
        saveDataNow();
      }
    });
  }

  function hydrateApp(loadedData) {
    cacheDom();
    bindEvents();

    state.data = normalizeData(loadedData);
    state.activeMonthKey = getCurrentMonthKey();
    state.salaryMonthKey = getCurrentMonthKey();
    state.selectedChartDay = null;

    applyDraftToShiftForm();
    renderMonthScreen();
    renderSalaryScreen();
    switchTab(state.activeTab || "shift");
  }

  function initApp() {
    if (typeof navigator !== "undefined") {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(function () {});
      }
      if (navigator.storage && typeof navigator.storage.persist === "function") {
        navigator.storage.persist().catch(function () {});
      }
    }

    OdomoStorage.load().then(
      function (data) {
        hydrateApp(data);
      },
      function () {
        hydrateApp(createDefaultData());
      }
    );
  }

  if (document.readyState !== "loading") {
    initApp();
  } else {
    document.addEventListener("DOMContentLoaded", initApp);
  }
})();
