// منصة مقاولون — the demo seed's words: names, phrases and the seeded random numbers that pick among them.
//
// Every name here is GENERIC: a common given name, a common family name, an invented trading name built from ordinary
// words. Any of them can match a real person or business by chance, as any name can; none is taken from one, and the
// seed's accounts carry phone numbers no sign-in accepts (see plan.mjs), so nobody can be reached through them.
// NO DIGIT RUN that looks like a Saudi mobile appears in this file or in anything it builds (the repo's number scan
// runs over it, and the seed's test scans every text it generates).

/** mulberry32: a small seeded generator, so a run is reproducible from its seed. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    /** `n` distinct items of `list`, in a random order. */
    some: (list, n) => {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
      return copy.slice(0, Math.max(0, Math.min(n, copy.length)));
    },
    /** A value of `weights` ({value: weight}) drawn by weight. */
    weighted: (weights) => {
      const entries = Object.entries(weights);
      let x = next() * entries.reduce((s, [, w]) => s + w, 0);
      for (const [v, w] of entries) { x -= w; if (x <= 0) return v; }
      return entries[entries.length - 1][0];
    },
  };
  return r;
}

const AR = '٠١٢٣٤٥٦٧٨٩';
/** A number written in Arabic-Indic digits, as the app's copy writes them. */
export const arabicDigits = (n) => String(n).replace(/[0-9]/g, (d) => AR[Number(d)]);

export const GIVEN = ['عبدالله', 'محمد', 'فهد', 'سلطان', 'تركي', 'خالد', 'ماجد', 'نايف', 'بندر', 'سعود', 'فيصل', 'عبدالعزيز',
  'ناصر', 'سلمان', 'راشد', 'مشعل', 'وليد', 'يوسف', 'إبراهيم', 'أحمد', 'عمر', 'علي', 'صالح', 'منصور', 'عادل', 'طلال', 'ياسر', 'زياد',
  'حمد', 'مساعد', 'عبدالرحمن', 'سامي', 'هشام', 'مازن', 'نواف', 'متعب', 'ثامر', 'رياض', 'أنس', 'معاذ'];
export const FAMILY = ['العتيبي', 'القحطاني', 'الدوسري', 'الشهري', 'الغامدي', 'الزهراني', 'المطيري', 'الحربي', 'السبيعي', 'الشمري',
  'العنزي', 'الرشيدي', 'البلوي', 'الجهني', 'الثبيتي', 'الخالدي', 'الحارثي', 'اليامي', 'البقمي', 'العسيري', 'الأحمري', 'المالكي',
  'السهلي', 'الحازمي', 'الصاعدي', 'العجمي', 'الشريف', 'الفيفي', 'الرويلي', 'القرني'];

/** A person's name: «<given> بن <father> <family>» or «<given> <family>». */
export const personName = (r) => (r.chance(0.6)
  ? `${r.pick(GIVEN)} بن ${r.pick(GIVEN)} ${r.pick(FAMILY)}`
  : `${r.pick(GIVEN)} ${r.pick(FAMILY)}`);

const FIRM = ['مؤسسة', 'شركة', 'مكتب', 'مجموعة'];
const CORE = ['ركن', 'بنيان', 'أساس', 'صرح', 'عمران', 'معمار', 'نماء', 'ريادة', 'الأفق', 'الواحة', 'الرواسي', 'درة', 'لمسة',
  'روافد', 'مدار', 'إتقان', 'متانة', 'سنام', 'قمم', 'ذروة'];
const QUALITY = ['الإتقان', 'الخليج', 'الجزيرة', 'الصفوة', 'النخبة', 'الماسة', 'الذهبي', 'المتحدة', 'الحديثة', 'الأولى', 'الوطنية'];

/**
 * THE AVATARS ARE A LETTER, never a face: a coloured square with the name's initial (the trading name's own word — «ركن» in
 * «مؤسسة ركن …» — or a person's given name). One picture per (letter, colour), made once from these lists and uploaded with the
 * photos; the plan picks the one matching the name it generated.
 */
export const AVATAR_COLOURS = ['#1F6F5C', '#8A5A2B', '#2E4E8C', '#7A2E4E'];
export const initialOf = (name) => {
  const words = name.split(' ');
  return (['مؤسسة', 'شركة', 'مكتب', 'مجموعة'].includes(words[0]) ? words[1] : words[0]).replace(/^ال/, '')[0];
};

