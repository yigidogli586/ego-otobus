// Netlify Function: EGO "Otobüs Nerede" verisini çekip küçük bir JSON'a çevirir.
// Kullanım: /.netlify/functions/durak?durak=10560[&raw=1]
const BASE = "https://egocptsrvand.ego.gov.tr/mblSrv14/service.asp";

exports.handler = async (event) => {
  const q = event.queryStringParameters || {};
  const durak = String(q.durak || "").replace(/\D/g, "");
  if (!durak) return json(400, { error: "durak numarası gerekli" });

  const url = `${BASE}?FNC=Otobusler&DURAK=${durak}`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36",
        Referer: "https://www.ego.gov.tr/",
        Accept: "application/json, text/plain, */*",
      },
    });
    clearTimeout(t);
    const text = await r.text();

    // Ham yanıtı görmek için (şemayı netleştirirken lazım)
    if (q.raw) {
      return {
        statusCode: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
        body: `HTTP ${r.status}\n\n${text.slice(0, 6000)}`,
      };
    }
    if (!r.ok) return json(502, { error: `EGO ${r.status}` });

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return json(502, { error: "EGO JSON dönmedi", ornek: text.slice(0, 200) });
    }
    return json(200, { durak, zaman: Date.now(), items: normalize(data) });
  } catch (e) {
    return json(502, { error: String(e.name === "AbortError" ? "zaman aşımı" : e.message) });
  }
};

// Yanıttaki ilk nesne dizisini bulur; alan adlarını tahmin ederek hat/dakika çıkarır.
function normalize(data) {
  const arr = findArray(data) || [];
  return arr.map((o) => {
    const keys = Object.keys(o);
    const pick = (re) => {
      const k = keys.find((k) => re.test(k));
      return k ? o[k] : undefined;
    };
    return {
      hat: pick(/^(hat|hatno|hat_no|line)/i),
      dk: pick(/(sure|süre|dk|dakika|kalan.*sure|eta)/i),
      kalanDurak: pick(/(kalandurak|kalan_durak|durak.*sayi)/i),
      plaka: pick(/(plaka|aracno|arac|filo)/i),
      ham: o, // şema doğrulanana kadar ham veri de gelsin
    };
  });
}

function findArray(x) {
  if (Array.isArray(x)) return x.length && typeof x[0] === "object" ? x : x.length ? null : x;
  if (x && typeof x === "object") {
    for (const v of Object.values(x)) {
      const f = findArray(v);
      if (f) return f;
    }
  }
  return null;
}

function json(statusCode, obj) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=15", // EGO'yu yormamak için kısa önbellek
    },
    body: JSON.stringify(obj),
  };
}
