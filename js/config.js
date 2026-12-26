// Firebase configuration for existing project kakeibo-8ffc5
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAW0RzaHk4UJmOzT5Yej23YWcJsVcMVPVA",
  authDomain: "kakeibo-8ffc5.firebaseapp.com",
  projectId: "kakeibo-8ffc5",
  storageBucket: "kakeibo-8ffc5.firebasestorage.app",
  messagingSenderId: "480038367159",
  appId: "1:480038367159:web:a11b9feaf863d5e0f8c232",
  measurementId: "G-CDQSRV1M3N"
};

export const ALLOWED_UID = "7piOjSUhCcg2VddL2wSrY0YU6Bm1";
export const MONTHLY_REDUCTION_GOAL = 10000;

export const DEFAULT_INCOME_PROFILE = {
  baseSalaryNet: 200000,
  preemptiveSavings: 20000,
  overtimeBufferTarget: 200000
};

// Tuned to actual recurring unfixed-date costs from Vpass history
export const DEFAULT_MONTHLY_RESERVES = [
  {
    id: "res_gasoline",
    name: "ガソリン代",
    budget: 15000,
    keywords: ["給油", "エネオス", "ENEOS", "出光", "アポロ", "コスモ", "ガソリン", "御浜SS", "松阪立田"],
    icon: "fuel",
    enabled: true
  },
  {
    id: "res_haircut",
    name: "散髪",
    budget: 4500,
    keywords: ["散髪", "理容", "美容", "カット", "床屋", "HAIR", "SALON"],
    icon: "scissors",
    enabled: true
  },
  {
    id: "res_electricity",
    name: "電気・都市ガス（東邦ガス）",
    budget: 6500,
    keywords: ["東邦ガス", "電気", "でんき", "関西電力", "東京電力", "中部電力"],
    icon: "zap",
    enabled: true
  },
  {
    id: "res_gas",
    name: "LPガス（東邦液化ガス）",
    budget: 5500,
    keywords: ["東邦液化ガス", "ガス料金", "大阪ガス", "東京ガス"],
    icon: "flame",
    enabled: true
  }
];

export const SMALL_TREAT_KEYWORDS = [
  "セブン", "SEVEN", "ローソン", "LAWSON", "ファミマ", "ファミリーマート", "FAMILYMART",
  "ミニストップ", "デイリー", "コンビニ", "スタバ", "STARBUCKS", "ドトール", "タリーズ",
  "コメダ", "カフェ", "お菓子", "おかし", "スイーツ", "アイス", "おとも", "デザート", "コーヒー"
];

export const GAS_URL_STORAGE_KEY = "kakeibo_v2_gas_webapp_url";

export const getGasWebAppUrl = (appData) => {
  return (appData?.v2Settings?.gasWebAppUrl || localStorage.getItem(GAS_URL_STORAGE_KEY) || "").trim();
};

export const setGasWebAppUrl = (url) => {
  localStorage.setItem(GAS_URL_STORAGE_KEY, (url || "").trim());
};