/** A trading name whose activity follows the contractor's primary trade («… للتشطيبات الداخلية»). */
export const firmName = (r, activity) => `${r.pick(FIRM)} ${r.pick(CORE)} ${r.pick(QUALITY)} ${activity}`;

/** Every initial a generated name can have, in a fixed order: the avatar files are named by its index. */
export const AVATAR_LETTERS = [...new Set([...CORE, ...GIVEN].map((w) => w.replace(/^ال/, '')[0]))];
export const avatarId = (name, k) => `demo-avatar-${AVATAR_LETTERS.indexOf(initialOf(name))}-${k % AVATAR_COLOURS.length}`;

/**
 * The trades a demo contractor may hold, each with what its name says, the portfolio it shows (by the photo pool's
 * trade key) and the words of its profile. `label` is the catalogue's `trades.label`, read at run time; a label the
 * catalogue does not have is skipped, never invented.
 */
export const TRADES = [
  { label: 'مقاول عام', also: ['بناء', 'صب خرسانة و مضخات', 'حفر و أساسات'], activity: 'للمقاولات العامة', photo: 'concrete', work: ['بناء عظم فيلا', 'إنشاء ملحق خارجي', 'بناء دور إضافي'] },
  { label: 'تشطيب', also: ['دهان', 'ديكورات جبس بورد', 'مبلط'], activity: 'للتشطيبات الداخلية', photo: 'gypsum', work: ['تشطيب فيلا', 'تشطيب شقة', 'تشطيب دور أرضي'] },
  { label: 'دهان', also: ['ورق جدران', 'ترميمات عامة'], activity: 'للدهانات والديكور', photo: 'paint', work: ['دهانات شقة', 'دهان واجهة فيلا', 'دهانات مجلس وصالة'] },
  { label: 'معلم جبس', also: ['ديكورات جبس بورد', 'دهان'], activity: 'لأعمال الجبس بورد', photo: 'gypsum', work: ['أسقف جبس بورد لمجلس', 'ديكورات جبس لصالة', 'إضاءة مخفية في السقف'] },
  { label: 'مبلط', also: ['إيبوكسي و أرضيات', 'باركيه و أرضيات خشبية'], activity: 'للأرضيات والبلاط', photo: 'tile', work: ['تركيب بورسلين لصالة', 'تبليط حمامات', 'أرضيات حوش خارجي'] },
  { label: 'معلم حجر و رخام', also: ['كلادينج و واجهات', 'مبلط'], activity: 'للرخام والجرانيت', photo: 'marble', work: ['درج رخام', 'أرضيات رخام لمدخل فيلا', 'واجهة حجر لفيلا'] },
  { label: 'سباك', also: ['كشف تسربات المياه', 'عزل خزانات'], activity: 'للسباكة والأدوات الصحية', photo: 'plumbing', work: ['تمديدات سباكة لفيلا', 'تجديد حمامات', 'تركيب خزانات ومضخات'] },
  { label: 'كهربائي', also: ['كاميرات مراقبة و أنظمة أمنية', 'طاقة شمسية'], activity: 'للأعمال الكهربائية', photo: 'electric', work: ['تمديدات كهرباء لمبنى', 'لوحات توزيع', 'إنارة خارجية'] },
  { label: 'فني تكييف', also: ['ورشة تبريد', 'صيانة و تشغيل'], activity: 'للتكييف والتبريد', photo: 'hvac', work: ['تركيب مكيفات سبليت', 'صيانة تكييف مركزي', 'تمديد مجاري هواء'] },
  { label: 'نجار باب و شباك', also: ['مطابخ', 'خزائن و غرف ملابس', 'نجار موبليا'], activity: 'للنجارة والأبواب', photo: 'carpentry', work: ['أبواب خشب داخلية', 'مطبخ خشب', 'خزائن غرف نوم'] },
  { label: 'ألمينيوم', also: ['أعمال زجاج و سيكوريت', 'كلادينج و واجهات'], activity: 'للألمنيوم والزجاج', photo: 'aluminium', work: ['نوافذ ألمنيوم', 'واجهة زجاجية لمحل', 'أبواب ألمنيوم'] },
  { label: 'مظلات و سواتر', also: ['حدادة', 'هناجر و مستودعات', 'لحام'], activity: 'للمظلات والسواتر', photo: 'shade', work: ['مظلات مواقف سيارات', 'هنجر مستودع', 'سواتر حديد'] },
  { label: 'عزل مائي و حراري', also: ['عزل خزانات', 'كشف تسربات المياه'], activity: 'للعزل المائي والحراري', photo: 'waterproof', work: ['عزل سطح عمارة', 'عزل خزان أرضي', 'عزل حمامات'] },
  { label: 'تنسيق حدائق و عشب صناعي', also: ['شبكات ري', 'مسابح و نوافير'], activity: 'لتنسيق الحدائق', photo: 'landscape', work: ['تنسيق حديقة فيلا', 'زراعة ثيل طبيعي', 'شبكة ري بالتنقيط'] },
  { label: 'مسابح و نوافير', also: ['تنسيق حدائق و عشب صناعي', 'عزل مائي و حراري'], activity: 'لإنشاء المسابح', photo: 'pool', work: ['إنشاء مسبح فيلا', 'تجديد مسبح', 'تركيب فلاتر مسبح'] },
];

