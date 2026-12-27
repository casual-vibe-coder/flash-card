// Muhammed's reading roadmap (from his own list). Order within a type = the rank (1 = read first).
// `match` finds a book already on the shelf (so nothing is duplicated); research results fill in `link`.
// seg: reading | course | nahw | sarf | balagha | reference | sciences
const R=(seg,level,rank,title,extra={})=>({seg,level,rank,title,...extra});
import {ROADMAP_LINKS} from './roadmap-links.js';
const BASE=[
  // ── courses ──
  R('course','A2-B1',1,'Bayna Yadayk, Book 3',{match:'bayna yadayk',status:'reading',note:'Doing now'}),
  R('course','A2-B1',2,'Madinah Books, Book 3',{match:'madinah books book 3',status:'reading',note:'Doing now'}),
  R('course','B1',3,'al-Kitab al-Asasi, Book 2',{author:'الكتاب الأساسي'}),
  R('course','B2',4,'Bayna Yadayk, Book 4'),
  R('course','B2',5,'Madinah Books after Book 3'),
  R('course','B2',6,'al-Kitab al-Asasi, Book 3'),
  R('course','B2',7,'Upper Intermediate Arabic through Discussion'),
  // ── reading ──
  R('reading','A2-B1',1,'Qasas an-Nabiyyin, vols 1–2 (Nadwi)',{match:'qasas',author:'Abul Hasan Ali Nadwi · قصص النبيين'}),
  R('reading','A2-B1',2,'Qasas min at-Tarikh al-Islami lil-Atfal',{author:'قصص من التاريخ الإسلامي للأطفال'}),
  R('reading','A2-B1',3,'Nawadir Juha',{author:'نوادر جحا'}),
  R('reading','B1',4,'Qasas an-Nabiyyin, vols 3–4 (Nadwi)',{match:'qasas an nabiyyin vols 3',author:'Abul Hasan Ali Nadwi'}),
  R('reading','B1',5,'Short Stories in Arabic for Intermediate Learners'),
  R('reading','B1',6,'Suwar min Hayat as-Sahabah',{author:'صور من حياة الصحابة'}),
  R('reading','B2',7,'al-Qira\'ah ar-Rashidah, vols 1–3 (Nadwi)',{match:'qira',author:'Abul Hasan Ali Nadwi · القراءة الراشدة'}),
  R('reading','B2',8,'Qasas an-Nabiyyin, vol 5 (Nadwi)',{match:'qasas an nabiyyin vol 5'}),
  R('reading','B2',9,'Rijal Hawla ar-Rasul',{author:'رجال حول الرسول'}),
  R('reading','B2',10,'Awa\'iq at-Talab',{author:'عوائق الطلب'}),
  R('reading','B2-C1',11,'Sayd al-Khatir',{author:'Ibn al-Jawzi · صيد الخاطر'}),
  R('reading','B2-C1',12,'Mukhtarat min Adab al-Arab',{author:'مختارات من أدب العرب'}),
  R('reading','B2-C1',13,'Tantawi and Ghazali books',{author:'Ali Tantawi · Muhammad al-Ghazali',note:'Pick which titles when you get here'}),
  R('reading','B2-C1',14,'Takwin al-Malakah al-Lughawiyyah',{author:'تكوين الملكة اللغوية'}),
  R('reading','C1',15,'Rijal al-Fikr wa ad-Da\'wah (Nadwi)',{author:'رجال الفكر والدعوة'}),
  R('reading','C1',16,'Karwan-e-Zindagi / Fi Masirat al-Hayah (Nadwi)',{author:'Abul Hasan Ali Nadwi'}),
  R('reading','C1',17,'Ila ar-Rayah al-Muhammadiyyah (Nadwi)',{author:'إلى الراية المحمدية'}),
  R('reading','C1',18,'as-Sira\' bayn al-Fikrah al-Islamiyyah wal-Fikrah al-Gharbiyyah (Nadwi)'),
  R('reading','C1',19,'Madha Khasira al-Alam bi-Inhitat al-Muslimin (Nadwi)',{author:'ماذا خسر العالم بانحطاط المسلمين'}),
  // ── nahw ──
  R('nahw','B1',1,'Sattar, Vol 1',{match:'sattar',status:'reading',note:'Doing now'}),
  R('nahw','B1',2,'al-Nahw as-Saghir',{author:'النحو الصغير'}),
  R('nahw','B1',3,'Muqaddimat al-Ajurrumiyyah',{author:'مقدمة الآجرومية'}),
  R('nahw','B2',4,'al-Nahw al-Wadih',{author:'النحو الواضح'}),
  R('nahw','B2',5,'Wickens: Arabic Grammar, a First Workbook'),
  R('nahw','B2',6,'at-Tuhfah as-Saniyyah (Ajurrumiyyah commentary)',{author:'التحفة السنية'}),
  R('nahw','B2',7,'Sattar, Vol 2'),
  R('nahw','B2-C1',8,'Ajurrumiyyah commentary: al-Hiwar, al-Mumti\' or Ibn Uthaymeen',{match:'sharh al-ajurrumiyyah',note:'Choose one'}),
  R('nahw','B2-C1',9,'Mutammimah al-Ajurrumiyyah',{author:'متممة الآجرومية'}),
  R('nahw','C1',10,'Sharh Qatr an-Nada',{author:'شرح قطر الندى'}),
  R('nahw','C1',11,'Musil at-Tullab ila Qawa\'id al-I\'rab',{author:'موصل الطلاب إلى قواعد الإعراب'}),
  R('nahw','C1-C2',12,'Sharh Ibn Aqil on the Alfiyyah',{author:'شرح ابن عقيل على الألفية'}),
  // ── sarf ──
  R('sarf','B1',1,'al-Sarf as-Saghir',{author:'الصرف الصغير'}),
  R('sarf','B2',2,'Ilm-us-Sarf',{author:'علم الصرف'}),
  R('sarf','B2',3,'Matn al-Bina\', then al-Maqsud',{author:'متن البناء والمقصود'}),
  R('sarf','B2-C1',4,'Tasrif al-Izzi',{author:'تصريف العزي'}),
  R('sarf','B2-C1',5,'al-Tatbiq as-Sarfi',{author:'التطبيق الصرفي'}),
  // ── reference ──
  R('reference','B1',1,'Hans Wehr: Dictionary of Modern Written Arabic'),
  R('reference','B1',2,'Mukhtar as-Sihah',{author:'مختار الصحاح'}),
  // ── Islamic sciences ──
  R('sciences','B2',1,'Arba\'in an-Nawawi',{author:'الأربعون النووية'}),
  R('sciences','B2',2,'at-Tafsir al-Muyassar',{author:'التفسير الميسر'}),
  R('sciences','B2',3,'Nur al-Yaqin',{author:'نور اليقين في سيرة سيد المرسلين'}),
  R('sciences','B2-C1',4,'Tafsir al-Jalalayn',{author:'تفسير الجلالين'}),
  R('sciences','B2-C1',5,'Riyad as-Salihin',{author:'رياض الصالحين'}),
  R('sciences','C1',6,'Tafsir as-Sa\'di or Ibn Kathir',{note:'Choose one'}),
  R('sciences','C1',7,'One fiqh matn',{note:'Choose which'}),
  R('sciences','C1',8,'al-Aqidah at-Tahawiyyah',{author:'العقيدة الطحاوية'}),
  R('sciences','C1',9,'Tuhfat al-Atfal, then al-Jazariyyah',{author:'تحفة الأطفال والجزرية'}),
  R('sciences','C1-C2',10,'Sahih al-Bukhari and Sahih Muslim with commentaries'),
  R('sciences','C1-C2',11,'at-Tabari: Tafsir',{author:'تفسير الطبري'}),
  R('sciences','C1-C2',12,'Texts of the Islamic sciences',{note:'Choose which'}),
];
// Hans Wehr and Mukhtar are dictionaries: they stay on the shelf as reference, never "read through".
export const ROADMAP_SEED=BASE.map(e=>{const x=ROADMAP_LINKS[e.title]||{};return {...e,link:x.link||'',why:x.why||'',note:[x.how,e.note].filter(Boolean).join(' · ')};});
