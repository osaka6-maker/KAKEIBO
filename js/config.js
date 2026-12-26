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

// Strict single-user UID allowlist (matches Firestore Security Rules & GAS backend)
export const ALLOWED_UID = "7piOjSUhCcg2VddL2wSrY0YU6Bm1";

// Target monthly reduction in JPY
export const MONTHLY_REDUCTION_GOAL = 10000;

// Default base-salary-only settings (残業ゼロ前提の生活防衛設定)
export const DEFAULT_INCOME_PROFILE = {
  baseSalaryNet: 200000,      // 残業ゼロの最低保証・基本給手取り（設定画面で変更）
  preemptiveSavings: 20000,   // 基本給から先取りする毎月貯蓄額
  overtimeBufferTarget: 200000 // クレカ先払い卒業バッファ目標（生活費1ヶ月分）
};

// Default monthly unfixed-date recurring reserves (毎月必ずあるが日付未定の確保枠)
export const DEFAULT_MONTHLY_RESERVES = [
  {
    id: "res_gasoline",
    name: "ガソリン代",
    budget: 10000,
    keywords: ["給油", "エネオス", "ENEOS", "出光", "アポロ", "コスモ", "ガソリン", "SS"],
    categoryHint: "車",
    icon: "fuel",
    enabled: true
  },
  {
    id: "res_haircut",
    name: "散髪",
    budget: 4500,
    keywords: ["散髪", "理容", "美容", "カット", "床屋", "HAIR", "SALON"],
    categoryHint: "日用品",
    icon: "scissors",
    enabled: true
  },
  {
    id: "res_electricity",
    name: "電気代",
    budget: 8000,
    keywords: ["電気", "でんき", "関西電力", "東京電力", "中部電力", "オクトパス"],
    categoryHint: "光熱",
    icon: "zap",
    enabled: true
  },
  {
    id: "res_gas",
    name: "ガス代",
    budget: 5000,
    keywords: ["ガス", "大阪ガス", "東邦ガス", "東京ガス"],
    categoryHint: "光熱",
    icon: "flame",
    enabled: true
  }
];

// Keywords that commonly indicate "小さな贅沢" (micro-treats at convenience stores / supermarkets / cafes)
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
