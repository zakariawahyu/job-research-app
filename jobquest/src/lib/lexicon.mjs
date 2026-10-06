// jobquest/src/lib/lexicon.mjs — verbatim port of job-apply/scripts/profile_lib.py
// sections 1-2 (DEFAULT_LEXICON, DEFAULT_THRESHOLDS, MARKET_QUERIES,
// PLATFORM_LOCATIONS, ATS_TERMS, TOOL_TERMS). Single source of truth for the
// app; keep in sync when the Python pipeline lexicon changes.

export const DEFAULT_LEXICON = {
  allowlist_suburbs: [
    "cawang", "kramat jati", "tebet", "pancoran", "kalibata", "setiabudi", "kuningan",
    "mampang", "pasar minggu", "kebayoran", "jatinegara", "matraman", "rawamangun",
    "pasar rebo", "ciracas", "pesanggrahan", "cilandak", "gatot subroto", "casablanca",
    "duren tiga", "menteng dalam", "pela muda", "karet", "sudirman", "tb simatupang",
    "simprug", "cililitan", "cawang baru", "kramatjati",
  ],
  allowlist_cities: ["jakarta selatan", "jakarta timur", "south jakarta", "east jakarta"],
  dki_cities: [
    "jakarta pusat", "jakarta barat", "jakarta utara", "jakarta raya", "jakarta, dki", "dki jakarta", "jakarta",
    "central jakarta", "west jakarta", "north jakarta", "greater jakarta",
  ],
  non_doc_roles: [
    "sales", "marketing", "business development", "account executive", "telesales", "telemarketing",
    "relationship manager", "collection", "driver", "kurir", "courier", "security", "cs ", "customer service supervisor",
  ],
  salesish: ["sales", "marketing", "business development", "account executive", "telesales", "telemarketing"],

  role_strong: [
    "export", "import", "exim", "ekspor", "impor", "customs", "kepabeanan", "ppjk", "freight",
    "forwarding", "pib", "peb", "clearing", "clearance", "shipping", "ekspedisi", "emkl",
  ],
  role_weak: [
    "logistic", "logistik", "supply chain", "document", "administrasi", "administration",
    "warehouse", "gudang", "operational", "operasional", "staff admin", "administration staff",
    "trucking", "trading", "purchasing", "procurement", "finance administrasi",
  ],
  level_staff: ["staff", "officer", "specialist", "executive", "admin", "administrator", "assistant", "asisten", "operator"],
  level_sup: ["supervisor", "spv", "asst manager", "assistant manager", "team leader", "leader", "koordinator", "coordinator"],
  level_mgr: ["manager", "head", "chief", "direktur", "director", "gm "],
  industry_hint: [
    "logistik", "logistic", "freight", "forwarding", "ekspedisi", "cargo", "shipping", "trading",
    "internasional", "international", "transport", "trans", "ekspor", "impor", "import", "export",
    "distribution", "distribusi", "supply chain", "warehouse", "gudang", "maritim", "pelayaran",
    "customs", "kepabeanan", "jasa", "manufaktur", "industri", "trading", "niaga",
  ],
  exclude_terms: {
    mandarin: ["mandarin", "chinese language", "bahasa mandarin", "中文", "hsk"],
    internship: ["internship", "magang", "ojt", "praktek kerja", "prakerin"],
    "part-time": ["part time", "part-time", "freelance", "paruh waktu", "harian lepas"],
  },
  offscope_pattern: "cakung|cikarang|karawang|bekasi|tangerang|serang|cilegon|bogor|depok|pulogadung",
  salary_band: { min: 7_000_000, max: 9_000_000, max_reasonable: 12_000_000 },
};

export const DEFAULT_THRESHOLDS = {
  min_role_score: 15,
  top_n: 40,
  fresh_days_good: 14,
  fresh_days_ok: 30,
  max_required_experience: 5,
};

export const MARKET_QUERIES = [
  "export import",
  "exim",
  "ekspor impor",
  "shipping officer",
  "staff export import",
  "freight forwarding",
  "logistics staff",
  "ppjk",
  "customs clearance",
  "kepabeanan",
  "operasional impor",
  "document export",
  "administrasi ekspor",
  "supply chain staff",
];

const JKT_SELATAN = { name: "Jakarta Selatan", id: "078b37b2-e791-4739-958e-c29192e5df3e" };
const JKT_TIMUR = { name: "Jakarta Timur", id: "3d6ac5e8-f12d-40cd-823d-44597402ea3b" };
const JKT = { name: "Jakarta", id: "78d63064-78a1-4577-8516-036a6c5e903e" };

export const PLATFORMS = ["jobstreet", "glints", "dealls", "kalibrr", "linkedin"];

export const PLATFORM_LOCATIONS = {
  glints: [{ ...JKT_SELATAN }, { ...JKT_TIMUR }, { ...JKT }],
  linkedin: [{ ...JKT_SELATAN }, { ...JKT_TIMUR }, { ...JKT }],
  jobstreet: ["Jakarta Selatan", "Jakarta Timur"],
  kalibrr: ["Indonesia", "Jakarta"],
  dealls: ["Nasional"],
};

export const LINKEDIN_TIME_RANGES = ["r604800", "r2592000"];

// Which platforms the hosted crawler can reach without a browser session.
// jobstreet sits behind Akamai (403 for plain fetch): it is fed by the local
// browser pipeline through POST /api/crawl/import instead.
export const CRAWLABLE_PLATFORMS = ["glints", "dealls", "kalibrr", "linkedin"];

export const ATS_TERMS = {
  PIB: ["\\bPIB\\b"],
  PEB: ["\\bPEB\\b"],
  PPJK: ["\\bPPJK\\b"],
  "HS Code": ["\\bHS\\s?Code\\b"],
  "Customs Clearance": ["customs clearance", "\\(C/C\\)"],
  Kepabeanan: ["\\bkepabeanan\\b"],
  Ekspedisi: ["\\bekspedisi\\b"],
  EMKL: ["\\bEMKL\\b"],
  "Bill of Lading": ["\\bBills? of Lading\\b", "\\(BLs?\\)"],
  "Delivery Order": ["\\bDelivery Order\\b", "\\(DO\\)"],
  "Statement of Account": ["\\bStatement of Account\\b", "\\(SOA\\)"],
  "Freight Forwarding": ["freight forwarding"],
  "Export Import": ["export[-\\s]import", "ekspor[-\\s]impor"],
  "Supply Chain": ["\\bsupply chain\\b"],
  Warehouse: ["\\bwarehouse\\b", "\\bgudang\\b"],
  Trucking: ["\\btrucking\\b"],
  Purchasing: ["\\bpurchasing\\b"],
  Procurement: ["\\bprocurement\\b"],
};

export const TOOL_TERMS = {
  SAP: ["\\bSAP\\b"],
  ERP: ["\\bERP\\b"],
  "Infor Nexus": ["\\bInfor Nexus\\b"],
  "e-SPS": ["\\be-SPS\\b"],
  "Accurate System": ["\\bAccurate\\b"],
  "Microsoft Excel": ["\\bMicrosoft Excel\\b", "\\bVLOOKUP\\b"],
};

export const LANGUAGES = ["Bahasa Indonesia", "Indonesian", "English", "Mandarin", "Japanese", "Korean", "Arabic"];