export const ABOUT = [
  'نعمل في {trade} منذ عام {founded} بفريق من {team} فنيًا، ونخدم {city} وما حولها.',
  'نلتزم بالمواعيد ونقدّم ضمانًا مكتوبًا على أعمالنا، ونرحّب بزيارة الموقع قبل تقديم العرض.',
  'نوفّر المواد من موردين معتمدين، ونوضح التكلفة بندًا بندًا قبل البدء.',
  'لدينا خبرة في مشاريع الفلل والشقق والمحلات التجارية.',
  'نسلّم الموقع نظيفًا بعد انتهاء العمل، ونتابع مع العميل بعد التسليم.',
];

export const FEATURES = ['تشطيب سوبر لوكس', 'على شارعين', 'جديدة لم تسكن', 'قريبة من الخدمات', 'موقع مميز', 'مصعد ومواقف',
  'واجهة حجر', 'إطلالة مفتوحة', 'بالقرب من المدارس', 'مدخل مستقل'];

export const QUOTE_OPEN = ['السلام عليكم،', 'مرحبًا،', 'حياك الله،', 'السلام عليكم ورحمة الله،'];
export const QUOTE_BODY = ['نقدر ننجز العمل خلال {days} يومًا بإذن الله.', 'اطلعنا على التفاصيل ونقدر نبدأ خلال أسبوع.',
  'السعر يشمل المواد والمصنعية، والضمان سنة على التنفيذ.', 'نرحب بزيارة الموقع لتأكيد الكميات قبل البدء.',
  'لدينا أعمال مشابهة في نفس الحي ويسعدنا نعرضها عليك.', 'نلتزم بجدول زمني واضح وتسليم على مراحل.'];
export const QUOTE_CLOSE = ['بانتظار ردك.', 'شاكرين لك.', 'نتشرف بخدمتك.', 'تحياتنا.'];

export const REVIEW_BY_RATE = {
  5: ['عمل متقن والتزام بالموعد، أنصح بالتعامل معهم.', 'ممتازين في كل شيء، النظافة والدقة والأسعار.', 'تجربة رائعة وسأكررها إن شاء الله.'],
  4.5: ['شغل نظيف ومرتب، وتعامل راقٍ.', 'عمل ممتاز مع تأخير بسيط لا يذكر.'],
  4: ['جيد بشكل عام، تأخروا يومين عن الموعد.', 'العمل جيد والسعر مناسب.'],
  3.5: ['العمل مقبول لكن احتاج متابعة مستمرة.', 'جيد لكن التشطيب النهائي يحتاج عناية أكثر.'],
  3: ['متوسط، تغيّر السعر قليلًا أثناء التنفيذ.'],
  2: ['تأخير كبير عن الموعد واحتجنا إعادة بعض الأعمال.'],
};
export const REVIEW_OF_CUSTOMER = ['عميل متعاون وواضح في طلباته.', 'تعامل راقٍ والتزام بالدفعات.', 'سعدنا بالعمل معه، وننصح بالتعامل معه.'];
export const REPLY = ['شكرًا لك، سعدنا بخدمتك.', 'نشكرك على ثقتك ونتشرف بخدمتك دائمًا.', 'شكرًا على ملاحظتك وسنعمل عليها.'];
export const PROPERTY_REVIEW = ['تعامل راقٍ وصدق في الوصف، أنصح بالتعامل معه.', 'العقار كما في الإعلان والإجراءات كانت سهلة.',
  'متعاون وسريع في الرد، والسعر كان مناسبًا.', 'تجربة جيدة، تأخر قليلًا في الإفراغ.'];
