/* SQLForge — all the words, in Arabic and English. Arabic is the default; the
   button in the header flips the whole page, including the direction. */
(function (root) {
  'use strict';

  var DICT = {
    ar: {
      dir: 'rtl', langLabel: 'EN', langTitle: 'English',
      brandSub: 'SQL على ملفاتك، في المتصفح',
      data: 'البيانات', query: 'الاستعلام', result: 'النتيجة', help: 'مساعدة',
      dataSub: 'CSV أو Excel — بيتقري على جهازك، مش بيترفع لأي مكان.',
      dropTitle: 'ارمي ملف هنا', dropSub: 'CSV أو Excel (xlsx/xls) · تقدر تختار أكتر من ملف · لغاية 30 ميجا',
      pickLbl: 'اختار ملف', sampleTitle: 'مفيش ملف؟ جرّب ببيانات جاهزة',
      tablesTitle: 'الجداول', clearAll: 'امسح الكل', previewTitle: 'معاينة',
      querySub: 'SQL حقيقي على SQLite: JOIN و GROUP BY ودوال window، كله شغال.',
      editorHint: 'Ctrl+Enter يشغّل', run: 'شغّل', running: 'بيشتغل…', format: 'تنسيق', clear: 'مسح',
      snipTitle: 'أمثلة سريعة', histTitle: 'آخر الاستعلامات',
      resEmpty: 'شغّل استعلام وشوف النتيجة هنا.',
      copy: 'نسخ', copied: 'اتنسخ', chartTitle: 'الرسم',
      shareLbl: 'شارك النتيجة برابط',
      chartBar: 'أعمدة', chartLine: 'خط', chartArea: 'مساحة', chartDonut: 'دائرة',
      xAxis: 'المحور الأفقي', yAxis: 'القيمة', noChart: 'مفيش عمود رقمي في النتيجة ترسمه.',
      rows: 'صف', cols: 'عمود', inMs: 'م.ث', took: 'الوقت',
      showing: 'بيتعرض', of: 'من', truncated: 'النتيجة اتقصّت عند 20,000 صف.',
      colsLabel: 'الأعمدة', expand: 'الأعمدة', collapse: 'إخفاء',
      del: 'احذف', preview: 'عاين',
      addFile: 'أضف ملف', addMore: 'أضف ملف تاني',
      loadedFile: 'اتقرأ', restored: 'رجّعت شغلك اللي كان محفوظ',
      startFresh: 'ابدأ من جديد', dismiss: 'تمام',
      emptyData: 'لسه مفيش جداول. ارمي ملف أو اختار بيانات جاهزة فوق.',
      shareTitle: 'شارك التحليل',
      shareDesc: 'الرابط فيه البيانات والاستعلام جواه، ومش بيتبعت لأي سيرفر — اللي يفتحه يشوف نفس التحليل ويقدر يغيّر الاستعلام.',
      shareCopy: 'انسخ الرابط', shareNative: 'شارك', shareTooBig: 'الملف كبير على رابط: الرابط هيشيل أول 500 صف بس من النتيجة.',
      shareSnapNote: 'الرابط ده فيه النتيجة بس (من غير الملف الأصلي) عشان يفضل صغير.',
      shareReady: 'الرابط جاهز', shareFailed: 'معرفتش أعمل الرابط.',
      sharedFrom: 'تحليل متشير من SQLForge',
      sharedLoaded: 'اتحمّل التحليل اللي في الرابط',
      histEmpty: 'لسه مفيش استعلامات.',
      loading: 'بيقرأ الملف…', loadingBig: 'ملف كبير، بيجهّز الجداول…',
      errTitle: 'حصلت مشكلة',
      errFile: 'معرفتش أقرأ الملف ده.', errExt: 'الملف لازم يكون CSV أو Excel.',
      errSize: 'الملف أكبر من 30 ميجا.', errEmptyFile: 'الملف فاضي.',
      errNoRows: 'الملف مفيهوش صفوف بيانات.',
      errWorker: 'محرك SQL مشتغلش. جرّب تحدّث الصفحة.',
      errTimeout: 'الاستعلام خد وقت طويل واتوقف. جرّب تحدّد النتيجة أكتر (WHERE أو LIMIT).',
      errNoTable: 'مفيش جدول بالاسم ده.', errNoColumn: 'مفيش عمود بالاسم ده.',
      errSyntax: 'في خطأ في صياغة الاستعلام.',
      yourTables: 'الجداول اللي عندك',
      tipLimit: 'نصيحة: استخدم LIMIT وانت بتجرّب.',
      headerToggle: 'الصف الأول عناوين',
      headerOn: 'الصف الأول عناوين أعمدة', headerOff: 'الصف الأول بيانات',
      reparse: 'طبّق',
      dateNote: 'عمود تاريخ: التواريخ اللي زي 03/04 بتتساب نص لحد ما يكون واضح اليوم من الشهر.',
      copiedTable: 'اتنسخ للـ clipboard',
      copyFailed: 'المتصفح منع النسخ.',
      noResultYet: 'مفيش نتيجة لسه.',
      helpIntro: 'SQLForge بتخليك تكتب SQL حقيقي على ملفاتك، من غير ما ترفعها ولا تنزّل أي حاجة.',
      installHint: 'تثبيت',
      offlineReady: 'شغالة أوفلاين',
      clearConfirm: 'هتمسح كل الجداول والاستعلام. متأكد؟',
      deleted: 'اتمسح',
      samples: 'بيانات جاهزة',
      language: 'English',
      sqlErrorHelp: 'الرسالة الأصلية من SQLite:',
      sheets: 'شيت',
      sampleLoaded: 'البيانات الجاهزة اتحمّلت',
      lastSaved: 'محفوظ على جهازك'
    },
    en: {
      dir: 'ltr', langLabel: 'ع', langTitle: 'العربية',
      brandSub: 'SQL on your own files, in the browser',
      data: 'Data', query: 'Query', result: 'Result', help: 'Help',
      dataSub: 'CSV or Excel — parsed on your device, never uploaded.',
      dropTitle: 'Drop a file here', dropSub: 'CSV or Excel (xlsx/xls) · several files at once · up to 30 MB',
      pickLbl: 'Choose a file', sampleTitle: 'No file? Start with sample data',
      tablesTitle: 'Tables', clearAll: 'Clear all', previewTitle: 'Preview',
      querySub: 'Real SQL on SQLite — JOIN, GROUP BY and window functions all work.',
      editorHint: 'Ctrl+Enter runs', run: 'Run', running: 'Running…', format: 'Format', clear: 'Clear',
      snipTitle: 'Quick examples', histTitle: 'Recent queries',
      resEmpty: 'Run a query and the result lands here.',
      copy: 'Copy', copied: 'Copied', chartTitle: 'Chart',
      shareLbl: 'Share the result as a link',
      chartBar: 'Bars', chartLine: 'Line', chartArea: 'Area', chartDonut: 'Donut',
      xAxis: 'X axis', yAxis: 'Value', noChart: 'No numeric column in the result to chart.',
      rows: 'rows', cols: 'columns', inMs: 'ms', took: 'took',
      showing: 'showing', of: 'of', truncated: 'Result capped at 20,000 rows.',
      colsLabel: 'Columns', expand: 'Columns', collapse: 'Hide',
      del: 'Delete', preview: 'Preview',
      addFile: 'Add a file', addMore: 'Add another file',
      loadedFile: 'Read', restored: 'Restored your saved work',
      startFresh: 'Start fresh', dismiss: 'OK',
      emptyData: 'No tables yet. Drop a file or pick sample data above.',
      shareTitle: 'Share this analysis',
      shareDesc: 'The link carries the data and the query inside it, and goes to no server — whoever opens it sees the same analysis and can change the query.',
      shareCopy: 'Copy link', shareNative: 'Share', shareTooBig: 'File is large for a link: the link will carry only the first 500 result rows.',
      shareSnapNote: 'This link carries the result only (not the original file) so it stays small.',
      shareReady: 'Link ready', shareFailed: 'Could not build the link.',
      sharedFrom: 'An analysis shared from SQLForge',
      sharedLoaded: 'Loaded the analysis from the link',
      histEmpty: 'No queries yet.',
      loading: 'Reading the file…', loadingBig: 'Large file, building tables…',
      errTitle: 'Something went wrong',
      errFile: 'Could not read that file.', errExt: 'The file must be CSV or Excel.',
      errSize: 'That file is over 30 MB.', errEmptyFile: 'The file is empty.',
      errNoRows: 'That file has no data rows.',
      errWorker: 'The SQL engine did not start. Try reloading the page.',
      errTimeout: 'The query ran too long and was stopped. Narrow it with WHERE or LIMIT.',
      errNoTable: 'No table by that name.', errNoColumn: 'No column by that name.',
      errSyntax: 'There is a syntax error in the query.',
      yourTables: 'Your tables',
      tipLimit: 'Tip: use LIMIT while you explore.',
      headerToggle: 'First row is headers',
      headerOn: 'First row is column headers', headerOff: 'First row is data',
      reparse: 'Apply',
      dateNote: 'Date column: values like 03/04 stay text until the day and month are unambiguous.',
      copiedTable: 'Copied to the clipboard',
      copyFailed: 'The browser blocked the copy.',
      noResultYet: 'No result yet.',
      helpIntro: 'SQLForge runs real SQL over your own files, without uploading them or installing anything.',
      installHint: 'Install',
      offlineReady: 'Works offline',
      clearConfirm: 'This clears every table and the query. Sure?',
      deleted: 'Deleted',
      samples: 'Sample data',
      language: 'العربية',
      sqlErrorHelp: 'The original message from SQLite:',
      sheets: 'sheet',
      sampleLoaded: 'Sample data loaded',
      lastSaved: 'Saved on this device'
    }
  };

  var current = 'ar';

  function setLang(lang) {
    current = DICT[lang] ? lang : 'ar';
    var d = DICT[current];
    document.documentElement.lang = current;
    document.documentElement.dir = d.dir;
    return current;
  }
  function get() { return current; }
  function t(key, vars) {
    var s = (DICT[current] && DICT[current][key]) || (DICT.ar[key] || key);
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]); });
    return s;
  }
  /* Fill every element that carries data-ar / data-en, plus the placeholders. */
  function applyStatic() {
    var nodes = document.querySelectorAll('[data-ar]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var v = el.getAttribute('data-' + current);
      if (v != null) el.textContent = v;
    }
    var ph = document.querySelectorAll('[data-ph-ar]');
    for (var j = 0; j < ph.length; j++) {
      var p = ph[j].getAttribute('data-ph-' + current);
      if (p != null) ph[j].setAttribute('placeholder', p);
    }
  }

  root.SFI18n = { t: t, setLang: setLang, get: get, applyStatic: applyStatic, dict: DICT };
})(typeof self !== 'undefined' ? self : this);
