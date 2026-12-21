// Prayer time calculation (standard astronomical method, as used by PrayTimes / adhan).
// All times are computed as UTC Date objects; display converts to the city's IANA time zone.
(function () {
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const sin = d => Math.sin(rad(d)), cos = d => Math.cos(rad(d)), tan = d => Math.tan(rad(d));
  const asin = x => deg(Math.asin(x)), acos = x => deg(Math.acos(x)), atan2 = (y, x) => deg(Math.atan2(y, x));
  const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };

  // fajr angle, isha angle or minutes after maghrib (string "90")
  const METHODS = {
    makkah: { name: 'أم القرى (مكة)', fajr: 18.5, isha: '90' },
    mwl: { name: 'رابطة العالم الإسلامي', fajr: 18, isha: 17 },
    egypt: { name: 'الهيئة المصرية للمساحة', fajr: 19.5, isha: 17.5 },
    karachi: { name: 'جامعة العلوم الإسلامية بكراتشي', fajr: 18, isha: 18 },
    isna: { name: 'أمريكا الشمالية (ISNA)', fajr: 15, isha: 15 },
    dubai: { name: 'الإمارات (دبي)', fajr: 18.2, isha: 18.2, adj: { sunrise: -3, dhuhr: 2, asr: 3, maghrib: 3 } },
    kuwait: { name: 'الكويت', fajr: 18, isha: 17.5 },
    qatar: { name: 'قطر', fajr: 18, isha: '90' },
    turkey: { name: 'تركيا (ديانت)', fajr: 18, isha: 17, adj: { sunrise: -7, dhuhr: 4, asr: 4, maghrib: 7 } },
    jordan: { name: 'الأردن', fajr: 18, isha: 18 },
    gulf: { name: 'الخليج', fajr: 19.5, isha: '90' },
    morocco: { name: 'المغرب', fajr: 19, isha: 17 },
    algeria: { name: 'الجزائر', fajr: 18, isha: 17 },
    tunisia: { name: 'تونس', fajr: 18, isha: 18 },
    singapore: { name: 'سنغافورة وماليزيا', fajr: 20, isha: 18 },
    france: { name: 'فرنسا (UOIF)', fajr: 12, isha: 12 },
    russia: { name: 'روسيا', fajr: 16, isha: 15 },
    tehran: { name: 'طهران', fajr: 17.7, isha: 14 }
  };

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  function sunPos(jd) {
    const D = jd - 2451545.0;
    const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360);
    const e = 23.439 - 0.00000036 * D;
    const RA = fix(atan2(cos(e) * sin(L), cos(L)) / 15, 24);
    return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - RA };
  }

  // returns {fajr,sunrise,dhuhr,asr,maghrib,isha} as Date (UTC) for the given calendar date at the location
  function compute(y, m, d, lat, lng, methodKey, asrFactor) {
    const M = METHODS[methodKey] || METHODS.mwl;
    const jd = julian(y, m, d) - lng / (15 * 24);
    const mid = t => { const s = sunPos(jd + t / 24); return fix(12 - s.eqt, 24); };
    const angleT = (angle, t, ccw) => {
      const s = sunPos(jd + t / 24), noon = mid(t);
      const v = acos((-sin(angle) - sin(s.decl) * sin(lat)) / (cos(s.decl) * cos(lat))) / 15;
      return noon + (ccw ? -v : v);
    };
    const asrT = t => {
      const s = sunPos(jd + t / 24);
      const a = -deg(Math.atan(1 / (asrFactor + tan(Math.abs(lat - s.decl)))));
      return angleT(a, t, false);
    };
    // initial guesses (hours), then refine twice
    let T = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
    for (let i = 0; i < 2; i++) {
      T = {
        fajr: angleT(M.fajr, T.fajr, true),
        sunrise: angleT(0.833, T.sunrise, true),
        dhuhr: mid(T.dhuhr),
        asr: asrT(T.asr),
        sunset: angleT(0.833, T.sunset, false),
        isha: typeof M.isha === 'number' ? angleT(M.isha, T.isha, false) : NaN
      };
    }
    // local-noon-based hours -> UTC hours
    for (const k in T) T[k] -= lng / 15;
    const night = 24 + T.sunrise - T.sunset;
    if (typeof M.isha === 'string') T.isha = T.sunset + (+M.isha) / 60;
    // high-latitude safety: angle-based night portion
    const fajrMax = night * M.fajr / 60;
    if (isNaN(T.fajr) || (T.sunrise - T.fajr) > fajrMax) T.fajr = T.sunrise - fajrMax;
    if (typeof M.isha === 'number') {
      const ishaMax = night * M.isha / 60;
      if (isNaN(T.isha) || (T.isha - T.sunset) > ishaMax) T.isha = T.sunset + ishaMax;
    }
    T.dhuhr += 1 / 60; // 1 minute after zenith, common practice
    const base = Date.UTC(y, m - 1, d);
    const out = {};
    for (const [k, h] of [['fajr', T.fajr], ['sunrise', T.sunrise], ['dhuhr', T.dhuhr], ['asr', T.asr], ['maghrib', T.sunset], ['isha', T.isha]])
      out[k] = new Date(base + Math.round((h * 60 + ((M.adj || {})[k] || 0))) * 60000);
    return out;
  }

  // calendar date (y,m,d) of "now" in a time zone
  function ymdIn(tz, date) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date || new Date());
    const g = t => +p.find(x => x.type === t).value;
    return [g('year'), g('month'), g('day')];
  }

  // name|country|lat|lng|tz|method
  const CITIES = `مكة المكرمة|السعودية|21.4225|39.8262|Asia/Riyadh|makkah
المدينة المنورة|السعودية|24.4672|39.6111|Asia/Riyadh|makkah
الرياض|السعودية|24.7136|46.6753|Asia/Riyadh|makkah
جدة|السعودية|21.4858|39.1925|Asia/Riyadh|makkah
الدمام|السعودية|26.4207|50.0888|Asia/Riyadh|makkah
الطائف|السعودية|21.2703|40.4158|Asia/Riyadh|makkah
تبوك|السعودية|28.3838|36.5550|Asia/Riyadh|makkah
أبها|السعودية|18.2164|42.5053|Asia/Riyadh|makkah
بريدة|السعودية|26.3260|43.9750|Asia/Riyadh|makkah
دبي|الإمارات|25.2048|55.2708|Asia/Dubai|dubai
أبوظبي|الإمارات|24.4539|54.3773|Asia/Dubai|dubai
الشارقة|الإمارات|25.3463|55.4209|Asia/Dubai|dubai
العين|الإمارات|24.2075|55.7447|Asia/Dubai|dubai
الدوحة|قطر|25.2854|51.5310|Asia/Qatar|qatar
الكويت|الكويت|29.3759|47.9774|Asia/Kuwait|kuwait
المنامة|البحرين|26.2285|50.5860|Asia/Bahrain|gulf
مسقط|عُمان|23.5880|58.3829|Asia/Muscat|makkah
صلالة|عُمان|17.0151|54.0924|Asia/Muscat|makkah
صنعاء|اليمن|15.3694|44.1910|Asia/Aden|mwl
عدن|اليمن|12.7855|45.0187|Asia/Aden|mwl
عمّان|الأردن|31.9539|35.9106|Asia/Amman|jordan
إربد|الأردن|32.5556|35.8500|Asia/Amman|jordan
الزرقاء|الأردن|32.0728|36.0880|Asia/Amman|jordan
العقبة|الأردن|29.5321|35.0063|Asia/Amman|jordan
القدس|فلسطين|31.7683|35.2137|Asia/Hebron|jordan
غزة|فلسطين|31.5017|34.4668|Asia/Gaza|jordan
نابلس|فلسطين|32.2211|35.2544|Asia/Hebron|jordan
الخليل|فلسطين|31.5326|35.0998|Asia/Hebron|jordan
رام الله|فلسطين|31.9038|35.2034|Asia/Hebron|jordan
دمشق|سوريا|33.5138|36.2765|Asia/Damascus|egypt
حلب|سوريا|36.2021|37.1343|Asia/Damascus|egypt
حمص|سوريا|34.7324|36.7137|Asia/Damascus|egypt
حماة|سوريا|35.1318|36.7578|Asia/Damascus|egypt
اللاذقية|سوريا|35.5317|35.7901|Asia/Damascus|egypt
طرطوس|سوريا|34.8890|35.8866|Asia/Damascus|egypt
إدلب|سوريا|35.9306|36.6339|Asia/Damascus|egypt
دير الزور|سوريا|35.3359|40.1408|Asia/Damascus|egypt
درعا|سوريا|32.6189|36.1021|Asia/Damascus|egypt
بيروت|لبنان|33.8938|35.5018|Asia/Beirut|egypt
طرابلس (لبنان)|لبنان|34.4367|35.8497|Asia/Beirut|egypt
صيدا|لبنان|33.5571|35.3729|Asia/Beirut|egypt
بغداد|العراق|33.3152|44.3661|Asia/Baghdad|mwl
البصرة|العراق|30.5085|47.7804|Asia/Baghdad|mwl
الموصل|العراق|36.3400|43.1300|Asia/Baghdad|mwl
أربيل|العراق|36.1911|44.0092|Asia/Baghdad|mwl
النجف|العراق|32.0000|44.3300|Asia/Baghdad|mwl
القاهرة|مصر|30.0444|31.2357|Africa/Cairo|egypt
الإسكندرية|مصر|31.2001|29.9187|Africa/Cairo|egypt
الجيزة|مصر|30.0131|31.2089|Africa/Cairo|egypt
أسوان|مصر|24.0889|32.8998|Africa/Cairo|egypt
الأقصر|مصر|25.6872|32.6396|Africa/Cairo|egypt
المنصورة|مصر|31.0409|31.3785|Africa/Cairo|egypt
طنطا|مصر|30.7865|31.0004|Africa/Cairo|egypt
بورسعيد|مصر|31.2653|32.3019|Africa/Cairo|egypt
أسيوط|مصر|27.1809|31.1837|Africa/Cairo|egypt
الخرطوم|السودان|15.5007|32.5599|Africa/Khartoum|egypt
بورتسودان|السودان|19.6158|37.2164|Africa/Khartoum|egypt
طرابلس (ليبيا)|ليبيا|32.8872|13.1913|Africa/Tripoli|egypt
بنغازي|ليبيا|32.1167|20.0667|Africa/Tripoli|egypt
مصراتة|ليبيا|32.3754|15.0925|Africa/Tripoli|egypt
تونس|تونس|36.8065|10.1815|Africa/Tunis|tunisia
صفاقس|تونس|34.7406|10.7603|Africa/Tunis|tunisia
سوسة|تونس|35.8256|10.6084|Africa/Tunis|tunisia
الجزائر|الجزائر|36.7538|3.0588|Africa/Algiers|algeria
وهران|الجزائر|35.6971|-0.6308|Africa/Algiers|algeria
قسنطينة|الجزائر|36.3650|6.6147|Africa/Algiers|algeria
الرباط|المغرب|34.0209|-6.8416|Africa/Casablanca|morocco
الدار البيضاء|المغرب|33.5731|-7.5898|Africa/Casablanca|morocco
مراكش|المغرب|31.6295|-7.9811|Africa/Casablanca|morocco
فاس|المغرب|34.0181|-5.0078|Africa/Casablanca|morocco
طنجة|المغرب|35.7595|-5.8340|Africa/Casablanca|morocco
نواكشوط|موريتانيا|18.0735|-15.9582|Africa/Nouakchott|mwl
مقديشو|الصومال|2.0469|45.3182|Africa/Mogadishu|mwl
جيبوتي|جيبوتي|11.5721|43.1456|Africa/Djibouti|mwl
إسطنبول|تركيا|41.0082|28.9784|Europe/Istanbul|turkey
أنقرة|تركيا|39.9334|32.8597|Europe/Istanbul|turkey
غازي عنتاب|تركيا|37.0662|37.3833|Europe/Istanbul|turkey
بورصة|تركيا|40.1885|29.0610|Europe/Istanbul|turkey
إزمير|تركيا|38.4237|27.1428|Europe/Istanbul|turkey
طهران|إيران|35.6892|51.3890|Asia/Tehran|tehran
كابل|أفغانستان|34.5553|69.2075|Asia/Kabul|karachi
كراتشي|باكستان|24.8607|67.0011|Asia/Karachi|karachi
لاهور|باكستان|31.5204|74.3587|Asia/Karachi|karachi
إسلام آباد|باكستان|33.6844|73.0479|Asia/Karachi|karachi
دلهي|الهند|28.6139|77.2090|Asia/Kolkata|karachi
مومباي|الهند|19.0760|72.8777|Asia/Kolkata|karachi
دكا|بنغلاديش|23.8103|90.4125|Asia/Dhaka|karachi
جاكرتا|إندونيسيا|-6.2088|106.8456|Asia/Jakarta|singapore
كوالالمبور|ماليزيا|3.1390|101.6869|Asia/Kuala_Lumpur|singapore
سنغافورة|سنغافورة|1.3521|103.8198|Asia/Singapore|singapore
طشقند|أوزبكستان|41.2995|69.2401|Asia/Tashkent|mwl
باكو|أذربيجان|40.4093|49.8671|Asia/Baku|mwl
موسكو|روسيا|55.7558|37.6173|Europe/Moscow|russia
قازان|روسيا|55.7963|49.1088|Europe/Moscow|russia
لندن|المملكة المتحدة|51.5074|-0.1278|Europe/London|mwl
مانشستر|المملكة المتحدة|53.4808|-2.2426|Europe/London|mwl
برمنغهام|المملكة المتحدة|52.4862|-1.8904|Europe/London|mwl
باريس|فرنسا|48.8566|2.3522|Europe/Paris|france
مرسيليا|فرنسا|43.2965|5.3698|Europe/Paris|france
ليون|فرنسا|45.7640|4.8357|Europe/Paris|france
برلين|ألمانيا|52.5200|13.4050|Europe/Berlin|mwl
هامبورغ|ألمانيا|53.5511|9.9937|Europe/Berlin|mwl
ميونخ|ألمانيا|48.1351|11.5820|Europe/Berlin|mwl
فرانكفورت|ألمانيا|50.1109|8.6821|Europe/Berlin|mwl
كولونيا|ألمانيا|50.9375|6.9603|Europe/Berlin|mwl
إيسن|ألمانيا|51.4556|7.0116|Europe/Berlin|mwl
دوسلدورف|ألمانيا|51.2277|6.7735|Europe/Berlin|mwl
شتوتغارت|ألمانيا|48.7758|9.1829|Europe/Berlin|mwl
فيينا|النمسا|48.2082|16.3738|Europe/Vienna|mwl
زيورخ|سويسرا|47.3769|8.5417|Europe/Zurich|mwl
أمستردام|هولندا|52.3676|4.9041|Europe/Amsterdam|mwl
روتردام|هولندا|51.9244|4.4777|Europe/Amsterdam|mwl
بروكسل|بلجيكا|50.8503|4.3517|Europe/Brussels|mwl
ستوكهولم|السويد|59.3293|18.0686|Europe/Stockholm|mwl
مالمو|السويد|55.6050|13.0038|Europe/Stockholm|mwl
غوتنبرغ|السويد|57.7089|11.9746|Europe/Stockholm|mwl
أوسلو|النرويج|59.9139|10.7522|Europe/Oslo|mwl
كوبنهاغن|الدنمارك|55.6761|12.5683|Europe/Copenhagen|mwl
هلسنكي|فنلندا|60.1699|24.9384|Europe/Helsinki|mwl
مدريد|إسبانيا|40.4168|-3.7038|Europe/Madrid|mwl
برشلونة|إسبانيا|41.3874|2.1686|Europe/Madrid|mwl
روما|إيطاليا|41.9028|12.4964|Europe/Rome|mwl
ميلانو|إيطاليا|45.4642|9.1900|Europe/Rome|mwl
أثينا|اليونان|37.9838|23.7275|Europe/Athens|mwl
سراييفو|البوسنة|43.8563|18.4131|Europe/Sarajevo|mwl
نيويورك|الولايات المتحدة|40.7128|-74.0060|America/New_York|isna
ديترويت|الولايات المتحدة|42.3314|-83.0458|America/Detroit|isna
شيكاغو|الولايات المتحدة|41.8781|-87.6298|America/Chicago|isna
هيوستن|الولايات المتحدة|29.7604|-95.3698|America/Chicago|isna
لوس أنجلوس|الولايات المتحدة|34.0522|-118.2437|America/Los_Angeles|isna
واشنطن|الولايات المتحدة|38.9072|-77.0369|America/New_York|isna
تورونتو|كندا|43.6532|-79.3832|America/Toronto|isna
مونتريال|كندا|45.5017|-73.5673|America/Toronto|isna
أوتاوا|كندا|45.4215|-75.6972|America/Toronto|isna
فانكوفر|كندا|49.2827|-123.1207|America/Vancouver|isna
ساو باولو|البرازيل|-23.5505|-46.6333|America/Sao_Paulo|mwl
سيدني|أستراليا|-33.8688|151.2093|Australia/Sydney|mwl
ملبورن|أستراليا|-37.8136|144.9631|Australia/Melbourne|mwl
جوهانسبرغ|جنوب أفريقيا|-26.2041|28.0473|Africa/Johannesburg|mwl
لاغوس|نيجيريا|6.5244|3.3792|Africa/Lagos|mwl
نيروبي|كينيا|-1.2921|36.8219|Africa/Nairobi|mwl`.split('\n').map(l => { const [n, c, la, ln, tz, m] = l.split('|'); return { n, c, lat: +la, lng: +ln, tz, m }; });

  window.PRAYER = { METHODS, CITIES, compute, ymdIn };
})();
