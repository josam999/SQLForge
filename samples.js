/* SQLForge — built-in sample data. Everything here is invented: no real people,
   no real phone numbers, no real money. It exists so the tool does something
   useful on the first tap, before he has a file to hand. */
(function (root) {
  'use strict';

  function col(name, label, type) { return { name: name, label: label || name, type: type }; }

  /* deterministic pseudo-random so the sample is identical on every device */
  function lcg(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  var STORE_CUSTOMERS = [
    ['عميل 1', 'القاهرة', '2024-03-12'], ['عميل 2', 'الجيزة', '2024-04-02'], ['عميل 3', 'الإسكندرية', '2024-04-19'],
    ['عميل 4', 'المنصورة', '2024-05-08'], ['عميل 5', 'القاهرة', '2024-06-21'], ['عميل 6', 'أسيوط', '2024-07-03'],
    ['عميل 7', 'طنطا', '2024-07-27'], ['عميل 8', 'الجيزة', '2024-08-14'], ['عميل 9', 'القاهرة', '2024-09-05'],
    ['عميل 10', 'بورسعيد', '2024-09-30'], ['عميل 11', 'الإسكندرية', '2024-10-11'], ['عميل 12', 'القاهرة', '2024-11-02'],
    ['عميل 13', 'المنيا', '2024-11-23'], ['عميل 14', 'الجيزة', '2024-12-07'], ['عميل 15', 'القاهرة', '2025-01-15'],
    ['عميل 16', 'سوهاج', '2025-02-06'], ['عميل 17', 'الإسكندرية', '2025-02-27'], ['عميل 18', 'المنصورة', '2025-03-18'],
    ['عميل 19', 'القاهرة', '2025-04-09'], ['عميل 20', 'الجيزة', '2025-05-01'], ['عميل 21', 'أسوان', '2025-05-22'],
    ['عميل 22', 'القاهرة', '2025-06-13'], ['عميل 23', 'طنطا', '2025-07-04'], ['عميل 24', 'الإسكندرية', '2025-08-16']
  ];

  var STORE_PRODUCTS = [
    ['لابتوب 14 بوصة', 'كمبيوتر', 24500], ['لابتوب 16 بوصة', 'كمبيوتر', 31900], ['شاشة 24 بوصة', 'شاشات', 5400],
    ['شاشة 27 بوصة', 'شاشات', 8900], ['كيبورد ميكانيكي', 'ملحقات', 1850], ['ماوس لاسلكي', 'ملحقات', 640],
    ['هيدفون', 'صوت', 2300], ['سبيكر بلوتوث', 'صوت', 1450], ['هارد خارجي 1 تيرا', 'تخزين', 2100],
    ['فلاشة 128 جيجا', 'تخزين', 520], ['راوتر', 'شبكات', 1750], ['كاميرا ويب', 'ملحقات', 980]
  ];

  function storeTables() {
    var rand = lcg(20261215);
    var customers = {
      name: 'customers',
      columns: [col('customer_id', 'customer_id', 'INTEGER'), col('customer_name', 'customer_name', 'TEXT'),
        col('city', 'city', 'TEXT'), col('joined_at', 'joined_at', 'DATE')],
      rows: STORE_CUSTOMERS.map(function (r, i) { return [i + 1, r[0], r[1], r[2]]; })
    };
    var products = {
      name: 'products',
      columns: [col('product_id', 'product_id', 'INTEGER'), col('product_name', 'product_name', 'TEXT'),
        col('category', 'category', 'TEXT'), col('unit_price', 'unit_price', 'REAL')],
      rows: STORE_PRODUCTS.map(function (r, i) { return [i + 1, r[0], r[1], r[2]]; })
    };
    var statuses = ['مكتمل', 'مكتمل', 'مكتمل', 'ملغي', 'مرتجع'];
    var orders = { name: 'orders', columns: [col('order_id', 'order_id', 'INTEGER'), col('customer_id', 'customer_id', 'INTEGER'),
      col('product_id', 'product_id', 'INTEGER'), col('quantity', 'quantity', 'INTEGER'),
      col('order_date', 'order_date', 'DATE'), col('status', 'status', 'TEXT')], rows: [] };
    var start = Date.UTC(2025, 0, 3);
    for (var i = 0; i < 160; i++) {
      var day = new Date(start + Math.floor(rand() * 330) * 86400000);
      var iso = day.getUTCFullYear() + '-' + String(day.getUTCMonth() + 1).padStart(2, '0') + '-' + String(day.getUTCDate()).padStart(2, '0');
      var cust = 1 + Math.floor(rand() * STORE_CUSTOMERS.length);
      var prod = 1 + Math.floor(rand() * STORE_PRODUCTS.length);
      orders.rows.push([i + 1, cust, prod, 1 + Math.floor(rand() * 3), iso, statuses[Math.floor(rand() * statuses.length)]]);
    }
    orders.rows.sort(function (a, b) { return a[4] < b[4] ? -1 : 1; });
    orders.rows.forEach(function (r, i) { r[0] = i + 1; });
    return [customers, products, orders];
  }

  function monthlySales() {
    var rand = lcg(777001);
    var regions = ['القاهرة', 'الإسكندرية', 'الصعيد'];
    var rows = [];
    var months = ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
      '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'];
    months.forEach(function (m, mi) {
      regions.forEach(function (r, ri) {
        var base = 180000 + ri * 55000 + mi * 4200;
        var revenue = Math.round(base * (0.82 + rand() * 0.42));
        rows.push([m, r, revenue, Math.round(revenue / (2400 + rand() * 900))]);
      });
    });
    return [{
      name: 'monthly_sales',
      columns: [col('month', 'month', 'TEXT'), col('region', 'region', 'TEXT'),
        col('revenue', 'revenue', 'REAL'), col('orders_count', 'orders_count', 'INTEGER')],
      rows: rows
    }];
  }

  function employees() {
    var rand = lcg(424242);
    var depts = ['تحليل بيانات', 'تطوير', 'تسويق', 'دعم فني', 'مبيعات'];
    var titles = ['محلل بيانات', 'مطور واجهات', 'مطور خلفية', 'أخصائي تسويق', 'أخصائي دعم', 'مدير فريق', 'منسق مبيعات'];
    var cities = ['القاهرة', 'الجيزة', 'الإسكندرية', 'المنصورة', 'أسيوط'];
    var rows = [];
    for (var i = 1; i <= 45; i++) {
      var dept = depts[Math.floor(rand() * depts.length)];
      var title = titles[Math.floor(rand() * titles.length)];
      var salary = Math.round((9000 + rand() * 26000) / 100) * 100;
      var year = 2019 + Math.floor(rand() * 6);
      var month = 1 + Math.floor(rand() * 12);
      var day = 1 + Math.floor(rand() * 27);
      var hire = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var rating = Math.round((2.6 + rand() * 2.4) * 10) / 10;
      rows.push([i, 'موظف ' + i, dept, title, salary, hire, cities[Math.floor(rand() * cities.length)], rating]);
    }
    return [{
      name: 'employees',
      columns: [col('employee_id', 'employee_id', 'INTEGER'), col('employee_name', 'employee_name', 'TEXT'),
        col('department', 'department', 'TEXT'), col('job_title', 'job_title', 'TEXT'),
        col('salary', 'salary', 'INTEGER'), col('hire_date', 'hire_date', 'DATE'),
        col('city', 'city', 'TEXT'), col('rating', 'rating', 'REAL')],
      rows: rows
    }];
  }

  root.SFSamples = {
    list: [
      { id: 'store', titleAr: 'متجر صغير (3 جداول)', titleEn: 'Small store (3 tables)', build: storeTables },
      { id: 'sales', titleAr: 'مبيعات شهرية', titleEn: 'Monthly sales', build: monthlySales },
      { id: 'staff', titleAr: 'موظفين', titleEn: 'Employees', build: employees }
    ]
  };
})(typeof self !== 'undefined' ? self : this);
